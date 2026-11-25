"use client"

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"

import { GenesCaveatPill } from "@/components/genes/genes-caveat"
import { VIEW_LABELS, type GenesView } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

const STEPS: GenesView[] = ["taxonomy", "annotations", "compare"]

export interface StepCounts {
  /** Annotations after the list filters, and before them. */
  annotations: { shown: number; total: number } | null
  /** Selected gene models. */
  selection: number
}

interface GenesStepNavProps {
  view: GenesView
  onViewChange: (view: GenesView) => void
  counts: StepCounts
  /** Right-aligned: copy link and the Download button. */
  trailing?: ReactNode
  className?: string
}

function Count({ children }: { children: ReactNode }) {
  return <span className="tabular-nums text-muted-foreground">{children}</span>
}

/**
 * The three levels as one row of steps: Overview › Annotations › Selection. Each step carries
 * its count; Selection pulses briefly when models are added or removed. An ARIA tablist.
 */
export function GenesStepNav({ view, onViewChange, counts, trailing, className }: GenesStepNavProps) {
  const current = STEPS.indexOf(view)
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
    let next = current
    if (e.key === "ArrowRight") next = (current + 1) % STEPS.length
    else if (e.key === "ArrowLeft") next = (current - 1 + STEPS.length) % STEPS.length
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = STEPS.length - 1
    else return
    e.preventDefault()
    onViewChange(STEPS[next]!)
    requestAnimationFrame(() => document.getElementById(`genes-tab-${STEPS[next]}`)?.focus())
  }

  const a = counts.annotations
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <div
        role="tablist"
        aria-label="Levels"
        onKeyDown={onKeyDown}
        className="flex min-w-0 items-center gap-0.5 text-sm"
      >
        {STEPS.map((id, i) => {
          const active = i === current
          return (
            <div key={id} className="flex items-center">
              {i > 0 ? (
                <span className="px-1 text-muted-foreground/60" aria-hidden>
                  ›
                </span>
              ) : null}
              <button
                type="button"
                role="tab"
                id={`genes-tab-${id}`}
                aria-selected={active}
                aria-controls={active ? `genes-panel-${id}` : undefined}
                tabIndex={active ? 0 : -1}
                onClick={() => onViewChange(id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 outline-none transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-muted font-semibold text-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <span>{VIEW_LABELS[id]}</span>
                {id === "annotations" && a ? (
                  <Count>
                    {a.shown === a.total
                      ? a.total.toLocaleString()
                      : `${a.shown.toLocaleString()} of ${a.total.toLocaleString()}`}
                  </Count>
                ) : null}
                {id === "compare" ? (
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
            </div>
          )
        })}
      </div>
      <GenesCaveatPill />
      <div className="ml-auto flex shrink-0 items-center gap-2">{trailing}</div>
    </div>
  )
}
