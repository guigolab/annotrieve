"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Dna } from "lucide-react"

import { GenesLengthsView } from "@/components/genes/genes-lengths-view"
import { GenesOverviewSection } from "@/components/genes/genes-overview"
import type { GenesRankOption } from "@/components/genes/genes-rank-select"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTaxonomyToolbar, type GeneOrder } from "@/components/genes/genes-taxonomy-toolbar"
import { cladeSize, type HeatmapPinned } from "@/components/genes/genes-heatmap-table"
import type { FlatTreeNode } from "@/lib/api/taxons"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { GenesFilter } from "@/lib/genes/filters"
import { geneSetTotals, scopeTotal, type GeneTotal } from "@/lib/genes/gene-set-totals"
import {
  DEFAULT_AXIS_MODE,
  lengthColumnsOfTerms,
  LENGTHS_MAX_COLUMNS,
  memberNames,
  type AxisMode,
} from "@/lib/genes/lengths"
import type { HitTree, HitTreeNode } from "@/lib/genes/tree"
import type { CellMode, CountUnit } from "@/lib/genes/view"
import { searchableIn, useCladeCoverage } from "@/lib/hooks/use-clade-coverage"
import { useScopeLengths } from "@/lib/hooks/use-gene-lengths"
import { useTaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

/** A grouping with fewer rows than this opens its largest clades on its own. */
const AUTO_OPEN_BELOW = 8
/** …until about this many rows show. */
const AUTO_OPEN_TARGET = 15
/** Eukaryota: the scope when the query names no include taxa. */
const EUKARYOTA = "2759"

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
  /** Open the annotations behind a tile or violin (clade × gene); a violin sorts them by length. */
  onOpenCell: (nodeId: string, gene: string, opts?: { sortByLength?: boolean }) => void
  /** Open every annotation of a clade. */
  onOpenClade: (nodeId: string) => void
  /** Open the annotations that have a name, over the whole scope. */
  onOpenName: (gene: string, opts?: { sortByLength?: boolean }) => void
  /** Open every annotation of the scope. */
  onOpenAll: () => void
  /** The names as typed, for "Set order". */
  queryNames: string[]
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
 * Overview: one clade × gene matrix under a pinned "All clades" row, seen through two lenses.
 * Presence shows the share of each clade with the name; Length shows a violin of how long it is.
 * Each lens shows only its own measure; both share the rows, the gene order, the clade sizes
 * under the names and the click: a tile or violin lists its annotations.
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
  onOpenName,
  onOpenAll,
  queryNames,
  className,
}: GenesTaxonomyViewProps) {
  // Kept here so switching lenses and back does not lose them.
  const [axisMode, setAxisMode] = useState<AxisMode>(DEFAULT_AXIS_MODE)
  const [order, setOrder] = useState<GeneOrder>("set")
  const [autoOpen, setAutoOpen] = useState(true)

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
    // Set order: the order the names were typed in (the server may answer in another).
    const typed = queryNames.map((n) => n.trim().toLowerCase())
    const rank = (t: ResolvedTerm) => {
      const input = adapter?.terms[t.termIndex]?.input?.trim().toLowerCase()
      const i = typed.indexOf(input ?? t.id)
      return i < 0 ? typed.length : i
    }
    const idx = activeTerms.map((_, i) => i).sort((a, b) => rank(activeTerms[a]!) - rank(activeTerms[b]!))
    if (order === "found") idx.sort((a, b) => (totals[b]?.found ?? 0) - (totals[a]?.found ?? 0))
    else if (order === "uneven" && shares) idx.sort((a, b) => spread(shares[b]!) - spread(shares[a]!))
    return idx.map((i) => activeTerms[i]!)
  }, [activeTerms, order, totals, shares, queryNames, adapter])

  const totalByTerm = useMemo(() => {
    const m = new Map<number, GeneTotal>()
    activeTerms.forEach((t, i) => m.set(t.termIndex, totals[i]!))
    return m
  }, [activeTerms, totals])

  // A prefix term stays one column in both lenses; its Length cell pools the names it covers.
  const lengthGenes = useMemo(
    () => lengthColumnsOfTerms(orderedTerms).slice(0, LENGTHS_MAX_COLUMNS),
    [orderedTerms],
  )

  // Whole-scope lengths for the Length lens's "All clades" row.
  const scopeLengths = useScopeLengths({
    enabled: !loading && mode === "length" && lengthGenes.length > 0,
    geneNames: memberNames(lengthGenes),
    includeTaxids,
    excludeTaxids,
  })

  // The scope's size and, with `/coverage`, how much of it carries gene names: "All clades"
  // is then a share of the same kind of denominator as every clade row.
  const scopeIds = useMemo(
    () => (includeTaxids.length ? includeTaxids.map(String) : [EUKARYOTA]),
    [includeTaxids],
  )
  const excludeIds = useMemo(() => excludeTaxids.map(String), [excludeTaxids])
  const scopeCoverage = useCladeCoverage([...scopeIds, ...excludeIds], Boolean(adapter))
  const scopeCounts = useMemo(() => {
    if (!adapter) return null
    const sum = (ids: string[], of: (id: string, i: number) => number) => ids.reduce((a, id, i) => a + of(id, i), 0)
    const inc = adapter.cladeTotals(scopeIds, unit)
    const exc = adapter.cladeTotals(excludeIds, unit)
    const size = Math.max(scope, sum(scopeIds, (_, i) => inc[i] ?? 0) - sum(excludeIds, (_, i) => exc[i] ?? 0))
    const named = (id: string) => (scopeCoverage ? searchableIn(scopeCoverage.get(id), unit) : null)
    const searchable = scopeCoverage
      ? Math.max(scope, sum(scopeIds, (id) => named(id) ?? 0) - sum(excludeIds, (id) => named(id) ?? 0))
      : null
    return { size, searchable }
  }, [adapter, scopeIds, excludeIds, unit, scope, scopeCoverage])

  const scopeSize = useMemo(
    () => (scopeCounts ? cladeSize("all clades", scopeCounts.size, scopeCounts.searchable, unit, onOpenAll) : null),
    [scopeCounts, unit, onOpenAll],
  )

  const pinned = useMemo((): HeatmapPinned | null => {
    if (!orderedTerms.length || !scopeCounts) return null
    return {
      totals: orderedTerms.map((t) => totalByTerm.get(t.termIndex) ?? { found: 0, aliasOnly: 0 }),
      base: scopeCounts.searchable ?? scopeCounts.size,
      size: scopeSize,
    }
  }, [orderedTerms, totalByTerm, scopeCounts, scopeSize])

  // Clade sizes under the names in the Length lens, in the Presence lens's unit.
  const cladeSizes = useMemo(() => {
    const m = new Map<string, number>()
    if (!adapter || mode !== "length") return m
    const ids = rows.visible.map((r) => r.node.id)
    adapter.cladeTotals(ids, unit).forEach((n, i) => m.set(ids[i]!, n))
    return m
  }, [adapter, mode, rows.visible, unit])

  // Open the largest clades when a grouping gives only a handful of rows (once per tree).
  const autoKeyRef = useRef("")
  useEffect(() => {
    if (!tree || !autoOpen) return
    const key = `${viewRank ?? ""}|${tree.roots.map((r) => r.id).join(",")}`
    if (key === autoKeyRef.current) return
    autoKeyRef.current = key
    if (expanded.size > 0) return
    const ids = autoOpenIds(tree.roots)
    if (ids.length) setExpanded(new Set(ids))
  }, [tree, autoOpen, viewRank, expanded.size, setExpanded])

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
          viewRank={viewRank}
          orderedTerms={orderedTerms}
          pinned={pinned}
          onOpenCell={onOpenCell}
          onOpenClade={onOpenClade}
          onOpenName={onOpenName}
        />
      ) : (
        <GenesLengthsView
          className="min-h-0 flex-1"
          rows={rows}
          genes={lengthGenes}
          expanded={expanded}
          loading={loading}
          onToggleExpand={onToggleExpand}
          includeTaxids={includeTaxids}
          excludeTaxids={excludeTaxids}
          axisMode={axisMode}
          unit={unit}
          scope={scopeLengths.matrix}
          scopeSize={scopeSize}
          cladeSizes={cladeSizes}
          onOpenCell={onOpenCell}
          onOpenClade={onOpenClade}
          onOpenName={onOpenName}
        />
      )}
    </div>
  )
}
