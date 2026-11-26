"use client"

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"

import { GENES_VIEWS, VIEW_LABELS, type GenesView } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

export interface TabCounts {
  /** Annotations after the list filters, and before them. */
  annotations: { shown: number; total: number } | null
  /** Selected gene models. */
  selection: number
}

interface GenesTabsProps {
  view: GenesView
  onViewChange: (view: GenesView) => void
  counts: TabCounts
  /** Right-aligned, shared by every tab (the folded caveat, Copy link). */
  trailing?: ReactNode
  className?: string
}

/**
 * The page's four tabs: Presence · Length · Annotations · Selection. Each is a view of its own;
 * only Annotations and Selection carry a count. Selection's count pulses when models are added
 * or removed. An ARIA tablist with arrow-key navigation.
 */
export function GenesTabs({ view, onViewChange, counts, trailing, className }: GenesTabsProps) {
  const current = GENES_VIEWS.indexOf(view)
  const [pulse, setPulse] = useState(false)
  const prevSel = useRef(counts.selection)
  useEffect(() => {
    if (prevSel.current === counts.selection) return
    prevSel.current = counts.selection
    setPulse(true)
    const t = window.setTimeout(() => setPulse(false), 900)
    return () => window.clearTimeout(t)
  }, [counts.selection])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = GENES_VIEWS.length
    let next = current
    if (e.key === "ArrowRight") next = (current + 1) % n
    else if (e.key === "ArrowLeft") next = (current - 1 + n) % n
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = n - 1
    else return
    e.preventDefault()
    const id = GENES_VIEWS[next]!
    onViewChange(id)
    requestAnimationFrame(() => document.getElementById(`genes-tab-${id}`)?.focus())
  }

  const a = counts.annotations
  return (
    <div className={cn("flex min-w-0 items-end gap-3", className)}>
      <div
        role="tablist"
        aria-label="Views"
        onKeyDown={onKeyDown}
        className="-mb-px flex min-w-0 items-end overflow-x-auto [scrollbar-width:none]"
      >
        {GENES_VIEWS.map((id, i) => {
          const active = i === current
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`genes-tab-${id}`}
              aria-selected={active}
              aria-controls={active ? `genes-panel-${id}` : undefined}
              tabIndex={active ? 0 : -1}
              onClick={() => onViewChange(id)}
              className={cn(
                "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 text-sm outline-none transition-colors sm:px-3",
                "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                active
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
              )}
            >
              {VIEW_LABELS[id]}
              {id === "annotations" && a ? (
                <span className="hidden tabular-nums text-muted-foreground sm:inline">
                  {a.shown === a.total
                    ? a.total.toLocaleString()
                    : `${a.shown.toLocaleString()} of ${a.total.toLocaleString()}`}
                </span>
              ) : null}
              {id === "selection" ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-xs tabular-nums transition-colors duration-300",
                    counts.selection > 0 ? "bg-primary/15 text-primary" : "text-muted-foreground",
                    pulse && "bg-primary text-primary-foreground",
                  )}
                >
                  <span className="sr-only">, </span>
                  {counts.selection}
                  <span className="sr-only"> selected</span>
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2 pb-1.5">{trailing}</div>
    </div>
  )
}
