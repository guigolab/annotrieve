"use client"

import type { KeyboardEvent, ReactNode } from "react"

import { TAB_VIEWS, VIEW_LABELS, type GenesView } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

export interface TabCounts {
  /** Annotations after the list filters, and before them. */
  annotations: { shown: number; total: number } | null
  /** Gene tracks the Compare tab draws, and how many the annotations chosen would give. */
  compare?: { shown: number; total: number } | null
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
 * The page's tabs: Presence · Length · Annotations · Compare. Each is a view of its own; Annotations
 * (annotations) and Compare (gene tracks) carry a count. An ARIA tablist with arrow-key navigation.
 */
export function GenesTabs({ view, onViewChange, counts, trailing, className }: GenesTabsProps) {
  const current = TAB_VIEWS.indexOf(view)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = TAB_VIEWS.length
    let next = current
    if (e.key === "ArrowRight") next = (current + 1) % n
    else if (e.key === "ArrowLeft") next = (current - 1 + n) % n
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = n - 1
    else return
    e.preventDefault()
    const id = TAB_VIEWS[next]!
    onViewChange(id)
    requestAnimationFrame(() => document.getElementById(`genes-tab-${id}`)?.focus())
  }

  const countOf = (id: string) => (id === "annotations" ? counts.annotations : id === "compare" ? counts.compare : null)
  return (
    <div className={cn("flex min-w-0 items-end gap-3", className)}>
      <div
        role="tablist"
        aria-label="Views"
        onKeyDown={onKeyDown}
        className="-mb-px flex min-w-0 items-end overflow-x-auto [scrollbar-width:none]"
      >
        {TAB_VIEWS.map((id, i) => {
          const active = i === current
          const n = countOf(id)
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
              {n ? (
                <span className="hidden tabular-nums text-muted-foreground sm:inline">
                  {n.shown === n.total ? n.total.toLocaleString() : `${n.shown.toLocaleString()} of ${n.total.toLocaleString()}`}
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
