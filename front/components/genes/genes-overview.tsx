"use client"

import { useCallback, useMemo, useState } from "react"
import { Dna } from "lucide-react"

import {
  GenesHeatmapTable,
  type HeatmapNameColumn,
  type HeatmapPinned,
} from "@/components/genes/genes-heatmap-table"
import { GenesCountControl, GenesGroupBy, type GroupByProps } from "@/components/genes/genes-matrix-controls"
import { PresenceHelp } from "@/components/genes/genes-matrix-help"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import {
  DownloadItem,
  FormatButtons,
  GenesDownloadButton,
  GenesDisplayButton,
} from "@/components/genes/genes-view-actions"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { CladeCounts } from "@/lib/genes/clade-counts"
import type { NodeNameCounts } from "@/lib/genes/heatmap"
import type { GenesFilter } from "@/lib/genes/filters"
import { renderHeatmapMatrixTsv, renderHeatmapSvg, renderHeatmapTsv } from "@/lib/genes/heatmap-export"
import { reconcileTotals } from "@/lib/genes/heatmap-layout"
import { downloadPng, downloadSvg, downloadTsv, exportFilename, type MatrixExportRow } from "@/lib/genes/svg-export"
import { tsvCommentHeader } from "@/lib/genes/tsv-header"
import { type CountUnit, unitNoun } from "@/lib/genes/view"
import { useCladeCounts } from "@/lib/hooks/use-clade-counts"
import type { TaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

interface GenesOverviewSectionProps {
  adapter: GenesHitsAdapter | null
  filter: GenesFilter
  rows: TaxonomyRows
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  unit: CountUnit
  onUnitChange: (unit: CountUnit) => void
  viewRank: string | null
  groupBy: GroupByProps
  /** The page draws Group by itself (the heatmap panel's header). */
  hideGroupBy?: boolean
  /** The columns in display order (the typed order); same terms as `adapter.activeTerms`. */
  orderedTerms: ResolvedTerm[]
  /** Pinned "All clades" row, in `orderedTerms` order. */
  pinned?: HeatmapPinned | null
  includeTaxids: number[]
  excludeTaxids: number[]
  taxonIndex: ReadonlyMap<string, { parentId: string | null }>
  onOpenCell?: (nodeId: string, gene: string) => void
  onOpenClade?: (nodeId: string) => void
  onOpenName?: (gene: string) => void
  /** Room to leave under the last row (the points card floats over the bottom). */
  bottomInset?: number
  /** Set (even to null) for the filter sidebar: no toolbar, clade names are buttons. */
  selectedId?: string | null
  selectedCell?: { taxid: string; gene: string } | null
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

type ImageFormat = "svg" | "png"
type TableFormat = "long" | "matrix"

/** The Presence tab: Group by and Count, then the clade × gene heatmap under "All clades". */
export function GenesOverviewSection({
  adapter,
  filter,
  rows,
  expanded,
  loading,
  onToggleExpand,
  unit,
  onUnitChange,
  viewRank,
  groupBy,
  hideGroupBy = false,
  orderedTerms,
  pinned = null,
  includeTaxids,
  excludeTaxids,
  taxonIndex,
  onOpenCell,
  onOpenClade,
  onOpenName,
  bottomInset = 0,
  selectedId,
  selectedCell,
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
  // `orderedTerms` carries the names as typed; `order` maps them back to the adapter's counts.
  const columns = useMemo(
    (): HeatmapNameColumn[] => orderedTerms.map((t) => ({ name: t.name, id: t.id, count: t.count })),
    [orderedTerms],
  )

  const { roots, visible, remaining, loadMore: onLoadMore } = rows
  const visibleIds = useMemo(() => visible.map((r) => r.node.id), [visible])

  const rowCounts = useMemo(() => {
    if (!adapter || !visibleIds.length) return []
    return adapter
      .overviewRowCounts(filter.excludeTerms, visibleIds, viewRank, unit)
      .map((c) => permute(c, order))
  }, [adapter, filter.excludeTerms, visibleIds, viewRank, unit, order])

  // Sizes from the Annotrieve catalogue and the gene index; tiles are a share of the named ones.
  const cladeCounts = useCladeCounts(adapter, visibleIds, excludeTaxids, taxonIndex, unit)
  // "All clades" counts the whole scope; the top rows can miss lineages that have no row at their rank.
  // The roots are counted with the rows on screen; only those on a later page need a call of their own.
  const offPageRootIds = useMemo(() => {
    const onPage = new Set(visibleIds)
    return roots.map((r) => r.id).filter((id) => !onPage.has(id))
  }, [roots, visibleIds])
  const offPageCounts = useCladeCounts(adapter, offPageRootIds, excludeTaxids, taxonIndex, unit)
  const pinnedWithOutside = useMemo(() => {
    if (!pinned || !cladeCounts?.length || (offPageRootIds.length > 0 && !offPageCounts?.length)) return pinned
    const countOf = new Map(visibleIds.map((id, i) => [id, cladeCounts[i]] as const))
    offPageRootIds.forEach((id, i) => countOf.set(id, offPageCounts![i]))
    const inRows = roots.reduce((sum, r) => {
      const c = countOf.get(r.id)
      return sum + (c ? (c.named ?? c.catalogue) : 0)
    }, 0)
    return { ...pinned, outsideRows: Math.max(0, pinned.base - inRows) }
  }, [pinned, roots, visibleIds, cladeCounts, offPageRootIds, offPageCounts])
  const rowTotals = useMemo(
    () =>
      reconcileTotals(
        rowCounts,
        visibleIds.map((_, i) => {
          const c = cladeCounts?.[i]
          return c ? (c.named ?? c.catalogue) : 0
        }),
      ),
    [rowCounts, visibleIds, cladeCounts],
  )

  const empty = !loading && (!roots.length || !columns.length)
  const rankLabel = viewRank ?? roots[0]?.rank ?? "auto"
  const u = unitNoun(unit)

  // What the files hold: "All clades" and the rows on screen, as shown.
  const exportData = useMemo(() => {
    const exportRows: MatrixExportRow[] = visible.map((r, i) => ({
      id: r.node.id,
      label: r.node.label,
      rank: r.node.rank,
      depth: r.depth,
      counts: cladeCounts?.[i] ?? { catalogue: rowTotals[i] ?? 0, indexed: null, named: null },
    }))
    const exportCounts = [...rowCounts]
    const bases = [...rowTotals]
    if (pinned) {
      exportRows.unshift({ id: "all", label: "All clades", rank: null, depth: 0, summary: true, counts: pinned.counts })
      exportCounts.unshift({
        n: pinned.base,
        byName: pinned.totals.map((t) => t.found),
        aliasByName: pinned.totals.map((t) => t.aliasOnly),
      })
      bases.unshift(pinned.base)
    }
    return { columns, rows: exportRows, rowCounts: exportCounts, bases, unit }
  }, [visible, cladeCounts, rowTotals, rowCounts, pinned, columns, unit])

  const header = useCallback(
    (what: string) =>
      tsvCommentHeader({
        what,
        names: columns.map((c) => c.id),
        includeTaxids,
        excludeTaxids,
        dataVersion: adapter?.hits.data_version,
        extra: [`grouped by ${rankLabel}; counted in ${u}; rows as shown (All clades, then the clades on screen)`],
      }),
    [columns, includeTaxids, excludeTaxids, adapter, rankLabel, u],
  )

  const onImage = useCallback(
    async (format: ImageFormat) => {
      setExporting(true)
      try {
        const svg = renderHeatmapSvg({
          ...exportData,
          title: `Presence · ${columns.length} gene${columns.length === 1 ? "" : "s"} × ${exportData.rows.filter((r) => !r.summary).length} clades`,
          subtitle: `Grouped by ${rankLabel} · counted in ${u} · name match, not orthology`,
        })
        if (format === "svg") downloadSvg(svg, exportFilename("presence", "svg"))
        else await downloadPng(svg, exportFilename("presence", "png"))
      } finally {
        setExporting(false)
      }
    },
    [exportData, columns.length, rankLabel, u],
  )

  const onTable = useCallback(
    (format: TableFormat) => {
      if (format === "long") {
        downloadTsv(renderHeatmapTsv(exportData), exportFilename("presence", "tsv"), header("presence, one row per clade and gene"))
      } else {
        downloadTsv(renderHeatmapMatrixTsv(exportData), exportFilename("presence-matrix", "tsv"), header("presence, clades × genes"))
      }
    },
    [exportData, header],
  )

  const nRows = exportData.rows.length
  const download = (
    <GenesDownloadButton
      label="Export heatmap"
      disabled={empty || loading || !adapter}
      context={`${columns.length} gene${columns.length === 1 ? "" : "s"} × ${nRows.toLocaleString()} clade rows (All clades and the rows on screen), grouped by ${rankLabel}, counted in ${u}.`}
    >
      <DownloadItem
        title="Heatmap image"
        what="The matrix as shown, with each tile's share printed and the clade sizes under the names."
      >
        <FormatButtons
          formats={[
            { id: "svg", label: "SVG" },
            { id: "png", label: "PNG" },
          ]}
          disabled={exporting}
          onPick={(f: ImageFormat) => void onImage(f)}
        />
      </DownloadItem>
      <DownloadItem
        title="Table, one row per clade and gene"
        what={`${(nRows * columns.length).toLocaleString()} rows: clade, rank, gene, found, alias only, with gene names, in Annotrieve, share.`}
      >
        <FormatButtons formats={[{ id: "long", label: "TSV" }]} onPick={(f: TableFormat) => onTable(f)} />
      </DownloadItem>
      <DownloadItem
        title="Table as a matrix"
        what={`${nRows.toLocaleString()} rows, one per clade: with gene names, in Annotrieve, then one column per gene (found).`}
      >
        <FormatButtons formats={[{ id: "matrix", label: "TSV" }]} onPick={(f: TableFormat) => onTable(f)} />
      </DownloadItem>
    </GenesDownloadButton>
  )

  const scope: CladeCounts | null = pinned?.counts ?? null

  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}>
      {selectedId !== undefined ? (hideGroupBy ? null : <div className="px-3 pb-1"><GenesGroupBy {...groupBy} /></div>) : <GenesViewToolbar
        trailing={
          <>
            <GenesDisplayButton
              help={
                <PresenceHelp
                  unit={unit}
                  singleGene={columns.length === 1}
                  scope={scope}
                  coverage={scope?.named != null}
                />
              }
            >
              <GenesCountControl unit={unit} onChange={onUnitChange} />
            </GenesDisplayButton>
            {download}
          </>
        }
      >
        <GenesGroupBy {...groupBy} />
      </GenesViewToolbar>}

      {loading ? (
        <GenesTableSkeleton />
      ) : empty ? (
        <GenesStateCard
          icon={<Dna />}
          title={!roots.length ? "No eukaryotic lineages in these hits." : "No gene names to show."}
          hint={!roots.length ? "Try broadening the taxonomic scope." : "Add genes in the query bar."}
        />
      ) : adapter ? (
        <GenesHeatmapTable
          columns={columns}
          activeColumnCount={activeTerms.length}
          rows={visible}
          rowCounts={rowCounts}
          rowTotals={rowTotals}
          cladeCounts={cladeCounts}
          expanded={expanded}
          unit={unit}
          onToggleExpand={onToggleExpand}
          remaining={remaining}
          onLoadMore={onLoadMore}
          onOpenCell={onOpenCell}
          onOpenClade={onOpenClade}
          onOpenName={onOpenName}
          pinned={pinnedWithOutside}
          bottomInset={bottomInset}
          selectedId={selectedId}
          selectedCell={selectedCell}
          className="min-h-0 flex-1 border-0"
        />
      ) : null}
    </div>
  )
}
