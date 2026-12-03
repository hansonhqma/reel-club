import assert from "node:assert/strict"
import fs from "node:fs"
import React, { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { after, test } from "node:test"
import { GET, PUT } from "../src/app/api/notes/route.ts"
import { MovieNote } from "../src/components/movie-note.tsx"
import { createMember, createSession, findUserByUsername, SESSION_COOKIE } from "../src/lib/auth.ts"
import { closeDb, getDb } from "../src/lib/db.ts"
import { listMovieNotes, saveMovieNote } from "../src/lib/movie-notes.ts"
import { migrateMovieNotes, MOVIE_NOTE_MAX, MOVIE_NOTES_MIGRATION } from "../src/lib/movie-notes-migrate.ts"
import { closeUtrMovie, skipUtrMovie, startUtrRating, suggestUtrMovie } from "../src/lib/utr.ts"
import { prepareTestDb } from "./helpers.ts"

globalThis.React = React

const dir = prepareTestDb()

after(() => {
  closeDb()
  fs.rmSync(dir, { recursive: true, force: true })
})

function idOf(username: string): number {
  const user = findUserByUsername(username)
  if (!user) throw new Error(`missing ${username}`)
  return user.id
}

function noteFor(userId: number, movieId: number): string | null {
  const row = getDb()
    .prepare("SELECT note FROM movie_notes WHERE user_id = ? AND movie_id = ?")
    .get(userId, movieId) as { note: string } | undefined
  return row?.note ?? null
}

function authed(userId: number, path: string, init?: RequestInit): Request {
  const token = createSession(userId)
  const headers = new Headers(init?.headers)
  headers.set("cookie", `${SESSION_COOKIE}=${token}`)
  return new Request(`http://club.test${path}`, { ...init, headers })
}

test("a list card stays closed until opened, and Save starts disabled", () => {
  const card = {
    movieId: 1,
    title: "Heat",
    rank: 1,
    label: "Loved it",
    score: 8.5,
  }
  const closed = renderToStaticMarkup(createElement(MovieNote, { ...card, initial: "" }))
  assert.match(closed, /aria-expanded="false"/)
  assert.match(closed, /Heat/)
  assert.doesNotMatch(closed, /<textarea/)
  assert.doesNotMatch(closed, /aria-label="Note"/)

  const noted = renderToStaticMarkup(createElement(MovieNote, { ...card, initial: "The diner scene." }))
  assert.match(noted, /aria-expanded="false"/)
  assert.match(noted, /aria-label="Note"/)
  assert.doesNotMatch(noted, /The diner scene/)

  const open = renderToStaticMarkup(createElement(MovieNote, { ...card, initial: "", startOpen: true }))
  assert.match(open, /aria-expanded="true"/)
  assert.match(open, /Add a note/)
  assert.match(open, /disabled/)
  assert.match(open, />Save</)
  assert.doesNotMatch(open, /Saving\.\.\./)

  const openKept = renderToStaticMarkup(
    createElement(MovieNote, { ...card, initial: "The diner scene.", startOpen: true }),
  )
  assert.match(openKept, /The diner scene\./)
  assert.match(openKept, /disabled/)
})

test("notes stay private to the author and only attach to a rated movie", async () => {
  createMember({ username: "ada", name: "Ada", password: "correct-horse", isAdmin: true })
  createMember({ username: "bea", name: "Bea", password: "correct-horse", isAdmin: false })
  createMember({ username: "cyo", name: "Cy", password: "correct-horse", isAdmin: false })
  const ada = idOf("ada")
  const bea = idOf("bea")
  const cy = idOf("cyo")
  const heat = suggestUtrMovie(ada, "Heat")
  assert.equal(startUtrRating(ada, heat.id, "a_lot").done, true)
  assert.equal(startUtrRating(bea, heat.id, "kinda").done, true)

  const saved = saveMovieNote(ada, heat.id, "  The diner scene.  ")
  assert.deepEqual(saved, { ok: true, note: "The diner scene." })
  assert.equal(noteFor(ada, heat.id), "The diner scene.")
  assert.equal(noteFor(bea, heat.id), null)
  assert.deepEqual(
    listMovieNotes(bea).map((row) => row.note),
    [],
  )
  assert.deepEqual(
    listMovieNotes(ada).map((row) => row.note),
    ["The diner scene."],
  )

  const beaOwn = saveMovieNote(bea, heat.id, "Too long for a Tuesday.")
  assert.equal(beaOwn.ok, true)
  assert.equal(noteFor(ada, heat.id), "The diner scene.")
  assert.equal(noteFor(bea, heat.id), "Too long for a Tuesday.")

  const spoof = await PUT(
    authed(ada, "/api/notes", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ movieId: heat.id, note: "Ada overwrites Bea", userId: bea }),
    }),
  )
  assert.equal(spoof.status, 200)
  assert.equal(noteFor(ada, heat.id), "Ada overwrites Bea")
  assert.equal(noteFor(bea, heat.id), "Too long for a Tuesday.")

  const adaRead = await GET(authed(ada, "/api/notes"))
  assert.equal(adaRead.status, 200)
  const adaBody = (await adaRead.json()) as { notes: { movieId: number; note: string }[] }
  assert.deepEqual(
    adaBody.notes.map((row) => row.note),
    ["Ada overwrites Bea"],
  )
  const beaRead = await GET(authed(bea, "/api/notes"))
  const beaBody = (await beaRead.json()) as { notes: { note: string }[] }
  assert.deepEqual(
    beaBody.notes.map((row) => row.note),
    ["Too long for a Tuesday."],
  )

  const anonymous = await GET(new Request("http://club.test/api/notes"))
  assert.equal(anonymous.status, 401)
  const anonymousWrite = await PUT(
    new Request("http://club.test/api/notes", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ movieId: heat.id, note: "nope", userId: ada }),
    }),
  )
  assert.equal(anonymousWrite.status, 401)
  assert.equal(noteFor(ada, heat.id), "Ada overwrites Bea")

  const unrated = saveMovieNote(cy, heat.id, "I haven't rated this.")
  assert.equal(unrated.ok, false)
  if (!unrated.ok) assert.equal(unrated.status, 403)
  assert.equal(noteFor(cy, heat.id), null)

  const cleared = saveMovieNote(ada, heat.id, "   ")
  assert.deepEqual(cleared, { ok: true, note: null })
  assert.equal(noteFor(ada, heat.id), null)
  assert.equal(listMovieNotes(ada).length, 0)

  const tooLong = saveMovieNote(bea, heat.id, "x".repeat(MOVIE_NOTE_MAX + 1))
  assert.equal(tooLong.ok, false)
  if (!tooLong.ok) assert.equal(tooLong.status, 400)
  assert.equal(noteFor(bea, heat.id), "Too long for a Tuesday.")

  closeUtrMovie(ada, heat.id)
  const afterClose = saveMovieNote(bea, heat.id, "Still thinking about it.")
  assert.deepEqual(afterClose, { ok: true, note: "Still thinking about it." })

  const night = suggestUtrMovie(bea, "Night")
  assert.equal(startUtrRating(bea, night.id, "a_lot").done, true)
  skipUtrMovie(ada, night.id)
  const skipped = saveMovieNote(ada, night.id, "I wasn't there.")
  assert.equal(skipped.ok, false)
  if (!skipped.ok) assert.equal(skipped.status, 403)
  assert.equal(noteFor(ada, night.id), null)

  migrateMovieNotes(getDb())
  const marks = getDb()
    .prepare("SELECT COUNT(*) AS c FROM schema_migrations WHERE version = ?")
    .get(MOVIE_NOTES_MIGRATION) as { c: number }
  assert.equal(marks.c, 1)
})
