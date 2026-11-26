"use client"

import { cellBackground } from "@/lib/genes/heatmap"
import { useCoverageAvailable } from "@/lib/hooks/use-clade-coverage"
import { type CellMode, type CountUnit, unitNoun } from "@/lib/genes/view"
import { GeneGlyph } from "@/components/genes/genes-glyph"
import { cn } from "@/lib/utils"

const STOPS = [0.05, 0.25, 0.5, 0.75, 1]
const GRADIENT = STOPS.map((t) => cellBackground(t * 100, 100))
  .filter(Boolean)
  .join(", ")

function Scale() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden>few</span>
      <span
        className="h-2.5 w-16 rounded-full border border-border/60"
        style={{ backgroundImage: `linear-gradient(to right, ${GRADIENT})` }}
        aria-hidden
      />
      <span aria-hidden>all</span>
      <span className="sr-only">Colour: from few to all of the clade</span>
    </span>
  )
}

/**
 * The one quiet line under the toolbar: the three match states, plus the colour scale
 * (Presence) or the one violin mark (Length). The full explanation sits in "How to read".
 */
export function GenesLegendLine({
  lens,
  singleGene,
  className,
}: {
  lens: CellMode
  singleGene?: boolean
  className?: string
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      <span className="inline-flex items-center gap-1.5">
        <GeneGlyph kind="found" /> found
      </span>
      <span className="inline-flex items-center gap-1.5">
        <GeneGlyph kind="alias" /> alias only
      </span>
      <span className="inline-flex items-center gap-1.5">
        <GeneGlyph kind="none" /> not found
      </span>
      {lens === "presence" ? (
        singleGene ? null : <Scale />
      ) : (
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-3 rounded-[3px] bg-amber-500/50" aria-hidden />
          two size groups
        </span>
      )}
    </div>
  )
}

/** Everything a cell can show, for the "How to read" popover. */
export function GenesHowToRead({
  lens,
  unit,
  singleGene,
}: {
  lens: CellMode
  unit: CountUnit
  singleGene?: boolean
}) {
  const unitLabel = unitNoun(unit)
  const searchable = useCoverageAvailable()
  const of = `the clade's ${unitLabel}${searchable ? " whose GFFs carry gene names" : ""}`
  return (
    <div className="space-y-3 text-xs leading-snug">
      <section className="space-y-1.5">
        <p className="font-medium">Match states</p>
        <p className="flex items-center gap-2">
          <GeneGlyph kind="found" /> Found as a gene symbol
        </p>
        <p className="flex items-center gap-2">
          <GeneGlyph kind="alias" /> Only as an alias: reported, not counted
        </p>
        <p className="flex items-center gap-2">
          <GeneGlyph kind="none" /> Not found
        </p>
        {searchable ? (
          <p className="flex items-center gap-2">
            <GeneGlyph kind="hatched" /> No gene names in these GFFs: cannot be searched by name
          </p>
        ) : null}
      </section>
      {lens === "presence" ? (
        <section className="space-y-1.5">
          <p className="font-medium">{singleGene ? "Bars" : "Tiles"}</p>
          <p className="text-muted-foreground">
            {singleGene
              ? `The track is the clade's size; the fill is the share of ${of} that has the name.`
              : `The colour is the share of ${of} that has the name. Hover a tile for the exact count.`}
          </p>
          {singleGene ? null : (
            <p className="text-muted-foreground">
              <Scale />
            </p>
          )}
        </section>
      ) : (
        <section className="space-y-1.5">
          <p className="font-medium">Violins</p>
          <p className="text-muted-foreground">
            The shape of the gene&apos;s length across the clade&apos;s annotations, on a log scale.
            The dark bar is the middle half and the light tick the median.
          </p>
          <p className="text-muted-foreground">
            <span className="text-amber-600 dark:text-amber-400">Amber</span>: the lengths form two
            size groups. Under 5 annotations only the median and range are drawn. Hover a violin for
            the numbers and for how many annotations carry several copies.
          </p>
        </section>
      )}
      <section className="space-y-1.5">
        <p className="font-medium">Clicks</p>
        <p className="text-muted-foreground">
          A {lens === "presence" ? (singleGene ? "bar" : "tile") : "violin"} lists the annotations
          behind it. The number under a clade&apos;s name lists every annotation of that clade.
        </p>
      </section>
    </div>
  )
}
