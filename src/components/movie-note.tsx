"use client"

import { useRef, useState } from "react"

export function MovieNote({ movieId, title, initial }: { movieId: number; title: string; initial: string }) {
  const [value, setValue] = useState(initial)
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [error, setError] = useState("")
  const saved = useRef(initial)
  const ticket = useRef(0)

  async function save(next: string) {
    const trimmed = next.trim()
    if (trimmed === saved.current) {
      if (next !== saved.current) setValue(saved.current)
      return
    }
    const id = ++ticket.current
    setStatus("saving")
    setError("")
    try {
      const response = await fetch("/api/notes", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ movieId, note: trimmed }),
      })
      const body = (await response.json().catch(() => null)) as { error?: string; note?: string | null } | null
      if (id !== ticket.current) return
      if (!response.ok) {
        setStatus("error")
        setError(body?.error || "Couldn't save.")
        return
      }
      saved.current = body?.note ?? ""
      setValue(saved.current)
      setStatus("saved")
    } catch {
      if (id !== ticket.current) return
      setStatus("error")
      setError("Couldn't save.")
    }
  }

  return (
    <div className="mt-2 space-y-1">
      <textarea
        value={value}
        rows={2}
        maxLength={2000}
        placeholder="Add a note"
        aria-label={`Note on ${title}`}
        onChange={(event) => {
          setValue(event.target.value)
          if (status !== "idle") setStatus("idle")
        }}
        onBlur={() => {
          void save(value)
        }}
        className="w-full resize-y rounded-xl bg-background px-3 py-2 text-sm leading-relaxed ring-1 ring-foreground/10 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
      {status === "saved" ? <p className="text-xs text-muted-foreground">Saved</p> : null}
      {status === "error" ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
