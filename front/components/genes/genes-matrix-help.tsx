"use client"

import { GeneGlyph } from "@/components/genes/genes-glyph"
import { HelpSection } from "@/components/genes/genes-view-actions"
import type { CladeCounts } from "@/lib/genes/clade-counts"
import { cellBackground } from "@/lib/genes/heatmap"
import { formatShare } from "@/lib/genes/heatmap-layout"
import { type CountUnit, unitNoun } from "@/lib/genes/view"

const GRADIENT = [0.05, 0.25, 0.5, 0.75, 1]
  .map((t) => cellBackground(t * 100, 100))
  .filter(Boolean)
  .join(", ")

const fmt = (n: number) => n.toLocaleString()

/** What the clade size under each name means, with the scope's own numbers when known. */
function SizesSection({ unit, scope }: { unit: CountUnit; scope: CladeCounts | null }) {
  const u = unitNoun(unit)
  return (
    <HelpSection title="Under each clade">
      <p className="text-muted-foreground">
        <span className="font-medium text-foreground">with gene names / in Annotrieve</span>: {u} whose GFF
        carries gene names in the gene index, then all {u} of the clade in Annotrieve. Click the numbers to list
        the clade.
      </p>
      {scope && scope.named != null && scope.indexed != null ? (
        <p className="text-muted-foreground">
          In your scope: {fmt(scope.catalogue)} {u} in Annotrieve, {fmt(scope.indexed)} in the gene index,{" "}
          {fmt(scope.named)} with gene names ({formatShare(scope.named, scope.catalogue)}).
        </p>
      ) : null}
    </HelpSection>
  )
}

/** "How to read" for the Presence tab: tiles (or bars), their states, colours, numbers, clicks. */
export function PresenceHelp({
  unit,
  singleGene,
  scope,
  coverage,
}: {
  unit: CountUnit
  singleGene: boolean
  scope: CladeCounts | null
  /** Whether the gene index reports which GFFs carry names. */
  coverage: boolean
}) {
  const u = unitNoun(unit)
  const base = coverage ? `the clade's ${u} whose GFF carries gene names` : `the clade's ${u}`
  return (
    <>
      <HelpSection title={singleGene ? "Each bar" : "Each tile"}>
        <p className="text-muted-foreground">
          The share of {base} that have the gene as a gene symbol. Hover {singleGene ? "a bar" : "a tile"} for the
          counts behind it.
        </p>
        {singleGene ? null : (
          <p className="flex items-center gap-1.5 text-muted-foreground">
            few
            <span
              className="h-2.5 w-20 rounded-full border border-border/60"
              style={{ backgroundImage: `linear-gradient(to right, ${GRADIENT})` }}
              aria-hidden
            />
            all
          </p>
        )}
      </HelpSection>
      <HelpSection title="What you can see">
        <p className="flex items-center gap-2"><GeneGlyph kind="found" /> Found as a gene symbol</p>
        <p className="flex items-center gap-2"><GeneGlyph kind="alias" /> Only as an alias: shown, not counted</p>
        <p className="flex items-center gap-2"><GeneGlyph kind="none" /> Not found as a gene symbol</p>
        {coverage ? (
          <p className="flex items-center gap-2"><GeneGlyph kind="hatched" /> No gene names in the clade&apos;s GFFs: cannot be searched</p>
        ) : null}
      </HelpSection>
      <SizesSection unit={unit} scope={scope} />
      <HelpSection title="All clades">
        <p className="text-muted-foreground">The first row: the same, over your whole scope.</p>
      </HelpSection>
      <HelpSection title="Clicks">
        <p className="text-muted-foreground">
          A {singleGene ? "bar" : "tile"} opens a card at the bottom with one dot per annotation behind it, by
          length; hover a dot to see whose it is. From the card, list them in Annotations.
        </p>
      </HelpSection>
    </>
  )
}

/** "How to read" for the Length tab: one violin, its marks, the scale, clicks. */
export function LengthHelp({ unit, scope }: { unit: CountUnit; scope: CladeCounts | null }) {
  return (
    <>
      <HelpSection title="Each violin">
        <p className="text-muted-foreground">
          How long the gene is across the clade&apos;s annotations that have it as a gene symbol, on a log scale.
          The outline is the shape of all lengths, the dark bar the middle half, the light tick the median, the thin
          line the 5th to 95th percentile.
        </p>
        <p className="text-muted-foreground">
          <span className="text-amber-600 dark:text-amber-400">Amber</span>: the lengths form two size groups. Under 5
          annotations, only the median and the range are drawn. Hover a violin for every number, including how many
          annotations carry several copies.
        </p>
      </HelpSection>
      <HelpSection title="Scale">
        <p className="text-muted-foreground">
          Each gene has its own axis, under its name. The Scale control sets how wide those axes are; its hint says
          what can be compared.
        </p>
      </HelpSection>
      <SizesSection unit={unit} scope={scope} />
      <HelpSection title="Clicks">
        <p className="text-muted-foreground">
          A violin opens a card at the bottom with one dot per annotation; drag across the dots to pick a length
          range, then list those in Annotations.
        </p>
      </HelpSection>
    </>
  )
}
