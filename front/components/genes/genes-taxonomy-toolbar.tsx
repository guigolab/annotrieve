"use client"

import { SlidersHorizontal } from "lucide-react"

import { AXIS_MODE_HINT } from "@/components/genes/genes-axis-mode"
import { GenesHeatmapLegend } from "@/components/genes/genes-heatmap-legend"
import { GenesRankSelect, type GenesRankOption } from "@/components/genes/genes-rank-select"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { AxisMode } from "@/lib/genes/lengths"
import type { CellMode, CountUnit } from "@/lib/genes/view"
import { useMediaQuery } from "@/lib/hooks/use-media-query"

const LENS_OPTIONS: { id: CellMode; label: string }[] = [
  { id: "presence", label: "Presence" },
  { id: "length", label: "Length" },
]

const UNIT_OPTIONS: { id: CountUnit; label: string }[] = [
  { id: "species", label: "Species" },
  { id: "annotations", label: "Annotations" },
]

/** How the gene columns are ordered; the order holds in both lenses. */
export type GeneOrder = "set" | "found" | "uneven"

const ORDER_OPTIONS: { id: GeneOrder; label: string }[] = [
  { id: "set", label: "Set order" },
  { id: "found", label: "Most found" },
  { id: "uneven", label: "Most uneven" },
]

const AXIS_OPTIONS: { id: AxisMode; label: string }[] = [
  { id: "span", label: "Same span" },
  { id: "own", label: "Each gene" },
  { id: "common", label: "Shared" },
]

interface GenesTaxonomyToolbarProps {
  lens: CellMode
  onLensChange: (lens: CellMode) => void
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank?: boolean
  rankSelectDisabled?: boolean
  rankSelectDisabledReason?: string | null
  onViewRankChange: (rank: string | null) => void
  /** The rank Auto resolved to, shown beside "Auto". */
  autoRank?: string | null
  /** Number of gene columns. */
  geneCount: number
  unit: CountUnit
  onUnitChange: (unit: CountUnit) => void
  order: GeneOrder
  onOrderChange: (order: GeneOrder) => void
  axisMode: AxisMode
  onAxisModeChange: (mode: AxisMode) => void
  autoOpen: boolean
  onAutoOpenChange: (on: boolean) => void
}

/**
 * The Overview's one toolbar row: Lens, Group by, Count, Genes order and a Display popover. The
 * legend sits on a quiet line under it and changes with the lens.
 */
export function GenesTaxonomyToolbar({
  lens,
  onLensChange,
  viewRank,
  rankOptions,
  hideAutoRank,
  rankSelectDisabled,
  rankSelectDisabledReason,
  onViewRankChange,
  autoRank,
  geneCount,
  unit,
  onUnitChange,
  order,
  onOrderChange,
  axisMode,
  onAxisModeChange,
  autoOpen,
  onAutoOpenChange,
}: GenesTaxonomyToolbarProps) {
  const single = geneCount === 1
  const phone = useMediaQuery("(max-width: 640px)")

  const count = (
    <div className="flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground">Count</span>
      <GenesSegmentedControl label="Count unit" size="sm" value={unit} options={UNIT_OPTIONS} onChange={onUnitChange} />
    </div>
  )
  const genes = !single ? (
    <div className="flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground">Genes</span>
      <GenesSegmentedControl label="Order genes by" size="sm" value={order} options={ORDER_OPTIONS} onChange={onOrderChange} />
    </div>
  ) : null
  const displayOptions = (
    <>
      <div className="space-y-1.5">
        <p className="text-xs font-medium">Length scale</p>
        <GenesSegmentedControl label="Length scale" size="sm" stretch value={axisMode} options={AXIS_OPTIONS} onChange={onAxisModeChange} />
        <p className="text-xs leading-snug text-muted-foreground">{AXIS_MODE_HINT[axisMode]}</p>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="genes-auto-open"
          checked={autoOpen}
          onCheckedChange={(v) => onAutoOpenChange(v === true)}
          className="mt-0.5"
        />
        <Label htmlFor="genes-auto-open" className="cursor-pointer text-xs font-normal leading-snug">
          Open the largest clades on their own when a grouping gives fewer than 8 rows
        </Label>
      </div>
    </>
  )

  return (
    <div className="space-y-1.5 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <GenesSegmentedControl label="Lens" size="sm" value={lens} options={LENS_OPTIONS} onChange={onLensChange} />

        <div className="flex items-center gap-1.5">
          <span className="text-sm text-muted-foreground">Group by</span>
          <GenesRankSelect
            viewRank={viewRank}
            options={rankOptions}
            hideAuto={hideAutoRank}
            disabled={rankSelectDisabled}
            disabledReason={rankSelectDisabledReason}
            onViewRankChange={onViewRankChange}
            triggerClassName="h-8 w-auto gap-1.5 border-transparent bg-transparent px-2 text-sm font-medium hover:bg-muted/60"
          />
          {!viewRank && !hideAutoRank && autoRank && !phone ? (
            <span className="text-xs text-muted-foreground">Auto: {autoRank}</span>
          ) : null}
        </div>

        {phone ? null : count}
        {phone ? null : genes}

        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-sm font-normal text-muted-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              {phone ? "View" : "Display"}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] space-y-4 p-3">
            {phone ? (
              <div className="flex flex-col items-start gap-3">
                {count}
                {genes}
                <GenesHeatmapLegend lens={lens} unit={unit} singleGene={single} />
              </div>
            ) : null}
            {displayOptions}
          </PopoverContent>
        </Popover>
      </div>
      {phone ? null : <GenesHeatmapLegend lens={lens} unit={unit} singleGene={single} />}
    </div>
  )
}
