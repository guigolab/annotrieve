"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Dna } from "lucide-react"

import { LengthViolinCell } from "@/components/genes/genes-length-cell"
import { GenesLengthsView } from "@/components/genes/genes-lengths-view"
import { GenesOverviewSection } from "@/components/genes/genes-overview"
import type { GenesRankOption } from "@/components/genes/genes-rank-select"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTaxonomyToolbar, type GeneOrder } from "@/components/genes/genes-taxonomy-toolbar"
import type { HeatmapPinned } from "@/components/genes/genes-heatmap-table"
import type { FlatTreeNode } from "@/lib/api/taxons"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { GenesFilter } from "@/lib/genes/filters"
import { geneSetTotals, scopeTotal, type GeneTotal } from "@/lib/genes/gene-set-totals"
import {
  cellKey,
  DEFAULT_AXIS_MODE,
  geneAxis,
  genesOfTerms,
  LENGTHS_MAX_COLUMNS,
  type AxisMode,
} from "@/lib/genes/lengths"
import type { HitTree, HitTreeNode } from "@/lib/genes/tree"
import type { CellMode, CountUnit } from "@/lib/genes/view"
import { SCOPE_COLUMN_ID, useScopeLengths } from "@/lib/hooks/use-gene-lengths"
import { useTaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

/** A grouping with fewer rows than this opens its largest clades on its own. */
const AUTO_OPEN_BELOW = 8
/** …until about this many rows show. */
const AUTO_OPEN_TARGET = 15

interface GenesTaxonomyViewProps {
  adapter: GenesHitsAdapter | null
  filter: GenesFilter
  tree: HitTree | null
  expanded: Set<string>
  setExpanded: (next: Set<string>) => void
  loading?: boolean
  onToggleExpand: (id: string) => void
  mode: CellMode
  onModeChange: (mode: CellMode) => void
  unit: CountUnit
  onUnitChange: (unit: CountUnit) => void
  includeTaxids: number[]
  excludeTaxids: number[]
  taxonIndex: Map<string, FlatTreeNode>
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank?: boolean
  rankSelectDisabled?: boolean
  rankSelectDisabledReason?: string | null
  onViewRankChange: (rank: string | null) => void
  /** Open the annotations behind a tile or violin (clade × gene). */
  onOpenCell: (nodeId: string, gene: string) => void
  /** Open every annotation of a clade. */
  onOpenClade: (nodeId: string) => void
  className?: string
}

/** Spread of the per-clade shares of one column: high when the name is patchy across clades. */
function spread(shares: number[]): number {
  if (shares.length < 2) return 0
  const mean = shares.reduce((a, b) => a + b, 0) / shares.length
  return shares.reduce((a, b) => a + (b - mean) ** 2, 0) / shares.length
}

/** Which clades to open so a short grouping fills the screen: the largest first, one level each. */
export function autoOpenIds(roots: HitTreeNode[], below = AUTO_OPEN_BELOW, target = AUTO_OPEN_TARGET): string[] {
  if (roots.length >= below) return []
  const open: string[] = []
  let rows = roots.length
  const queue = [...roots].sort((a, b) => b.count - a.count)
  while (queue.length && rows < target) {
    const node = queue.shift()!
    if (!node.children.length) continue
    open.push(node.id)
    rows += node.children.length
    queue.push(...node.children)
    queue.sort((a, b) => b.count - a.count)
  }
  return open
}

/**
 * Overview: one clade × gene matrix with two pinned "All clades" rows, seen through two lenses.
 * Presence shows the share of each clade with the name; Length shows a violin of how long it is.
 * Both share the rows, the gene order and the click: a tile or violin lists its annotations.
 */
export function GenesTaxonomyView({
  adapter,
  filter,
  tree,
  expanded,
  setExpanded,
  loading,
  onToggleExpand,
  mode,
  onModeChange,
  unit,
  onUnitChange,
  includeTaxids,
  excludeTaxids,
  taxonIndex,
  viewRank,
  rankOptions,
  hideAutoRank,
  rankSelectDisabled,
  rankSelectDisabledReason,
  onViewRankChange,
  onOpenCell,
  onOpenClade,
  className,
}: GenesTaxonomyViewProps) {
  // Kept here so switching lenses and back does not lose them.
  const [axisMode, setAxisMode] = useState<AxisMode>(DEFAULT_AXIS_MODE)
  const [order, setOrder] = useState<GeneOrder>("set")
  const [autoOpen, setAutoOpen] = useState(true)
  const [autoNote, setAutoNote] = useState<string | null>(null)

  const rows = useTaxonomyRows(tree, expanded, viewRank)

  const activeTerms = useMemo(
    () => (adapter ? adapter.activeTerms(filter.excludeTerms) : []),
    [adapter, filter.excludeTerms],
  )

  const totals = useMemo(
    () =>
      adapter
        ? geneSetTotals(adapter.rows, activeTerms.map((t) => t.termIndex), unit, taxonIndex)
        : [],
    [adapter, activeTerms, unit, taxonIndex],
  )
  const scope = useMemo(
    () => (adapter ? scopeTotal(adapter.rows, unit, taxonIndex) : 0),
    [adapter, unit, taxonIndex],
  )

  // Per-clade shares of each term over the rows on screen, for "Most uneven".
  const shares = useMemo(() => {
    if (!adapter || order !== "uneven" || !rows.visible.length) return null
    const counts = adapter.overviewRowCounts(
      filter.excludeTerms,
      rows.visible.map((r) => r.node.id),
      viewRank,
      "annotations",
    )
    return activeTerms.map((_, i) =>
      counts.map((c) => (c.n > 0 ? (c.byName[i] ?? 0) / c.n : 0)),
    )
  }, [adapter, order, rows.visible, filter.excludeTerms, viewRank, activeTerms])

  const orderedTerms = useMemo((): ResolvedTerm[] => {
    const idx = activeTerms.map((_, i) => i)
    if (order === "found") idx.sort((a, b) => (totals[b]?.found ?? 0) - (totals[a]?.found ?? 0))
    else if (order === "uneven" && shares) idx.sort((a, b) => spread(shares[b]!) - spread(shares[a]!))
    return idx.map((i) => activeTerms[i]!)
  }, [activeTerms, order, totals, shares])

  const totalByTerm = useMemo(() => {
    const m = new Map<number, GeneTotal>()
    activeTerms.forEach((t, i) => m.set(t.termIndex, totals[i]!))
    return m
  }, [activeTerms, totals])

  const lengthGenes = useMemo(
    () => genesOfTerms(orderedTerms).slice(0, LENGTHS_MAX_COLUMNS),
    [orderedTerms],
  )
  const lengthTotals = useMemo(() => {
    const m = new Map<string, GeneTotal>()
    for (const t of orderedTerms) {
      if (!t.isPrefix) m.set(t.id, totalByTerm.get(t.termIndex)!)
    }
    return m
  }, [orderedTerms, totalByTerm])

  // Whole-scope lengths for the pinned Length row, in both lenses (one small call).
  const scopeLengths = useScopeLengths({
    enabled: !loading && lengthGenes.length > 0,
    geneNames: lengthGenes.map((g) => g.name),
    includeTaxids,
    excludeTaxids,
  })

  const pinned = useMemo((): HeatmapPinned | null => {
    if (!orderedTerms.length) return null
    const matrix = scopeLengths.matrix
    return {
      totals: orderedTerms.map((t) => totalByTerm.get(t.termIndex) ?? { found: 0, aliasOnly: 0 }),
      scope,
      renderLength: (index, width, height) => {
        const term = orderedTerms[index]
        if (!term || !matrix) return null
        if (term.isPrefix) {
          return (
            <div
              className="flex h-full items-center justify-center text-[11px] text-muted-foreground"
              style={{ width }}
              data-tip-primary={`${term.name} covers ${term.names?.length ?? 0} names`}
              data-tip-secondary="Open the Length lens to see each one"
            >
              {term.names?.length ?? 0} names
            </div>
          )
        }
        const cell = matrix.cells.get(cellKey(term.id, SCOPE_COLUMN_ID))
        return (
          <LengthViolinCell
            gene={term.name}
            clade="all clades"
            cell={cell}
            cladeTotal={matrix.clade.get(SCOPE_COLUMN_ID) ?? 0}
            width={width}
            height={height}
            axis={geneAxis([cell])}
            compact
          />
        )
      },
    }
  }, [orderedTerms, totalByTerm, scope, scopeLengths.matrix])

  // Open the largest clades when a grouping gives only a handful of rows (once per tree).
  const autoKeyRef = useRef("")
  useEffect(() => {
    if (!tree || !autoOpen) return
    const key = `${viewRank ?? ""}|${tree.roots.map((r) => r.id).join(",")}`
    if (key === autoKeyRef.current) return
    autoKeyRef.current = key
    if (expanded.size > 0) return
    const ids = autoOpenIds(tree.roots)
    if (!ids.length) {
      setAutoNote(null)
      return
    }
    setExpanded(new Set(ids))
    const names = tree.roots.filter((r) => ids.includes(r.id)).map((r) => r.label)
    const rank = tree.roots[0]?.rank ?? "this rank"
    setAutoNote(
      `${names.join(", ")} opened on ${names.length === 1 ? "its" : "their"} own: grouping by ${rank} gave only ${tree.roots.length} rows.`,
    )
  }, [tree, autoOpen, viewRank, expanded.size, setExpanded])

  const onToggle = useCallback(
    (id: string) => {
      setAutoNote(null)
      onToggleExpand(id)
    },
    [onToggleExpand],
  )

  const geneCount = mode === "presence" ? activeTerms.length : lengthGenes.length
  const empty = !loading && (!rows.roots.length || !geneCount)

  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}>
      {!loading && !empty ? (
        <GenesTaxonomyToolbar
          lens={mode}
          onLensChange={onModeChange}
          viewRank={viewRank}
          rankOptions={rankOptions}
          hideAutoRank={hideAutoRank}
          rankSelectDisabled={rankSelectDisabled}
          rankSelectDisabledReason={rankSelectDisabledReason}
          onViewRankChange={onViewRankChange}
          autoRank={rows.roots[0]?.rank ?? null}
          geneCount={geneCount}
          unit={unit}
          onUnitChange={onUnitChange}
          order={order}
          onOrderChange={setOrder}
          axisMode={axisMode}
          onAxisModeChange={setAxisMode}
          autoOpen={autoOpen}
          onAutoOpenChange={setAutoOpen}
        />
      ) : null}

      {autoNote && !empty ? (
        <p className="pb-1.5 text-xs text-muted-foreground" role="status">
          {autoNote}
        </p>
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
          onToggleExpand={onToggle}
          unit={unit}
          viewRank={viewRank}
          orderedTerms={orderedTerms}
          pinned={pinned}
          onOpenCell={onOpenCell}
          onOpenClade={onOpenClade}
        />
      ) : (
        <GenesLengthsView
          className="min-h-0 flex-1"
          rows={rows}
          genes={lengthGenes}
          expanded={expanded}
          loading={loading}
          onToggleExpand={onToggle}
          includeTaxids={includeTaxids}
          excludeTaxids={excludeTaxids}
          axisMode={axisMode}
          unit={unit}
          scope={scopeLengths.matrix}
          totals={lengthTotals}
          onOpenCell={onOpenCell}
          onOpenClade={onOpenClade}
        />
      )}
    </div>
  )
}
