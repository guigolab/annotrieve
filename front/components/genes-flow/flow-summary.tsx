"use client"

import { formatDuration, plural, type SizeLevel } from "@/lib/genes/flow/clades"
import { cn } from "@/lib/utils"

export const SIZE_LEVEL: Record<SizeLevel, { dot: string; label: string; hint: string }> = {
  small: {
    dot: "bg-emerald-500",
    label: "Small",
    hint: "Runs right away.",
  },
  medium: {
    dot: "bg-amber-500",
    label: "Medium",
    hint: "Runs as a background job.",
  },
  large: {
    dot: "bg-destructive",
    label: "Large",
    hint: "Too large for the browser. Narrow it, or use the API.",
  },
}

interface FlowSummaryProps {
  species: number
  sequences: number
  seconds: number
  level: SizeLevel
  /** Species carrying the genes before any clade is chosen. */
  overallSpecies: number
  className?: string
}

/** What the current selection would download, on one line. */
export function FlowSummary({
  species,
  sequences,
  seconds,
  level,
  overallSpecies,
  className,
}: FlowSummaryProps) {
  if (species === 0) {
    return (
      <p
        className={cn("text-sm tabular-nums text-muted-foreground", className)}
      >
        {overallSpecies > 0
          ? `${overallSpecies.toLocaleString()} species have these genes. Select clades to continue.`
          : "Select clades to continue."}
      </p>
    )
  }
  const l = SIZE_LEVEL[level]
  return (
    <p
      role="status"
      className={cn("flex flex-wrap items-center gap-x-2 text-sm tabular-nums", className)}
      title={`${l.hint} Estimated time ${formatDuration(seconds)}.`}
    >
      <span className="font-medium">{species.toLocaleString()} species</span>
      <span className="text-muted-foreground">
        ~{plural(sequences, "sequence")}
      </span>
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <i className={cn("h-2 w-2 rounded-full", l.dot)} aria-hidden />
        {l.label}
      </span>
    </p>
  )
}
