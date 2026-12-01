"use client"

import { GitCompareArrows } from "lucide-react"

import { Button } from "@/components/ui/button"

interface GenesSelectionBarProps {
  annotations: number
  /** Single genes chosen in the banner, from annotations not taken whole. */
  genes: number
  /** Annotations in Compare, whole or by gene. */
  compareAnnotations: number
  sequences: number
  /** Offer "Select best per species" (only when a species has several listed annotations). */
  canSelectBest: boolean
  onSelectBest: () => void
  onClear: () => void
  onGet: () => void
  /** Draw the ticked annotations in the Compare tab. */
  onCompare: () => void
}

/** What the ticked rows come to, and what to do with them. Shown only while rows are ticked. */
export function GenesSelectionBar({ annotations, genes, compareAnnotations, sequences, canSelectBest, onSelectBest, onClear, onGet, onCompare }: GenesSelectionBarProps) {
  return (
    <div
      role="region"
      aria-label="Selected annotations"
      className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm"
    >
      <span className="font-medium" role="status" aria-live="polite">
        {[
          annotations ? `${annotations.toLocaleString()} annotation${annotations === 1 ? "" : "s"}` : null,
          genes ? `${genes.toLocaleString()} single gene${genes === 1 ? "" : "s"}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}{" "}
        selected
      </span>
      {annotations ? (
        <span className="text-muted-foreground tabular-nums">
          {sequences.toLocaleString()} sequence{sequences === 1 ? "" : "s"}
        </span>
      ) : null}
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
        <Button type="button" size="sm" className="h-8 gap-1.5" onClick={onCompare} title="Draw the selected annotations and genes in the Compare tab">
          <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
          Compare {compareAnnotations.toLocaleString()}
        </Button>
      </span>
    </div>
  )
}
