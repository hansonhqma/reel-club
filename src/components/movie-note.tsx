"use client"

import { useEffect, useRef, useState } from "react"
import { StickyNote } from "lucide-react"
import { Button } from "@/components/ui/button"

export function MovieNote({
  movieId,
  title,
  rank,
  label,
  score,
  initial,
  startOpen = false,
}: {
  movieId: number
  title: string
  rank: number
  label: string
  score: number
  initial: string
  startOpen?: boolean
}) {
  const [open, setOpen] = useState(startOpen)
  const [value, setValue] = useState(initial)
  const [savedText, setSavedText] = useState(initial)
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [error, setError] = useState("")
  const ticket = useRef(0)
  const dirty = value.trim() !== savedText
  const panelId = `movie-note-${movieId}`

  useEffect(() => {
    if (status !== "saved") return
    const timer = window.setTimeout(() => setStatus("idle"), 2000)
    return () => window.clearTimeout(timer)
  }, [status])

  async function save() {
    const trimmed = value.trim()
    if (trimmed === savedText || status === "saving") return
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
      const next = body?.note ?? ""
      setSavedText(next)
      setValue(next)
      setStatus("saved")
    } catch {
      if (id !== ticket.current) return
      setStatus("error")
      setError("Couldn't save.")
    }
  }

  return (
    <li className="rounded-2xl bg-card px-3 py-3 ring-1 ring-foreground/10">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="w-8 text-center font-heading text-2xl tabular-nums text-primary">{rank}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-heading text-xl leading-tight">{title}</span>
          <span className="text-sm text-muted-foreground">{label}</span>
        </span>
        {savedText ? <StickyNote className="size-4 shrink-0 text-muted-foreground" aria-label="Note" /> : null}
        <span className="font-heading text-2xl tabular-nums">{score.toFixed(1)}</span>
      </button>
      {open ? (
        <div id={panelId} className="mt-2 space-y-2">
          <textarea
            value={value}
            rows={2}
            maxLength={2000}
            placeholder="Add a note"
            aria-label={`Note on ${title}`}
            onChange={(event) => {
              setValue(event.target.value)
              if (status === "saved" || status === "error") setStatus("idle")
            }}
            className="w-full resize-y rounded-xl bg-background px-3 py-2 text-sm leading-relaxed ring-1 ring-foreground/10 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="lg"
              className="h-9 px-3"
              disabled={!dirty || status === "saving"}
              onClick={() => void save()}
            >
              {status === "saving" ? "Saving..." : "Save"}
            </Button>
            {status === "saved" ? <p className="text-xs text-muted-foreground">Saved</p> : null}
            {status === "error" ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  )
}
