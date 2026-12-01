"use client"

import { useEffect, useState } from "react"
import { Link2, Pin } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { useCompareStore } from "@/lib/genes/compare-store"
import { decodeSelection, encodeSelection, hydrateSelection } from "@/lib/genes/selection-url"
import { shareSelectionUrl, useSharedSelection } from "@/lib/genes/shared-selection"

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/**
 * A shared link asked for gene models. They are held, not applied: add them to the visitor's pins,
 * replace the pins with them, or ignore them.
 */
export function GenesSharedSelectionPrompt() {
  const refs = useSharedSelection((s) => s.refs)
  const clear = useSharedSelection((s) => s.clear)
  const own = useCompareStore((s) => s.pins.length)
  const [busy, setBusy] = useState(false)
  if (!refs) return null

  const apply = async (mode: "add" | "replace") => {
    setBusy(true)
    try {
      const { restored, missing } = await hydrateSelection(refs, () => null, mode)
      clear()
      toast.success(`${plural(restored, "gene model")} pinned`, {
        description: missing ? `${plural(missing, "model")} from the link ${missing === 1 ? "is" : "are"} no longer in the index.` : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label="Shared selection"
      role="status"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-sm"
    >
      <Link2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-medium">This link shares {plural(refs.length, "gene model")}.</span>{" "}
        <span className="text-muted-foreground">
          {own ? `You have ${plural(own, "pinned gene")}; nothing changes until you choose.` : "Pin them to compare them."}
        </span>
      </p>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        <Button type="button" size="sm" className="h-8" disabled={busy} onClick={() => void apply("add")}>
          {own ? "Add to my pins" : "Pin them"}
        </Button>
        {own ? (
          <Button type="button" size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => void apply("replace")}>
            Replace my pins
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" className="h-8" disabled={busy} onClick={clear}>
          Ignore
        </Button>
      </div>
    </section>
  )
}

/** Compare page: a link that carries `sel=` is held for the prompt, then the URL is cleaned. */
export function useCaptureSharedSelection() {
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("sel")
    if (!raw) return
    useSharedSelection.getState().capture(decodeSelection(raw))
    window.history.replaceState(null, "", "./")
  }, [])
}

/** Copies a link that shares the pinned gene models (the Compare page of whoever opens it). */
export function GenesShareSelection() {
  const count = useCompareStore((s) => s.pins.length)
  const copy = async () => {
    const link = shareSelectionUrl(encodeSelection(useCompareStore.getState().pins))
    try {
      await navigator.clipboard.writeText(link)
      toast.success("Link to this selection copied", {
        description: link.length > 2000 ? `The link is ${link.length.toLocaleString()} characters; some chat apps cut links that long.` : undefined,
      })
    } catch {
      toast.error("Could not copy the link")
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-8 shrink-0 gap-1.5 px-2.5"
      disabled={!count}
      onClick={() => void copy()}
      title="Copy a link that shares these gene models"
    >
      <Pin className="h-3.5 w-3.5" aria-hidden />
      <span className="hidden sm:inline">Share selection</span>
    </Button>
  )
}
