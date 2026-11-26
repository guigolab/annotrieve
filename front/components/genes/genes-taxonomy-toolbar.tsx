"use client"

import type { ReactNode } from "react"
import { Info, SlidersHorizontal } from "lucide-react"

import { AXIS_MODE_HINT } from "@/lib/genes/lengths"
import { GenesHowToRead, GenesLegendLine } from "@/components/genes/genes-heatmap-legend"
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
import { usePhone } from "@/lib/hooks/use-media-query"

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

function Field({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium">{title}</p>
      {children}
      {hint ? <p className="text-xs leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

/**
 * The Overview's toolbar: the two choices that change the question (Lens, Group by) stay in
 * view; the set-and-forget ones (Count, gene order, length scale, auto-open) sit in Display,
 * and the full legend in "How to read". A one-line legend runs underneath.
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
  const phone = usePhone()
  const ghost = "h-8 gap-1.5 px-2 text-sm font-normal text-muted-foreground"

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

        <div className="ml-auto flex items-center gap-1">
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className={ghost} aria-label="How to read">
                <Info className="h-3.5 w-3.5" aria-hidden />
                {phone ? null : "How to read"}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-3">
              <GenesHowToRead lens={lens} unit={unit} singleGene={single} />
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className={ghost}>
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
                Display
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] space-y-4 p-3">
              <Field title="Count">
                <GenesSegmentedControl label="Count unit" size="sm" stretch value={unit} options={UNIT_OPTIONS} onChange={onUnitChange} />
              </Field>
              {!single ? (
                <Field title="Order genes by">
                  <GenesSegmentedControl label="Order genes by" size="sm" stretch value={order} options={ORDER_OPTIONS} onChange={onOrderChange} />
                </Field>
              ) : null}
              <Field title="Length scale" hint={AXIS_MODE_HINT[axisMode]}>
                <GenesSegmentedControl label="Length scale" size="sm" stretch value={axisMode} options={AXIS_OPTIONS} onChange={onAxisModeChange} />
              </Field>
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
            </PopoverContent>
          </Popover>
        </div>
      </div>
      <GenesLegendLine lens={lens} singleGene={single} />
    </div>
  )
}
