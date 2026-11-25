"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  FlowHeatmapTable,
  type HeatmapNameColumn,
} from "@/components/genes-flow/flow-heatmap-table"
import { GenesHeatmapLegend } from "@/components/genes/genes-heatmap-legend"
import { GENES_TREE_PAGE_SIZE } from "@/components/genes/genes-overview-constants"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import type { GenesFilter } from "@/lib/genes/filters"
import { flattenHitTree, type HitTree } from "@/lib/genes/tree"
import { cn } from "@/lib/utils"

const EMPTY_ROOTS: HitTree["roots"] = []

interface FlowMatrixProps {
  adapter: GenesHitsAdapter | null
  filter: GenesFilter
  tree: HitTree | null
  expanded: Set<string>
  onToggleExpand: (id: string) => void
  viewRank: string | null
  selected: Set<string>
  onToggleSelect: (id: string) => void
  /** Refine settings are active; the counts here do not follow them. */
  refined?: boolean
  className?: string
}

/** The per-gene view of the clades: one column per gene, one tick box per clade. */
export function FlowMatrix({
  adapter,
  filter,
  tree,
  expanded,
  onToggleExpand,
  viewRank,
  selected,
  onToggleSelect,
  refined,
  className,
}: FlowMatrixProps) {
  const [limit, setLimit] = useState(GENES_TREE_PAGE_SIZE)
  const keyRef = useRef("")

  const activeTerms = useMemo(
    () => (adapter ? adapter.activeTerms(filter.excludeTerms) : []),
    [adapter, filter.excludeTerms],
  )
  const columns = useMemo(
    (): HeatmapNameColumn[] =>
      activeTerms.map((t) => ({ name: t.name, id: t.id, count: t.count })),
    [activeTerms],
  )

  const roots = tree?.roots ?? EMPTY_ROOTS
  const all = useMemo(() => flattenHitTree(roots, expanded), [roots, expanded])

  useEffect(() => {
    const key = `${viewRank ?? ""}|${roots.map((r) => r.id).join(",")}`
    if (key !== keyRef.current) {
      keyRef.current = key
      setLimit(GENES_TREE_PAGE_SIZE)
    }
  }, [viewRank, roots])

  const visible = useMemo(() => all.slice(0, limit), [all, limit])
  const rowCounts = useMemo(() => {
    if (!adapter || !visible.length) return []
    return adapter.overviewRowCounts(
      filter.excludeTerms,
      visible.map((r) => r.node.id),
      viewRank,
      "species",
    )
  }, [adapter, filter.excludeTerms, visible, viewRank])
  const onLoadMore = useCallback(() => setLimit((n) => n + GENES_TREE_PAGE_SIZE), [])

  if (!adapter || !columns.length || !roots.length) return null

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <GenesHeatmapLegend className="flex" lens="presence" unit="annotations" singleGene={columns.length === 1} />
        {refined ? (
          <p className="text-xs text-muted-foreground">
            Counts cover every source; Refine does not apply here.
          </p>
        ) : null}
      </div>
      <FlowHeatmapTable
        columns={columns}
        activeColumnCount={activeTerms.length}
        rows={visible}
        rowCounts={rowCounts}
        expanded={expanded}
        unit="species"
        singleGeneBars={columns.length === 1}
        onToggleExpand={onToggleExpand}
        selectedIds={selected}
        onToggleSelect={onToggleSelect}
        remaining={Math.max(0, all.length - visible.length)}
        onLoadMore={onLoadMore}
        className="h-[min(60vh,34rem)] rounded-md border border-border"
      />
    </div>
  )
}
