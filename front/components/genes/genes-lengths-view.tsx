"use client"

import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react"
import { Ruler } from "lucide-react"

import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { GeneAxis } from "@/components/genes/genes-gene-axis"
import { HeatmapFloatingTooltip, TaxonCell, useScrollShadows } from "@/components/genes/genes-heatmap-parts"
import { cladeSize } from "@/components/genes/genes-heatmap-table"
import { LengthViolinCell } from "@/components/genes/genes-length-cell"
import { GenesGroupBy, GenesScaleControl, GenesScaleHint, type GroupByProps } from "@/components/genes/genes-matrix-controls"
import { LengthHelp } from "@/components/genes/genes-matrix-help"
import { GENES_TREE_PAGE_SIZE } from "@/components/genes/genes-overview-constants"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import {
  DownloadItem,
  FormatButtons,
  GenesDownloadButton,
  GenesHelpButton,
} from "@/components/genes/genes-view-actions"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import type { CladeCounts } from "@/lib/genes/clade-counts"
import {
  columnCell,
  geneAxis,
  harmonizeAxes,
  type AxisMode,
  type LengthColumn,
  type LengthsMatrix,
} from "@/lib/genes/lengths"
import { renderLengthsSvg, renderLengthsTsv } from "@/lib/genes/lengths-export"
import { downloadPng, downloadSvg, downloadTsv, exportFilename, type MatrixExportRow } from "@/lib/genes/svg-export"
import { tsvCommentHeader } from "@/lib/genes/tsv-header"
import { useCladeCounts } from "@/lib/hooks/use-clade-counts"
import { useColumnWidth } from "@/lib/hooks/use-column-width"
import { useDomTooltip } from "@/lib/hooks/use-dom-tooltip"
import { SCOPE_COLUMN_ID, useGeneLengths } from "@/lib/hooks/use-gene-lengths"
import { usePhone } from "@/lib/hooks/use-media-query"
import type { TaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

const PAGE = GENES_TREE_PAGE_SIZE
const TAXON_W_WIDE = 260
const TAXON_W_NARROW = 140
const ROW_H = 44
const NAME_H = 30
const AXIS_H = 22
const HEADER_H = NAME_H + AXIS_H

interface GenesLengthsViewProps {
  adapter: GenesHitsAdapter | null
  rows: TaxonomyRows
  /** Columns in display order: one per gene. */
  genes: LengthColumn[]
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  includeTaxids: number[]
  excludeTaxids: number[]
  viewRank: string | null
  groupBy: GroupByProps
  axisMode: AxisMode
  onAxisModeChange: (mode: AxisMode) => void
  /** Whole-scope lengths for the "All clades" row (`useScopeLengths`). */
  scope: LengthsMatrix | null
  /** The scope's sizes in annotations (catalogue and gene index), under "All clades". */
  scopeCounts: CladeCounts | null
  onOpenCell?: (nodeId: string, gene: string, opts?: { sortByLength?: boolean }) => void
  onOpenClade?: (nodeId: string) => void
  onOpenName?: (gene: string, opts?: { sortByLength?: boolean }) => void
  onOpenAll?: () => void
  /** Room to leave under the last row (the points card floats over the bottom). */
  bottomInset?: number
  className?: string
}

type ImageFormat = "svg" | "png"

/**
 * The Length tab: one row per clade (the rows Presence shows), one column per gene, and in each
 * cell a violin of the gene's length in that clade, on the gene's log axis. "All clades" on top.
 */
export function GenesLengthsView({
  adapter,
  rows,
  genes: shown,
  expanded,
  loading,
  onToggleExpand,
  includeTaxids,
  excludeTaxids,
  viewRank,
  groupBy,
  axisMode,
  onAxisModeChange,
  scope,
  scopeCounts,
  onOpenCell,
  onOpenClade,
  onOpenName,
  onOpenAll,
  bottomInset = 0,
  className,
}: GenesLengthsViewProps) {
  const narrow = usePhone()
  const TAXON_W = narrow ? TAXON_W_NARROW : TAXON_W_WIDE
  const rootRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const { tipRef, onPointerMove, onPointerLeave } = useDomTooltip()
  const { scrolledX, scrolledY, onScroll } = useScrollShadows(scrollRef)
  const [exporting, setExporting] = useState(false)

  const { roots, visible, remaining, loadMore } = rows
  const geneNames = useMemo(() => shown.map((g) => g.id), [shown])
  const nodeIds = useMemo(() => visible.map((r) => r.node.id), [visible])
  const lengths = useGeneLengths({
    enabled: !loading && shown.length > 0,
    geneNames,
    nodeIds,
    includeTaxids,
    excludeTaxids,
  })
  const matrix = lengths.matrix
  // Lengths are per annotation, so the clade sizes are in annotations whatever Presence counts.
  const cladeCounts = useCladeCounts(adapter, nodeIds, "annotations")

  const cellW = useColumnWidth(rootRef, shown.length, TAXON_W)

  const axes = useMemo(() => {
    if (!matrix) return []
    const own = shown.map((g) =>
      geneAxis([...visible.map((r) => columnCell(matrix, g, r.node.id)), columnCell(scope, g, SCOPE_COLUMN_ID)]),
    )
    return harmonizeAxes(own, axisMode)
  }, [matrix, scope, shown, visible, axisMode])

  const empty = !loading && (!roots.length || !shown.length)
  const rankLabel = viewRank ?? roots[0]?.rank ?? "auto"

  // What the files hold: "All clades" and the rows on screen, as shown.
  const exportData = useMemo(() => {
    const exportRows: MatrixExportRow[] = visible.map((r, i) => ({
      id: r.node.id,
      label: r.node.label,
      rank: r.node.rank,
      depth: r.depth,
      counts: cladeCounts?.[i] ?? { catalogue: 0, indexed: null, named: null },
    }))
    const cells = visible.map((r) => shown.map((g) => columnCell(matrix, g, r.node.id)))
    if (scopeCounts) {
      exportRows.unshift({ id: "all", label: "All clades", rank: null, depth: 0, summary: true, counts: scopeCounts })
      cells.unshift(shown.map((g) => columnCell(scope, g, SCOPE_COLUMN_ID)))
    }
    return { columns: shown, rows: exportRows, cells }
  }, [visible, cladeCounts, shown, matrix, scope, scopeCounts])

  const onImage = useCallback(
    async (format: ImageFormat) => {
      setExporting(true)
      try {
        const svg = renderLengthsSvg({
          ...exportData,
          axes,
          title: `Length · ${shown.length} gene${shown.length === 1 ? "" : "s"} × ${exportData.rows.length} clades`,
          subtitle: `Grouped by ${rankLabel} · gene length in the annotations that have the name as a gene symbol`,
        })
        if (format === "svg") downloadSvg(svg, exportFilename("length", "svg"))
        else await downloadPng(svg, exportFilename("length", "png"))
      } finally {
        setExporting(false)
      }
    },
    [exportData, axes, shown.length, rankLabel],
  )

  const onTable = useCallback(() => {
    downloadTsv(
      renderLengthsTsv(exportData),
      exportFilename("length", "tsv"),
      tsvCommentHeader({
        what: "gene length, one row per clade and gene (bp)",
        names: shown.map((g) => g.id),
        includeTaxids,
        excludeTaxids,
        dataVersion: adapter?.hits.data_version,
        extra: [`grouped by ${rankLabel}; rows as shown (All clades, then the clades on screen)`],
      }),
    )
  }, [exportData, shown, includeTaxids, excludeTaxids, adapter, rankLabel])

  const nRows = exportData.rows.length
  const download = (
    <GenesDownloadButton
      label="Download lengths"
      disabled={empty || loading || !matrix}
      context={`${shown.length} gene${shown.length === 1 ? "" : "s"} × ${nRows.toLocaleString()} clade rows (All clades and the rows on screen), grouped by ${rankLabel}.`}
    >
      <DownloadItem
        title="Violin grid image"
        what="The grid as shown, each column on its gene's axis as the Scale sets it."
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
        title="Length summary table"
        what={`${(nRows * shown.length).toLocaleString()} rows, one per clade and gene: annotations, 5th, 25th, median, 75th, 95th percentile, min, max, mean (bp), share with several copies, two size groups.`}
      >
        <FormatButtons formats={[{ id: "tsv", label: "TSV" }]} onPick={() => onTable()} />
      </DownloadItem>
    </GenesDownloadButton>
  )

  return (
    <div ref={rootRef} className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}>
      <GenesViewToolbar
        trailing={
          <>
            <GenesHelpButton>
              <LengthHelp unit="annotations" scope={scopeCounts} />
            </GenesHelpButton>
            {download}
          </>
        }
      >
        <GenesGroupBy {...groupBy} />
        <GenesScaleControl mode={axisMode} onChange={onAxisModeChange} />
      </GenesViewToolbar>
      <GenesScaleHint mode={axisMode} />

      {lengths.errorMessage ? (
        <GenesErrorAlert message={lengths.errorMessage} onRetry={() => void lengths.refetch()} />
      ) : null}

      {loading || (!matrix && lengths.loading) ? (
        <GenesTableSkeleton />
      ) : empty ? (
        <GenesStateCard
          icon={<Ruler />}
          title={!roots.length ? "No eukaryotic lineages in these hits." : "No gene names to show."}
          hint={!roots.length ? "Try broadening the taxonomic scope." : "Add genes in the query bar."}
        />
      ) : (
        <div
          role="grid"
          aria-label="Gene length by clade"
          aria-busy={lengths.fetching}
          className={cn("flex h-full min-h-0 flex-col overflow-hidden transition-opacity", lengths.fetching && "opacity-70")}
          style={{ "--taxon-w": `${TAXON_W}px` } as CSSProperties}
        >
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
            onScroll={onScroll}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
          >
            <div className="w-max min-w-full">
              <div className="sticky top-0 z-20 bg-background">
                <div role="row" className="flex">
                  <div
                    className="sticky left-0 z-30 flex shrink-0 items-end bg-background px-3 pb-2 text-xs font-medium text-muted-foreground"
                    style={{ width: TAXON_W, height: HEADER_H }}
                  >
                    Clade
                  </div>
                  {shown.map((g, gi) => (
                    <div
                      key={g.id}
                      role="columnheader"
                      data-tip-primary={g.name}
                      className={cn(
                        "flex shrink-0 flex-col items-center justify-end bg-background shadow-[0_1px_0_0_var(--border)]",
                        scrolledY && "shadow-[0_4px_8px_-4px_rgba(0,0,0,0.12)]",
                      )}
                      style={{ width: cellW, height: HEADER_H }}
                    >
                      <div className="flex min-h-0 flex-1 items-end justify-center pb-1" style={{ height: NAME_H }}>
                        <span className="max-w-full truncate px-1 font-mono text-xs font-semibold uppercase leading-none">
                          {g.name}
                        </span>
                      </div>
                      <GeneAxis axis={axes[gi] ?? null} width={cellW} height={AXIS_H} />
                    </div>
                  ))}
                </div>

                {/* "All clades": the same violins over the whole scope, drawn like a clade row. */}
                <div role="row" className="flex border-b border-border bg-background">
                  <div className="sticky left-0 z-30 shrink-0 bg-background">
                    <TaxonCell
                      nodeId="all"
                      label="All clades"
                      rank={null}
                      depth={0}
                      hasKids={false}
                      open={false}
                      scrolledX={scrolledX}
                      taxonW={TAXON_W}
                      rowH={ROW_H}
                      twoLines
                      size={scopeCounts ? cladeSize("All clades", scopeCounts, "annotations", onOpenAll) : null}
                      summary
                    />
                  </div>
                  <div className="flex bg-muted/60">
                    {shown.map((g, gi) => {
                      const cell = columnCell(scope, g, SCOPE_COLUMN_ID)
                      return (
                        <LengthViolinCell
                          key={g.id}
                          gene={g.name}
                          clade="All clades"
                          cell={cell}
                          width={cellW}
                          height={ROW_H}
                          axis={axes[gi] ?? null}
                          onOpen={cell && onOpenName ? () => onOpenName(g.name, { sortByLength: true }) : undefined}
                        />
                      )
                    })}
                  </div>
                </div>
              </div>

              {visible.map((row, ri) => (
                <div key={row.node.id} role="row" className="group/row flex border-b border-border/40 hover:bg-muted/40">
                  <div className="sticky left-0 z-10 shrink-0 bg-background">
                    <TaxonCell
                      nodeId={row.node.id}
                      label={row.node.label}
                      rank={row.node.rank}
                      depth={row.depth}
                      hasKids={row.node.children.length > 0}
                      open={expanded.has(row.node.id)}
                      scrolledX={scrolledX}
                      taxonW={TAXON_W}
                      rowH={ROW_H}
                      twoLines
                      size={
                        cladeCounts?.[ri]
                          ? cladeSize(row.node.label, cladeCounts[ri]!, "annotations", onOpenClade ? () => onOpenClade(row.node.id) : undefined)
                          : null
                      }
                      onToggleExpand={onToggleExpand}
                    />
                  </div>
                  {shown.map((g, gi) => {
                    const cell = columnCell(matrix, g, row.node.id)
                    return (
                      <LengthViolinCell
                        key={g.id}
                        gene={g.name}
                        clade={row.node.label}
                        cell={cell}
                        width={cellW}
                        height={ROW_H}
                        axis={axes[gi] ?? null}
                        onOpen={cell && onOpenCell ? () => onOpenCell(row.node.id, g.name, { sortByLength: true }) : undefined}
                      />
                    )
                  })}
                </div>
              ))}
              {remaining > 0 ? (
                <div className="sticky left-0 p-3">
                  <button
                    type="button"
                    className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
                    onClick={loadMore}
                  >
                    Show {Math.min(remaining, PAGE)} more of {remaining.toLocaleString()}
                  </button>
                </div>
              ) : null}
              {bottomInset > 0 ? <div aria-hidden style={{ height: bottomInset }} /> : null}
            </div>
          </div>
        </div>
      )}
      <HeatmapFloatingTooltip ref={tipRef} />
    </div>
  )
}
