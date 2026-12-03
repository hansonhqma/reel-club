import type Database from "better-sqlite3"

export const MOVIE_NOTES_MIGRATION = 6
export const MOVIE_NOTE_MAX = 2000

function tableExists(db: Database.Database, name: string): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name))
}

// Personal notes. Independent of scores: a note is not a rating, and closing a
// movie does not freeze it. Runs once, guarded by schema_migrations.
export function migrateMovieNotes(db: Database.Database): void {
  if (!tableExists(db, "schema_migrations") || !tableExists(db, "users") || !tableExists(db, "utr_movies")) return
  const already = db.prepare("SELECT 1 AS ok FROM schema_migrations WHERE version = ?").get(MOVIE_NOTES_MIGRATION)
  if (already) return

  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS movie_notes (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        movie_id INTEGER NOT NULL REFERENCES utr_movies(id) ON DELETE CASCADE,
        note TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND ${MOVIE_NOTE_MAX}),
        updated_at TEXT NOT NULL,
        UNIQUE (user_id, movie_id)
      )
    `)
    db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
      MOVIE_NOTES_MIGRATION,
      new Date().toISOString(),
    )
  })()
}
