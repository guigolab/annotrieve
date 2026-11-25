"use client"

import type { ReactNode } from "react"

import { GenesAxisMode } from "@/components/genes/genes-axis-mode"
import { GenesHeatmapLegend } from "@/components/genes/genes-heatmap-legend"
import { GenesRankSelect, type GenesRankOption } from "@/components/genes/genes-rank-select"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import type { HeatmapShade } from "@/lib/genes/heatmap-layout"
import type { AxisMode, GridSort } from "@/lib/genes/lengths"
import type { CellMode, CountUnit } from "@/lib/genes/view"

const MODE_OPTIONS: { id: CellMode; label: string }[] = [
  { id: "presence", label: "Presence" },
  { id: "box", label: "Box plot" },
  { id: "dist", label: "Distribution" },
]

const UNIT_OPTIONS: { id: CountUnit; label: string }[] = [
  { id: "annotations", label: "Annotations" },
  { id: "species", label: "Species" },
]

const SHADE_OPTIONS: { id: HeatmapShade; label: string }[] = [
  { id: "clade", label: "Clade total" },
  { id: "matched", label: "Matched" },
]

const SORT_OPTIONS: { id: GridSort; label: string }[] = [
  { id: "spread", label: "Most uneven" },
  { id: "name", label: "Name" },
  { id: "prevalence", label: "Most common" },
]

interface GenesTaxonomyToolbarProps {
  mode: CellMode
  onModeChange: (mode: CellMode) => void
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
  /** Length modes cap the columns; how many genes were left out. */
  hiddenGenes: number
  unit: CountUnit
  onUnitChange: (unit: CountUnit) => void
  shade: HeatmapShade
  onShadeChange: (shade: HeatmapShade) => void
  axisMode: AxisMode
  onAxisModeChange: (mode: AxisMode) => void
  sort: GridSort
  onSortChange: (sort: GridSort) => void
  /** Right-aligned: the Download menu (Presence only). */
  trailing?: ReactNode
}

/**
 * The one toolbar of the Taxonomy view. "Group by" and "Show" are always there; the rest
 * belongs to the mode that is on: unit and shade for presence, scale for the length modes,
 * and the gene order for distributions.
 */
export function GenesTaxonomyToolbar({
  mode,
  onModeChange,
  viewRank,
  rankOptions,
  hideAutoRank,
  rankSelectDisabled,
  rankSelectDisabledReason,
  onViewRankChange,
  autoRank,
  geneCount,
  hiddenGenes,
  unit,
  onUnitChange,
  shade,
  onShadeChange,
  axisMode,
  onAxisModeChange,
  sort,
  onSortChange,
  trailing,
}: GenesTaxonomyToolbarProps) {
  const single = geneCount === 1
  return (
    <GenesViewToolbar>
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
        {!viewRank && !hideAutoRank && autoRank ? (
          <span className="text-xs text-muted-foreground">Auto: {autoRank}</span>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5">
        <span className="text-sm text-muted-foreground">Show</span>
        <GenesSegmentedControl label="Cells show" size="sm" value={mode} options={MODE_OPTIONS} onChange={onModeChange} />
      </div>

      {mode === "presence" ? (
        <>
          <GenesSegmentedControl label="Count unit" value={unit} size="sm" onChange={onUnitChange} options={UNIT_OPTIONS} />
          {!single ? (
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted-foreground">Shade by</span>
              <GenesSegmentedControl label="Shade tiles by" value={shade} size="sm" onChange={onShadeChange} options={SHADE_OPTIONS} />
            </div>
          ) : null}
        </>
      ) : (
        <>
          {mode === "dist" && !single ? (
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted-foreground">Sort genes</span>
              <GenesSegmentedControl label="Sort genes" size="sm" value={sort} options={SORT_OPTIONS} onChange={onSortChange} />
            </div>
          ) : null}
          {!single ? <GenesAxisMode value={axisMode} onChange={onAxisModeChange} /> : null}
          {hiddenGenes > 0 ? (
            <p className="text-xs text-muted-foreground">
              First {geneCount} of {geneCount + hiddenGenes} genes.
            </p>
          ) : null}
        </>
      )}

      <div className="ml-auto flex items-center gap-2">
        {mode === "presence" ? <GenesHeatmapLegend singleGene={single} shade={shade} className="hidden sm:flex" /> : null}
        {trailing}
      </div>
    </GenesViewToolbar>
  )
}
