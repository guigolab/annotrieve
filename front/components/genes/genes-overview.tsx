"use client"

import { useRegisterExport } from "@/lib/genes/export-registry"
import { useCallback, useMemo, useState } from "react"
import { Dna } from "lucide-react"

import {
  GenesHeatmapTable,
  type HeatmapNameColumn,
} from "@/components/genes/genes-heatmap-table"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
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
import { reconcileTotals, type HeatmapShade } from "@/lib/genes/heatmap-layout"
import type { TaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

const SHADE_LABEL: Record<HeatmapShade, string> = {
  clade: "shaded by share of clade total",
  matched: "shaded by share of matched",
}

interface GenesOverviewSectionProps {
  adapter: GenesHitsAdapter | null
  filter: GenesFilter
  rows: TaxonomyRows
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  unit: CountUnit
  /** What tile colour is a share of. */
  shade: HeatmapShade
  viewRank: string | null
  className?: string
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
  shade,
  viewRank,
  className,
}: GenesOverviewSectionProps) {
  const [exporting, setExporting] = useState(false)

  const activeTerms = useMemo(
    () => (adapter ? adapter.activeTerms(filter.excludeTerms) : []),
    [adapter, filter.excludeTerms],
  )

  const columns = useMemo((): HeatmapNameColumn[] => {
    return activeTerms.map((t) => ({
      name: t.name,
      id: t.id,
      count: t.count,
    }))
  }, [activeTerms])

  const { roots, visible, remaining, total: allRows, loadMore: onLoadMore } = rows

  const rowCounts = useMemo(() => {
    if (!adapter || !visible.length) return []
    return adapter.overviewRowCounts(
      filter.excludeTerms,
      visible.map((r) => r.node.id),
      viewRank,
      unit,
    )
  }, [adapter, filter.excludeTerms, visible, viewRank, unit])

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
        const exportCounts = adapter.overviewRowCounts(
          filter.excludeTerms,
          roots.map((r) => r.id),
          viewRank,
          unit,
        )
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
          shade,
          title: `Genes heatmap · ${columns.length} gene${columns.length === 1 ? "" : "s"} across ${roots.length} taxa`,
          subtitle: `Grouped by ${viewRank ?? roots[0]?.rank ?? "auto"} rank · ${unit} · ${columns.length === 1 ? "bars show matches against the clade total" : SHADE_LABEL[shade]}${truncatedNote}`,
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
      shade,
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
          shade={shade}
          onToggleExpand={onToggleExpand}
          remaining={remaining}
          onLoadMore={onLoadMore}
          className="min-h-0 flex-1 border-0"
        />
      ) : null}
    </div>
  )
}
