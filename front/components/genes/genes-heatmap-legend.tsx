"use client"

import { cellBackground } from "@/lib/genes/heatmap"
import { useCoverageAvailable } from "@/lib/hooks/use-clade-coverage"
import type { CellMode, CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

const STOPS = [0.05, 0.25, 0.5, 0.75, 1]

function Swatch({ kind }: { kind: "found" | "alias" | "none" | "hatched" }) {
  if (kind === "hatched") {
    return (
      <span
        className="inline-block h-2.5 w-3.5 rounded-[3px] border border-border"
        style={{
          backgroundImage:
            "repeating-linear-gradient(135deg, var(--muted-foreground) 0 1px, transparent 1px 4px)",
          opacity: 0.6,
        }}
        aria-hidden
      />
    )
  }
  if (kind === "found") {
    return <span className="inline-block h-2.5 w-3.5 rounded-[3px] bg-primary" aria-hidden />
  }
  if (kind === "alias") {
    return <span className="inline-block h-2.5 w-3.5 rounded-[3px] border-2 border-primary" aria-hidden />
  }
  return (
    <span className="inline-flex h-2.5 w-3.5 items-center justify-center" aria-hidden>
      <span className="h-1 w-1 rounded-full bg-muted-foreground/60" />
    </span>
  )
}

/**
 * The one glossary every level uses: found by symbol, alias only, not found. The Presence lens
 * adds the colour scale; the Length lens explains the violin and its marks.
 */
export function GenesHeatmapLegend({
  lens,
  unit,
  singleGene,
  className,
}: {
  lens: CellMode
  unit: CountUnit
  singleGene?: boolean
  className?: string
}) {
  const unitLabel = unit === "species" ? "species" : "annotations"
  const searchable = useCoverageAvailable()
  const gradient = STOPS.map((t) => cellBackground(t * 100, 100))
    .filter(Boolean)
    .join(", ")
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <Swatch kind="found" /> found as a gene symbol
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Swatch kind="alias" /> alias only
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Swatch kind="none" /> not found
      </span>
      {searchable && lens === "presence" && !singleGene ? (
        <span className="inline-flex items-center gap-1.5">
          <Swatch kind="hatched" /> no gene names in these GFFs
        </span>
      ) : null}
      {lens === "presence" ? (
        singleGene ? (
          <span>Bar: share of the clade&apos;s {unitLabel} with the name</span>
        ) : (
          <span className="inline-flex items-center gap-2">
            <span>
              Tile: share of the clade&apos;s {unitLabel}
              {searchable ? " with gene names" : ""}
            </span>
            <span
              className="h-2.5 w-20 rounded-full border border-border/60"
              style={{ backgroundImage: `linear-gradient(to right, ${gradient})` }}
              aria-hidden
            />
            <span aria-hidden>few → all</span>
          </span>
        )
      ) : (
        <span>
          Violin: length shape on a log scale · bar = middle half · light tick = median ·
          line = 5th–95th percentile · <span className="text-amber-600 dark:text-amber-400">↕ two size groups</span> ·
          ⁺ many copies
        </span>
      )}
    </div>
  )
}
