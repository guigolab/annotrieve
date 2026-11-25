"use client"

import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react"
import { Ruler } from "lucide-react"

import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { GeneAxis } from "@/components/genes/genes-gene-axis"
import { GenesGeneDots, type DotsClade } from "@/components/genes/genes-gene-dots"
import { GridCell } from "@/components/genes/genes-grid-cell"
import { TAXON_COL_W } from "@/components/genes/genes-heatmap-constants"
import { HeatmapFloatingTooltip, TaxonCell, useScrollShadows } from "@/components/genes/genes-heatmap-parts"
import { GENES_TREE_PAGE_SIZE } from "@/components/genes/genes-overview-constants"
import { GenesPointsPanel } from "@/components/genes/genes-points-panel"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import {
  cellKey,
  geneAxis,
  harmonizeAxes,
  withinCladeSpread,
  type AxisMode,
  type GridSort,
} from "@/lib/genes/lengths"
import { useColumnWidth } from "@/lib/hooks/use-column-width"
import { useDomTooltip } from "@/lib/hooks/use-dom-tooltip"
import { useGeneLengths } from "@/lib/hooks/use-gene-lengths"
import type { TaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

const ROW_H = 44
const NAME_H = 34
const AXIS_H = 22
const HEADER_H = NAME_H + AXIS_H

interface GenesGridViewProps {
  rows: TaxonomyRows
  genes: { id: string; name: string }[]
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  includeTaxids: number[]
  excludeTaxids: number[]
  axisMode: AxisMode
  sort: GridSort
  className?: string
}

/**
 * Taxonomy, distributions: one row per clade (the rows every mode shares), one column per gene,
 * and in each cell the gene's length distribution in that clade on the gene's own axis. With one
 * gene the grid becomes a dot plot with one dot per annotation.
 */
export function GenesGridView({
  rows,
  genes,
  expanded,
  loading,
  onToggleExpand,
  includeTaxids,
  excludeTaxids,
  axisMode,
  sort,
  className,
}: GenesGridViewProps) {
  const [detail, setDetail] = useState<{ gene: string; cladeId: string; clade: string } | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const { scrolledX, scrolledY, onScroll } = useScrollShadows(scrollRef)
  const { tipRef, onPointerMove, onPointerLeave } = useDomTooltip()

  const { roots, visible, remaining, loadMore } = rows

  const geneNames = useMemo(() => genes.map((g) => g.name), [genes])
  const nodeIds = useMemo(() => visible.map((r) => r.node.id), [visible])
  const lengths = useGeneLengths({
    enabled: !loading && genes.length > 0,
    geneNames,
    nodeIds,
    includeTaxids,
    excludeTaxids,
  })
  const matrix = lengths.matrix

  // One entry per gene: its cells down the rows and its own axis; sorted for the columns.
  const columns = useMemo(() => {
    const withCells = genes.map((g) => ({
      gene: g,
      cells: visible.map((r) => matrix?.cells.get(cellKey(g.id, r.node.id))),
    }))
    const axes = harmonizeAxes(withCells.map((c) => geneAxis(c.cells)), axisMode)
    const list = withCells.map(({ gene: g, cells }, i) => {
      return {
        gene: g,
        cells,
        axis: axes[i] ?? null,
        spread: withinCladeSpread(cells),
        total: cells.reduce((s, c) => s + (c?.n ?? 0), 0),
      }
    })
    if (sort === "name") list.sort((a, b) => a.gene.name.localeCompare(b.gene.name))
    else if (sort === "prevalence") list.sort((a, b) => b.total - a.total || a.gene.name.localeCompare(b.gene.name))
    else list.sort((a, b) => b.spread - a.spread || a.gene.name.localeCompare(b.gene.name))
    return list
  }, [genes, visible, matrix, sort, axisMode])

  const single = genes.length === 1
  const cellW = useColumnWidth(rootRef, genes.length, TAXON_COL_W)

  const detailOpen = detail && visible.some((r) => r.node.id === detail.cladeId) ? detail : null
  const selectCell = useCallback(
    (gene: string, cladeId: string, clade: string) =>
      setDetail((cur) => (cur?.gene === gene && cur.cladeId === cladeId ? null : { gene, cladeId, clade })),
    [],
  )

  const dotsClades: DotsClade[] = useMemo(
    () =>
      visible.map((r) => {
        const cell = genes[0] && matrix ? matrix.cells.get(cellKey(genes[0].id, r.node.id)) : undefined
        return {
          id: r.node.id,
          label: r.node.label,
          rank: r.node.rank,
          depth: r.depth,
          hasKids: r.node.children.length > 0,
          open: expanded.has(r.node.id),
          total: matrix?.clade.get(r.node.id) ?? 0,
          present: !!cell,
        }
      }),
    [visible, genes, matrix, expanded],
  )

  const empty = !loading && (!roots.length || !genes.length)

  return (
    <div ref={rootRef} className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}>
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
      ) : single && genes[0] ? (
        <GenesGeneDots
          gene={genes[0].name}
          clades={dotsClades}
          onToggleExpand={onToggleExpand}
          remaining={remaining}
          onLoadMore={loadMore}
        />
      ) : (
        <div
          role="grid"
          aria-label="Gene length by clade and gene"
          aria-busy={lengths.fetching}
          className={cn("flex min-h-0 flex-1 flex-col overflow-hidden transition-opacity", lengths.fetching && "opacity-70")}
          style={{ "--taxon-w": `${TAXON_COL_W}px` } as CSSProperties}
        >
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
            onScroll={onScroll}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
          >
            <div className="w-max min-w-full">
              <div role="row" className="sticky top-0 z-20 flex bg-background">
                <div className="sticky left-0 z-30 shrink-0 bg-background" style={{ width: TAXON_COL_W, height: HEADER_H }} />
                {columns.map((c) => (
                  <div
                    key={c.gene.id}
                    role="columnheader"
                    data-tip-primary={c.gene.name}
                    className={cn(
                      "flex shrink-0 flex-col items-center justify-end bg-background shadow-[0_1px_0_0_var(--border)]",
                      scrolledY && "shadow-[0_4px_8px_-4px_rgba(0,0,0,0.12)]",
                    )}
                    style={{ width: cellW, height: HEADER_H }}
                  >
                    <div className="flex min-h-0 flex-1 items-end justify-center pb-1" style={{ height: NAME_H }}>
                      <span className="max-w-full truncate px-1 font-mono text-xs font-semibold uppercase leading-none">
                        {c.gene.name}
                      </span>
                    </div>
                    <GeneAxis axis={c.axis} width={cellW} height={AXIS_H} />
                  </div>
                ))}
              </div>
              {visible.map((row, ri) => (
                <div key={row.node.id} role="row" className="group/row flex border-b border-border/40 hover:bg-muted/40">
                  <div className="sticky left-0 z-10 shrink-0 bg-background">
                    <TaxonCell
                      nodeId={row.node.id}
                      label={row.node.label}
                      rank={row.node.rank}
                      depth={row.depth}
                      n={0}
                      total={0}
                      unit="annotations"
                      hasKids={row.node.children.length > 0}
                      open={expanded.has(row.node.id)}
                      scrolledX={scrolledX}
                      taxonW={TAXON_COL_W}
                      rowH={ROW_H}
                      showRank
                      onToggleExpand={onToggleExpand}
                    />
                  </div>
                  {columns.map((c) => (
                    <GridCell
                      key={c.gene.id}
                      gene={c.gene.name}
                      clade={row.node.label}
                      cladeId={row.node.id}
                      cell={c.cells[ri]}
                      cladeTotal={matrix?.clade.get(row.node.id) ?? 0}
                      width={cellW}
                      height={ROW_H}
                      axis={c.axis}
                      bins={matrix?.bins ?? { scale: "log10", min_bp: 100, max_bp: 10_000_000, n: 40 }}
                      onSelect={selectCell}
                      selected={detailOpen?.gene === c.gene.name && detailOpen.cladeId === row.node.id}
                    />
                  ))}
                </div>
              ))}
              {remaining > 0 ? (
                <div className="sticky left-0 p-3">
                  <button
                    type="button"
                    className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
                    onClick={loadMore}
                  >
                    Show {Math.min(remaining, GENES_TREE_PAGE_SIZE)} more of {remaining.toLocaleString()}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          {detailOpen ? (
            <GenesPointsPanel
              key={`${detailOpen.gene}|${detailOpen.cladeId}`}
              gene={detailOpen.gene}
              cladeId={detailOpen.cladeId}
              cladeLabel={detailOpen.clade}
              onClose={() => setDetail(null)}
            />
          ) : null}
          <p className="shrink-0 px-1 pt-2 text-xs text-muted-foreground">
            Click a cell to see every annotation. Each cell is the gene&apos;s length distribution in that clade, on a log scale (shown under the gene&apos;s name). The bar under it is the share of the clade&apos;s annotations that have the gene.{" "}
            <span className="text-amber-600 dark:text-amber-400">Amber</span> = two size groups inside one clade.
            {sort === "spread" ? " Genes are sorted by unevenness inside clades, so differences between clades do not count against a gene." : ""}
          </p>
        </div>
      )}
      <HeatmapFloatingTooltip ref={tipRef} />
    </div>
  )
}
