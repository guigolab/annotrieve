"use client"

import { HelpCircle } from "lucide-react"
import type { ReactNode } from "react"

import { GenesViewTabs } from "@/components/genes/genes-view-tabs"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { GenesView } from "@/lib/genes/view"

export interface AnnotationsSummary {
  visible: number
  species: number
  overview: number
}

const HINTS: Record<GenesView, string> = {
  taxonomy:
    "Each gene across the taxonomy: how many annotations have it, or how long it is. Open a clade to go deeper.",
  annotations:
    "One row per annotation. Click a tile to pin a gene; hover it to preview.",
  compare: "Gene structure side by side, for what you pinned.",
}

interface GenesViewBarProps {
  view: GenesView
  onViewChange: (view: GenesView) => void
  pinCount: number
  /** What is left after the filters (Annotations view only). */
  annotationsSummary?: AnnotationsSummary | null
  /** Whole-scope count, used in every other view. */
  scopeLabel: string
  /** Right-aligned actions (copy link). */
  trailing?: ReactNode
}

/**
 * The view switcher and what it shows: the same gene set seen as clades, annotations or a
 * comparison. Each view keeps its own controls and Download in its toolbar below.
 */
export function GenesViewBar({
  view,
  onViewChange,
  pinCount,
  annotationsSummary = null,
  scopeLabel,
  trailing,
}: GenesViewBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
      <GenesViewTabs view={view} onViewChange={onViewChange} pinCount={pinCount} />
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="About this view"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-3 text-sm text-muted-foreground">
          {HINTS[view]}
        </PopoverContent>
      </Popover>
      <div className="ml-auto flex min-w-0 items-center gap-3">
        {view === "annotations" && annotationsSummary ? (
          <Funnel summary={annotationsSummary} />
        ) : (
          <span
            className="truncate text-sm tabular-nums text-muted-foreground"
            aria-live="polite"
          >
            {scopeLabel}
          </span>
        )}
        {trailing}
      </div>
    </div>
  )
}

/** What is left after the filters. */
function Funnel({ summary }: { summary: AnnotationsSummary }) {
  const { visible, species, overview } = summary
  const filtered = overview > 0 && visible !== overview
  return (
    <div
      className="flex items-center gap-3 text-sm tabular-nums text-muted-foreground"
      aria-live="polite"
    >
      {filtered ? (
        <span
          className="hidden h-1 w-20 overflow-hidden rounded-full bg-muted sm:block"
          aria-hidden
        >
          <span
            className="block h-full rounded-full bg-primary"
            style={{
              width: `${Math.max(2, Math.round((visible / overview) * 100))}%`,
            }}
          />
        </span>
      ) : null}
      <span>
        <span className="font-medium text-foreground">
          {visible.toLocaleString()}
        </span>
        {filtered ? ` of ${overview.toLocaleString()}` : ""}{" "}
        {visible === 1 ? "annotation" : "annotations"} ·{" "}
        <span className="font-medium text-foreground">
          {species.toLocaleString()}
        </span>{" "}
        species
      </span>
    </div>
  )
}
