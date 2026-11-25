"use client"

import { type KeyboardEvent } from "react"
import type { GenesView } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

interface GenesViewTabsProps {
  view: GenesView
  onViewChange: (view: GenesView) => void
  pinCount: number
  className?: string
}

const STEPS: { id: GenesView; label: string }[] = [
  { id: "taxonomy", label: "Taxonomy" },
  { id: "annotations", label: "Annotations" },
  { id: "compare", label: "Compare" },
]

/**
 * The views of the same gene set (taxonomy, annotations, compare) as an ARIA tablist.
 * The page panel is `genes-panel-<id>`. Compare stays reachable but dimmed until a gene
 * is pinned.
 */
export function GenesViewTabs({
  view,
  onViewChange,
  pinCount,
  className,
}: GenesViewTabsProps) {
  const current = STEPS.findIndex((s) => s.id === view)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next = current
    if (e.key === "ArrowRight") next = (current + 1) % STEPS.length
    else if (e.key === "ArrowLeft")
      next = (current - 1 + STEPS.length) % STEPS.length
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = STEPS.length - 1
    else return
    e.preventDefault()
    onViewChange(STEPS[next]!.id)
    requestAnimationFrame(() =>
      document.getElementById(`genes-tab-${STEPS[next]!.id}`)?.focus(),
    )
  }

  return (
    <div
      role="tablist"
      aria-label="Genes views"
      onKeyDown={onKeyDown}
      className={cn(
        "inline-flex h-9 items-center rounded-md border border-border bg-muted/40 p-0.5 text-sm",
        className,
      )}
    >
      {STEPS.map((step, i) => {
        const active = i === current
        const dim = step.id === "compare" && pinCount === 0 && !active
        return (
          <button
            key={step.id}
            type="button"
            role="tab"
            id={`genes-tab-${step.id}`}
            aria-selected={active}
            // Only the active view has a rendered panel; do not point at ids that do not exist.
            aria-controls={active ? `genes-panel-${step.id}` : undefined}
            tabIndex={active ? 0 : -1}
            onClick={() => onViewChange(step.id)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-sm px-3 font-medium outline-none transition-colors",
              "focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
              dim && "text-muted-foreground/60",
            )}
          >
            {step.label}
            {step.id === "compare" && pinCount > 0 ? (
              <span className="rounded-full bg-primary/15 px-1.5 text-xs tabular-nums text-primary">
                <span className="sr-only">, </span>
                {pinCount}
                <span className="sr-only"> pinned</span>
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
