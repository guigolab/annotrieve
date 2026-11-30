"use client"

import { Button } from "@/components/ui/button"

interface GenesSelectionBarProps {
  annotations: number
  sequences: number
  /** Offer "Select best per species" (only when a species has several listed annotations). */
  canSelectBest: boolean
  onSelectBest: () => void
  onClear: () => void
  onGet: () => void
}

/** What the ticked rows come to, and what to do with them. Shown only while rows are ticked. */
export function GenesSelectionBar({ annotations, sequences, canSelectBest, onSelectBest, onClear, onGet }: GenesSelectionBarProps) {
  return (
    <div
      role="region"
      aria-label="Selected annotations"
      className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm"
    >
      <span className="font-medium" role="status" aria-live="polite">
        {annotations.toLocaleString()} annotation{annotations === 1 ? "" : "s"} selected
      </span>
      <span className="text-muted-foreground tabular-nums">
        {sequences.toLocaleString()} sequence{sequences === 1 ? "" : "s"}
      </span>
      <span className="ml-auto flex items-center gap-1.5">
        {canSelectBest ? (
          <Button type="button" size="sm" variant="ghost" className="h-8" onClick={onSelectBest}>
            Select best per species
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" className="h-8" onClick={onClear}>
          Clear
        </Button>
        <Button type="button" size="sm" variant="outline" className="h-8" onClick={onGet}>
          Get sequences for selection
        </Button>
      </span>
    </div>
  )
}
