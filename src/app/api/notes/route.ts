import { SESSION_COOKIE, userFromToken } from "@/lib/auth"
import { listMovieNotes, saveMovieNote } from "@/lib/movie-notes"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function currentUser(request: Request) {
  const header = request.headers.get("cookie") ?? ""
  const pair = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
  const token = pair ? decodeURIComponent(pair.slice(SESSION_COOKIE.length + 1)) : null
  return userFromToken(token)
}

export function GET(request: Request) {
  const user = currentUser(request)
  if (!user) return Response.json({ error: "You need to log in again." }, { status: 401 })
  return Response.json({ notes: listMovieNotes(user.id) })
}

export async function PUT(request: Request) {
  const user = currentUser(request)
  if (!user) return Response.json({ error: "You need to log in again." }, { status: 401 })
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "Write the note as text." }, { status: 400 })
  }
  const record = body && typeof body === "object" ? (body as { movieId?: unknown; note?: unknown }) : {}
  const movieId = typeof record.movieId === "number" ? record.movieId : Number(record.movieId)
  const result = saveMovieNote(user.id, movieId, record.note)
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status })
  return Response.json({ ok: true, note: result.note })
}
