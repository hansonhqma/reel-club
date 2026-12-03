import type Database from "better-sqlite3"
import { getDb } from "@/lib/db"
import { MOVIE_NOTE_MAX } from "@/lib/movie-notes-migrate"

export { MOVIE_NOTE_MAX, MOVIE_NOTES_MIGRATION } from "@/lib/movie-notes-migrate"

export type MovieNote = {
  movieId: number
  note: string
  updatedAt: string
}

type NoteRow = {
  movie_id: number
  note: string
  updated_at: string
}

function rated(db: Database.Database, userId: number, movieId: number): boolean {
  return Boolean(
    db.prepare("SELECT 1 AS ok FROM utr_lists WHERE user_id = ? AND movie_id = ?").get(userId, movieId),
  )
}

export function listMovieNotes(userId: number): MovieNote[] {
  const rows = getDb()
    .prepare(
      `SELECT movie_notes.movie_id, movie_notes.note, movie_notes.updated_at
       FROM movie_notes
       JOIN utr_lists ON utr_lists.user_id = movie_notes.user_id AND utr_lists.movie_id = movie_notes.movie_id
       WHERE movie_notes.user_id = ?
       ORDER BY movie_notes.movie_id ASC`,
    )
    .all(userId) as NoteRow[]
  return rows.map((row) => ({ movieId: row.movie_id, note: row.note, updatedAt: row.updated_at }))
}

export function saveMovieNote(
  userId: number,
  movieId: number,
  raw: unknown,
): { ok: true; note: string | null } | { ok: false; status: number; error: string } {
  if (!Number.isInteger(movieId) || movieId <= 0) return { ok: false, status: 400, error: "That movie isn't on your list." }
  if (typeof raw !== "string") return { ok: false, status: 400, error: "Write the note as text." }
  const note = raw.trim()
  if (note.length > MOVIE_NOTE_MAX) {
    return { ok: false, status: 400, error: `Keep the note under ${MOVIE_NOTE_MAX} characters.` }
  }
  const db = getDb()
  if (!rated(db, userId, movieId)) {
    return { ok: false, status: 403, error: "You can only note a movie you've rated." }
  }
  const now = new Date().toISOString()
  if (note.length === 0) {
    db.prepare("DELETE FROM movie_notes WHERE user_id = ? AND movie_id = ?").run(userId, movieId)
    return { ok: true, note: null }
  }
  db.prepare(
    `INSERT INTO movie_notes (user_id, movie_id, note, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, movie_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
  ).run(userId, movieId, note, now)
  return { ok: true, note }
}
