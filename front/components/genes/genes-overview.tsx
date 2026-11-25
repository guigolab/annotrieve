"use client"

import { useRegisterExport } from "@/lib/genes/export-registry"
import { useCallback, useMemo, useState } from "react"
import { Dna } from "lucide-react"

import {
  GenesHeatmapTable,
  type HeatmapNameColumn,
  type HeatmapPinned,
} from "@/components/genes/genes-heatmap-table"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { NodeNameCounts } from "@/lib/genes/heatmap"
import type { GenesFilter } from "@/lib/genes/filters"
import {
  downloadHeatmapPng,
  downloadHeatmapSvg,
  downloadHeatmapTsv,
  heatmapExportFilename,
  renderHeatmapMatrixTsv,
  renderHeatmapSvg,
  renderHeatmapTsv,
  type HeatmapExportFormat,
} from "@/lib/genes/heatmap-export"
import { reconcileTotals } from "@/lib/genes/heatmap-layout"
import type { TaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

interface GenesOverviewSectionProps {
  adapter: GenesHitsAdapter | null
  filter: GenesFilter
  rows: TaxonomyRows
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  unit: CountUnit
  viewRank: string | null
  /** The columns in display order (the Genes sort); same terms as `adapter.activeTerms`. */
  orderedTerms: ResolvedTerm[]
  /** Pinned "All clades" rows, in `orderedTerms` order. */
  pinned?: HeatmapPinned | null
  onOpenCell?: (nodeId: string, gene: string) => void
  onOpenClade?: (nodeId: string) => void
  className?: string
}

/** Reorder one row's per-term counts from `activeTerms` order to display order. */
function permute(counts: NodeNameCounts, order: number[]): NodeNameCounts {
  return {
    n: counts.n,
    byName: order.map((i) => counts.byName[i] ?? 0),
    aliasByName: counts.aliasByName ? order.map((i) => counts.aliasByName![i] ?? 0) : undefined,
  }
}

/** Taxonomy, presence: how many annotations of each clade have each gene, as a tile heatmap. */
export function GenesOverviewSection({
  adapter,
  filter,
  rows,
  expanded,
  loading,
  onToggleExpand,
  unit,
  viewRank,
  orderedTerms,
  pinned = null,
  onOpenCell,
  onOpenClade,
  className,
}: GenesOverviewSectionProps) {
  const [exporting, setExporting] = useState(false)

  const activeTerms = useMemo(
    () => (adapter ? adapter.activeTerms(filter.excludeTerms) : []),
    [adapter, filter.excludeTerms],
  )

  const order = useMemo(
    () =>
      orderedTerms
        .map((t) => activeTerms.findIndex((a) => a.termIndex === t.termIndex))
        .filter((i) => i >= 0),
    [orderedTerms, activeTerms],
  )

  const columns = useMemo((): HeatmapNameColumn[] => {
    return order.map((i) => {
      const t = activeTerms[i]!
      return { name: t.name, id: t.id, count: t.count }
    })
  }, [order, activeTerms])

  const { roots, visible, remaining, total: allRows, loadMore: onLoadMore } = rows

  const rowCounts = useMemo(() => {
    if (!adapter || !visible.length) return []
    return adapter
      .overviewRowCounts(
        filter.excludeTerms,
        visible.map((r) => r.node.id),
        viewRank,
        unit,
      )
      .map((c) => permute(c, order))
  }, [adapter, filter.excludeTerms, visible, viewRank, unit, order])

  const rowTotals = useMemo(() => {
    if (!adapter || !visible.length) return []
    return reconcileTotals(
      rowCounts,
      adapter.cladeTotals(
        visible.map((r) => r.node.id),
        unit,
      ),
    )
  }, [adapter, rowCounts, visible, unit])

  const onExportHeatmap = useCallback(
    async (format: HeatmapExportFormat) => {
      if (!adapter || !roots.length || !columns.length) return
      setExporting(true)
      try {
        const exportRows = roots.map((node) => ({
          id: node.id,
          label: node.label,
          rank: node.rank,
        }))
        const exportCounts = adapter
          .overviewRowCounts(
            filter.excludeTerms,
            roots.map((r) => r.id),
            viewRank,
            unit,
          )
          .map((c) => permute(c, order))
        const exportTotals = reconcileTotals(
          exportCounts,
          adapter.cladeTotals(
            roots.map((r) => r.id),
            unit,
          ),
        )
        const truncatedNote =
          allRows > roots.length
            ? ` · top ${roots.length} of ${allRows} taxa`
            : ""
        if (format === "tsv" || format === "matrix") {
          const render =
            format === "matrix" ? renderHeatmapMatrixTsv : renderHeatmapTsv
          downloadHeatmapTsv(
            render({
              columns,
              rows: exportRows,
              rowCounts: exportCounts,
              rowTotals: exportTotals,
              unit,
            }),
            heatmapExportFilename(format),
          )
          return
        }
        const svg = renderHeatmapSvg({
          columns,
          activeColumnCount: activeTerms.length,
          rows: exportRows,
          rowCounts: exportCounts,
          rowTotals: exportTotals,
          unit,
          shade: "clade",
          title: `Genes heatmap · ${columns.length} gene${columns.length === 1 ? "" : "s"} across ${roots.length} taxa`,
          subtitle: `Grouped by ${viewRank ?? roots[0]?.rank ?? "auto"} rank · ${unit} · ${columns.length === 1 ? "bars: share of the clade with the name as a gene symbol" : "tiles: share of the clade with the name as a gene symbol"} · name match, not orthology${truncatedNote}`,
        })
        const filename = heatmapExportFilename(format)
        if (format === "svg") {
          downloadHeatmapSvg(svg, filename)
          return
        }
        await downloadHeatmapPng(svg, filename)
      } finally {
        setExporting(false)
      }
    },
    [
      adapter,
      roots,
      columns,
      filter.excludeTerms,
      viewRank,
      unit,
      order,
      activeTerms.length,
      allRows,
    ],
  )

  const empty = !loading && (!roots.length || !columns.length)

  const heatmapExport = useMemo(
    () =>
      empty || loading
        ? null
        : {
            formats: ["svg", "png", "tsv", "matrix"],
            labels: { matrix: "TSV matrix" },
            run: (format: string) => onExportHeatmap(format as HeatmapExportFormat),
            busy: exporting,
          },
    [empty, loading, exporting, onExportHeatmap],
  )
  useRegisterExport("heatmap", heatmapExport)

  return (
    <div
      className={cn(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden",
        className,
      )}
    >
      {loading ? (
        <GenesTableSkeleton />
      ) : empty ? (
        <GenesStateCard
          icon={<Dna />}
          title={
            !roots.length
              ? "No eukaryotic lineages in these hits."
              : "No gene names to show."
          }
          hint={
            !roots.length
              ? "Try broadening the taxonomic scope."
              : "Add genes in the query bar."
          }
        />
      ) : adapter ? (
        <GenesHeatmapTable
          columns={columns}
          activeColumnCount={activeTerms.length}
          rows={visible}
          rowCounts={rowCounts}
          rowTotals={rowTotals}
          expanded={expanded}
          unit={unit}
          onToggleExpand={onToggleExpand}
          remaining={remaining}
          onLoadMore={onLoadMore}
          onOpenCell={onOpenCell}
          onOpenClade={onOpenClade}
          pinned={pinned}
          className="min-h-0 flex-1 border-0"
        />
      ) : null}
    </div>
  )
}
