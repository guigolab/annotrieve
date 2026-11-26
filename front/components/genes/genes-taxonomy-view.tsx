"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import type { HeatmapPinned } from "@/components/genes/genes-heatmap-table"
import { GenesLengthsView } from "@/components/genes/genes-lengths-view"
import type { GroupByProps } from "@/components/genes/genes-matrix-controls"
import { GenesOverviewSection } from "@/components/genes/genes-overview"
import type { GenesRankOption } from "@/components/genes/genes-rank-select"
import type { FlatTreeNode } from "@/lib/api/taxons"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { GenesFilter } from "@/lib/genes/filters"
import { geneSetTotals } from "@/lib/genes/gene-set-totals"
import {
  DEFAULT_AXIS_MODE,
  lengthColumnsOfTerms,
  LENGTHS_MAX_COLUMNS,
  type AxisMode,
} from "@/lib/genes/lengths"
import type { HitTree, HitTreeNode } from "@/lib/genes/tree"
import type { CountUnit } from "@/lib/genes/view"
import { useScopeCounts } from "@/lib/hooks/use-clade-counts"
import { useScopeLengths } from "@/lib/hooks/use-gene-lengths"
import { useTaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"

/** A grouping with fewer rows than this opens its largest clades on its own. */
const AUTO_OPEN_BELOW = 8
/** …until about this many rows show. */
const AUTO_OPEN_TARGET = 15

interface GenesTaxonomyViewProps {
  /** Which of the two clade × gene tabs to draw. */
  view: "presence" | "length"
  adapter: GenesHitsAdapter | null
  filter: GenesFilter
  tree: HitTree | null
  expanded: Set<string>
  setExpanded: (next: Set<string>) => void
  loading?: boolean
  onToggleExpand: (id: string) => void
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
  /** The names as typed: the column order. */
  queryNames: string[]
  className?: string
}

/** Which clades to open so a short grouping fills the screen: the largest first, one level each. */
function autoOpenIds(roots: HitTreeNode[], below = AUTO_OPEN_BELOW, target = AUTO_OPEN_TARGET): string[] {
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
 * What Presence and Length share: the clade rows (Group by, open clades), the gene columns in
 * the order they were typed, and the scope's "All clades" numbers. Each tab draws its own toolbar.
 */
export function GenesTaxonomyView({
  view,
  adapter,
  filter,
  tree,
  expanded,
  setExpanded,
  loading,
  onToggleExpand,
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
  // Kept here so switching tabs and back does not lose it.
  const [axisMode, setAxisMode] = useState<AxisMode>(DEFAULT_AXIS_MODE)

  const rows = useTaxonomyRows(tree, expanded, viewRank)

  const activeTerms = useMemo(
    () => (adapter ? adapter.activeTerms(filter.excludeTerms) : []),
    [adapter, filter.excludeTerms],
  )

  // Columns follow the order the names were typed (the server may answer in another), and
  // show as typed ("TP53"): requests are case-folded, so the server echoes "tp53".
  const orderedTerms = useMemo((): ResolvedTerm[] => {
    const typed = queryNames.map((n) => n.trim())
    const lower = typed.map((n) => n.toLowerCase())
    const indexOf = (t: ResolvedTerm) => {
      const input = adapter?.terms[t.termIndex]?.input?.trim().toLowerCase()
      return lower.indexOf(input ?? t.id)
    }
    return [...activeTerms]
      .sort((a, b) => {
        const ia = indexOf(a)
        const ib = indexOf(b)
        return (ia < 0 ? lower.length : ia) - (ib < 0 ? lower.length : ib)
      })
      .map((t) => {
        const i = indexOf(t)
        return i >= 0 && lower[i] === t.name.toLowerCase() ? { ...t, name: typed[i]! } : t
      })
  }, [activeTerms, queryNames, adapter])

  const lengthGenes = useMemo(
    () => lengthColumnsOfTerms(orderedTerms).slice(0, LENGTHS_MAX_COLUMNS),
    [orderedTerms],
  )

  const scopeLengths = useScopeLengths({
    enabled: !loading && view === "length" && lengthGenes.length > 0,
    geneNames: lengthGenes.map((g) => g.id),
    includeTaxids,
    excludeTaxids,
  })

  // "All clades": the scope's sizes; Length always counts annotations.
  const scopeUnit: CountUnit = view === "length" ? "annotations" : unit
  const scopeCounts = useScopeCounts(adapter, includeTaxids, excludeTaxids, scopeUnit)

  const pinned = useMemo((): HeatmapPinned | null => {
    if (!adapter || !orderedTerms.length || !scopeCounts) return null
    const totals = geneSetTotals(adapter.rows, orderedTerms.map((t) => t.termIndex), unit, taxonIndex)
    const found = totals.reduce((m, t) => Math.max(m, t.found), 0)
    return {
      totals,
      base: Math.max(scopeCounts.named ?? scopeCounts.catalogue, found),
      counts: scopeCounts,
      onOpen: onOpenAll,
    }
  }, [adapter, orderedTerms, unit, taxonIndex, scopeCounts, onOpenAll])

  // Open the largest clades when a grouping gives only a handful of rows. It runs after the
  // changes that clear the open clades (gene set, scope, grouping: see useGenesExplorer), once
  // that clear has landed, so a manual collapse is never undone.
  const resetKey = `${viewRank ?? ""}|${queryNames.join(",")}|${includeTaxids.join(",")}|${excludeTaxids.join(",")}`
  const lastResetRef = useRef<string | null>(null)
  const pendingRef = useRef(false)
  useEffect(() => {
    if (resetKey === lastResetRef.current) return
    lastResetRef.current = resetKey
    pendingRef.current = true
  }, [resetKey])
  useEffect(() => {
    if (!pendingRef.current || !tree || expanded.size > 0) return
    pendingRef.current = false
    const ids = autoOpenIds(tree.roots)
    if (ids.length) setExpanded(new Set(ids))
  }, [tree, expanded.size, setExpanded, resetKey])

  const groupBy: GroupByProps = {
    viewRank,
    rankOptions,
    hideAutoRank,
    disabled: rankSelectDisabled,
    disabledReason: rankSelectDisabledReason,
    onViewRankChange,
    autoRank: rows.roots[0]?.rank ?? null,
  }

  return view === "presence" ? (
    <GenesOverviewSection
      className={className}
      adapter={adapter}
      filter={filter}
      rows={rows}
      expanded={expanded}
      loading={loading}
      onToggleExpand={onToggleExpand}
      unit={unit}
      onUnitChange={onUnitChange}
      viewRank={viewRank}
      groupBy={groupBy}
      orderedTerms={orderedTerms}
      pinned={pinned}
      includeTaxids={includeTaxids}
      excludeTaxids={excludeTaxids}
      onOpenCell={onOpenCell}
      onOpenClade={onOpenClade}
      onOpenName={onOpenName}
    />
  ) : (
    <GenesLengthsView
      className={className}
      adapter={adapter}
      rows={rows}
      genes={lengthGenes}
      expanded={expanded}
      loading={loading}
      onToggleExpand={onToggleExpand}
      includeTaxids={includeTaxids}
      excludeTaxids={excludeTaxids}
      viewRank={viewRank}
      groupBy={groupBy}
      axisMode={axisMode}
      onAxisModeChange={setAxisMode}
      scope={scopeLengths.matrix}
      scopeCounts={scopeCounts}
      onOpenCell={onOpenCell}
      onOpenClade={onOpenClade}
      onOpenName={onOpenName}
      onOpenAll={onOpenAll}
    />
  )
}
