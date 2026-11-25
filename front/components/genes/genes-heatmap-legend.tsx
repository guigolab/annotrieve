"use client"

import { cellBackground } from "@/lib/genes/heatmap"
import type { HeatmapShade } from "@/lib/genes/heatmap-layout"
import { cn } from "@/lib/utils"

const STOPS = [0.05, 0.25, 0.5, 0.75, 1]

/** What the tile colour means: the share of a clade (or of its matches) that carries the gene. */
export function GenesHeatmapLegend({
  singleGene,
  shade = "clade",
  className,
}: {
  singleGene?: boolean
  shade?: HeatmapShade
  className?: string
}) {
  if (singleGene) {
    return (
      <p className={cn("items-center text-xs text-muted-foreground", className)}>
        Track = clade total · fill = matches the gene
      </p>
    )
  }
  const gradient = STOPS.map((t) => cellBackground(t * 100, 100))
    .filter(Boolean)
    .join(", ")
  return (
    <div
      className={cn(
        "items-center gap-2 text-xs text-muted-foreground",
        className,
      )}
      aria-label={
        shade === "clade"
          ? "Colour scale: share of all the clade's records that carry the gene"
          : "Colour scale: share of the clade's matched records that carry the gene"
      }
    >
      <span>{shade === "clade" ? "Share of clade total" : "Share of matched"}</span>
      <span
        className="h-2.5 w-24 rounded-full border border-border/60"
        style={{ backgroundImage: `linear-gradient(to right, ${gradient})` }}
        aria-hidden
      />
      <span aria-hidden>few → all</span>
    </div>
  )
}
