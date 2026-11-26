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
import { tsvCommentHeader } from "@/lib/genes/tsv-header"
import { searchableIn, useCladeCoverage } from "@/lib/hooks/use-clade-coverage"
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
  /** Pinned "All clades" row, in `orderedTerms` order. */
  pinned?: HeatmapPinned | null
  onOpenCell?: (nodeId: string, gene: string) => void
  onOpenClade?: (nodeId: string) => void
  onOpenName?: (gene: string) => void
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
  onOpenName,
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

  /** Every annotation (or species) of each clade, named or not. */
  const cladeSizes = useMemo(() => {
    if (!adapter || !visible.length) return []
    return reconcileTotals(
      rowCounts,
      adapter.cladeTotals(
        visible.map((r) => r.node.id),
        unit,
      ),
    )
  }, [adapter, rowCounts, visible, unit])

  // With `/coverage`, a tile is a share of the clade's annotations that carry gene names;
  // older indexes fall back to the whole clade.
  const coverage = useCladeCoverage(visible.map((r) => r.node.id), Boolean(adapter))
  const searchable = useMemo(
    () => (coverage ? visible.map((r) => searchableIn(coverage.get(r.node.id), unit)) : null),
    [coverage, visible, unit],
  )
  const rowTotals = useMemo(
    () =>
      searchable
        ? reconcileTotals(rowCounts, searchable.map((v, i) => v ?? cladeSizes[i] ?? 0))
        : cladeSizes,
    [searchable, rowCounts, cladeSizes],
  )
  const unsearchable = useMemo(
    () => (searchable ? searchable.map((v) => v === 0) : null),
    [searchable],
  )

  const onExportHeatmap = useCallback(
    async (format: HeatmapExportFormat) => {
      if (!adapter || !roots.length || !columns.length) return
      setExporting(true)
      try {
        const cladeRows = roots.map((node) => ({
          id: node.id,
          label: node.label,
          rank: node.rank,
        }))
        const cladeCounts = adapter
          .overviewRowCounts(
            filter.excludeTerms,
            roots.map((r) => r.id),
            viewRank,
            unit,
          )
          .map((c) => permute(c, order))
        const cladeTotals = reconcileTotals(
          cladeCounts,
          adapter.cladeTotals(
            roots.map((r) => r.id),
            unit,
          ),
        )
        // The pinned "All clades" row goes first, as on screen.
        const exportRows = pinned
          ? [{ id: "all", label: "All clades", rank: null }, ...cladeRows]
          : cladeRows
        const exportCounts = pinned
          ? [{ n: pinned.base, byName: pinned.totals.map((t) => t.found) }, ...cladeCounts]
          : cladeCounts
        const exportTotals = pinned ? [pinned.base, ...cladeTotals] : cladeTotals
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
            tsvCommentHeader({
              what: `clades × genes, ${unit} (${format === "matrix" ? "matrix" : "long"})`,
              names: columns.map((c) => c.id),
              dataVersion: adapter.hits.data_version,
              extra: [`grouped by ${viewRank ?? roots[0]?.rank ?? "auto"}`],
            }),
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
      pinned,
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
          cladeSizes={cladeSizes}
          unsearchable={unsearchable}
          expanded={expanded}
          unit={unit}
          onToggleExpand={onToggleExpand}
          remaining={remaining}
          onLoadMore={onLoadMore}
          onOpenCell={onOpenCell}
          onOpenClade={onOpenClade}
          onOpenName={onOpenName}
          pinned={pinned}
          className="min-h-0 flex-1 border-0"
        />
      ) : null}
    </div>
  )
}
