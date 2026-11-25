"use client"

import { useMemo, useState, type ReactNode } from "react"
import { Dna } from "lucide-react"

import { GenesGridView } from "@/components/genes/genes-grid-view"
import { GenesLengthsView } from "@/components/genes/genes-lengths-view"
import { GenesOverviewSection } from "@/components/genes/genes-overview"
import type { GenesRankOption } from "@/components/genes/genes-rank-select"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTaxonomyToolbar } from "@/components/genes/genes-taxonomy-toolbar"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import type { GenesFilter } from "@/lib/genes/filters"
import { DEFAULT_HEATMAP_SHADE, type HeatmapShade } from "@/lib/genes/heatmap-layout"
import {
  DEFAULT_AXIS_MODE,
  genesOfTerms,
  LENGTHS_MAX_COLUMNS,
  type AxisMode,
  type GridSort,
} from "@/lib/genes/lengths"
import type { HitTree } from "@/lib/genes/tree"
import type { CellMode, CountUnit } from "@/lib/genes/view"
import { useTaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

interface GenesTaxonomyViewProps {
  adapter: GenesHitsAdapter | null
  filter: GenesFilter
  tree: HitTree | null
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  mode: CellMode
  onModeChange: (mode: CellMode) => void
  unit: CountUnit
  onUnitChange: (unit: CountUnit) => void
  includeTaxids: number[]
  excludeTaxids: number[]
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank?: boolean
  rankSelectDisabled?: boolean
  rankSelectDisabledReason?: string | null
  onViewRankChange: (rank: string | null) => void
  /** The Download menu; only Presence has one. */
  exportMenu?: ReactNode
  className?: string
}

/**
 * Genes across the taxonomy: the same clade rows and the same genes in every mode, with the
 * cells showing how many annotations have the gene (presence), or how long it is (box plots,
 * distributions). One toolbar, one tree on the left; only the cells change.
 */
export function GenesTaxonomyView({
  adapter,
  filter,
  tree,
  expanded,
  loading,
  onToggleExpand,
  mode,
  onModeChange,
  unit,
  onUnitChange,
  includeTaxids,
  excludeTaxids,
  viewRank,
  rankOptions,
  hideAutoRank,
  rankSelectDisabled,
  rankSelectDisabledReason,
  onViewRankChange,
  exportMenu,
  className,
}: GenesTaxonomyViewProps) {
  // Kept here so switching modes and back does not lose them.
  const [shade, setShade] = useState<HeatmapShade>(DEFAULT_HEATMAP_SHADE)
  const [axisMode, setAxisMode] = useState<AxisMode>(DEFAULT_AXIS_MODE)
  const [sort, setSort] = useState<GridSort>("spread")

  const rows = useTaxonomyRows(tree, expanded, viewRank)

  const activeTerms = useMemo(
    () => (adapter ? adapter.activeTerms(filter.excludeTerms) : []),
    [adapter, filter.excludeTerms],
  )
  const allGenes = useMemo(() => genesOfTerms(activeTerms), [activeTerms])
  const genes = useMemo(() => allGenes.slice(0, LENGTHS_MAX_COLUMNS), [allGenes])

  // Presence counts terms (a prefix is one column); the length modes count the genes they spell out.
  const geneCount = mode === "presence" ? activeTerms.length : genes.length
  const hiddenGenes = mode === "presence" ? 0 : allGenes.length - genes.length
  const empty = !loading && (!rows.roots.length || !geneCount)

  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}>
      {!loading && !empty ? (
        <GenesTaxonomyToolbar
          mode={mode}
          onModeChange={onModeChange}
          viewRank={viewRank}
          rankOptions={rankOptions}
          hideAutoRank={hideAutoRank}
          rankSelectDisabled={rankSelectDisabled}
          rankSelectDisabledReason={rankSelectDisabledReason}
          onViewRankChange={onViewRankChange}
          autoRank={rows.roots[0]?.rank ?? null}
          geneCount={geneCount}
          hiddenGenes={hiddenGenes}
          unit={unit}
          onUnitChange={onUnitChange}
          shade={shade}
          onShadeChange={setShade}
          axisMode={axisMode}
          onAxisModeChange={setAxisMode}
          sort={sort}
          onSortChange={setSort}
          trailing={mode === "presence" ? exportMenu : null}
        />
      ) : null}

      {empty ? (
        <GenesStateCard
          icon={<Dna />}
          title={!rows.roots.length ? "No eukaryotic lineages in these hits." : "No gene names to show."}
          hint={!rows.roots.length ? "Try broadening the taxonomic scope." : "Add genes in the query bar."}
        />
      ) : mode === "presence" ? (
        <GenesOverviewSection
          className="min-h-0 flex-1"
          adapter={adapter}
          filter={filter}
          rows={rows}
          expanded={expanded}
          loading={loading}
          onToggleExpand={onToggleExpand}
          unit={unit}
          shade={shade}
          viewRank={viewRank}
        />
      ) : mode === "box" ? (
        <GenesLengthsView
          className="min-h-0 flex-1"
          rows={rows}
          genes={genes}
          expanded={expanded}
          loading={loading}
          onToggleExpand={onToggleExpand}
          includeTaxids={includeTaxids}
          excludeTaxids={excludeTaxids}
          axisMode={axisMode}
        />
      ) : (
        <GenesGridView
          className="min-h-0 flex-1"
          rows={rows}
          genes={genes}
          expanded={expanded}
          loading={loading}
          onToggleExpand={onToggleExpand}
          includeTaxids={includeTaxids}
          excludeTaxids={excludeTaxids}
          axisMode={axisMode}
          sort={sort}
        />
      )}
    </div>
  )
}
