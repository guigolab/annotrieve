"use client"

import { useMemo, useRef, type CSSProperties } from "react"
import { Ruler } from "lucide-react"

import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { AXIS_MODE_HINT } from "@/components/genes/genes-axis-mode"
import { GeneAxis } from "@/components/genes/genes-gene-axis"
import { LengthBoxCell } from "@/components/genes/genes-length-cell"
import {
  HeatmapFloatingTooltip,
  TaxonCell,
  useScrollShadows,
} from "@/components/genes/genes-heatmap-parts"
import { TAXON_COL_W } from "@/components/genes/genes-heatmap-constants"
import { GENES_TREE_PAGE_SIZE } from "@/components/genes/genes-overview-constants"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import { cellKey, geneAxis, harmonizeAxes, type AxisMode } from "@/lib/genes/lengths"
import { useColumnWidth } from "@/lib/hooks/use-column-width"
import { useDomTooltip } from "@/lib/hooks/use-dom-tooltip"
import { useGeneLengths } from "@/lib/hooks/use-gene-lengths"
import type { TaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

const PAGE = GENES_TREE_PAGE_SIZE
const ROW_H = 44
const NAME_H = 34
const AXIS_H = 22
const HEADER_H = NAME_H + AXIS_H

interface GenesLengthsViewProps {
  rows: TaxonomyRows
  genes: { id: string; name: string }[]
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  includeTaxids: number[]
  excludeTaxids: number[]
  axisMode: AxisMode
  className?: string
}

/**
 * Taxonomy, box plots: one row per clade (the rows every mode shares), one column per gene, and
 * in each cell the gene's length in that clade as a box plot on the gene's own log axis.
 */
export function GenesLengthsView({
  rows,
  genes: shown,
  expanded,
  loading,
  onToggleExpand,
  includeTaxids,
  excludeTaxids,
  axisMode,
  className,
}: GenesLengthsViewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const { tipRef, onPointerMove, onPointerLeave } = useDomTooltip()
  const { scrolledX, scrolledY, onScroll } = useScrollShadows(scrollRef)

  const { roots, visible, remaining, loadMore } = rows
  const geneNames = useMemo(() => shown.map((g) => g.name), [shown])
  const nodeIds = useMemo(() => visible.map((r) => r.node.id), [visible])
  const lengths = useGeneLengths({
    enabled: !loading && shown.length > 0,
    geneNames,
    nodeIds,
    includeTaxids,
    excludeTaxids,
  })
  const matrix = lengths.matrix

  const cellW = useColumnWidth(rootRef, shown.length, TAXON_COL_W)

  const axes = useMemo(() => {
    if (!matrix) return []
    const own = shown.map((g) =>
      geneAxis(visible.map((r) => matrix.cells.get(cellKey(g.id, r.node.id)))),
    )
    return harmonizeAxes(own, axisMode)
  }, [matrix, shown, visible, axisMode])

  const empty = !loading && (!roots.length || !shown.length)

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
      ) : (
        <div
          role="grid"
          aria-label="Gene length by clade"
          aria-busy={lengths.fetching}
          className={cn("flex h-full min-h-0 flex-col overflow-hidden transition-opacity", lengths.fetching && "opacity-70")}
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
              {visible.map((row) => {
                const total = matrix?.clade.get(row.node.id) ?? 0
                return (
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
                    {shown.map((g, gi) => (
                      <LengthBoxCell
                        key={g.id}
                        gene={g.name}
                        clade={row.node.label}
                        cell={matrix?.cells.get(cellKey(g.id, row.node.id))}
                        cladeTotal={total}
                        width={cellW}
                        height={ROW_H}
                        axis={axes[gi] ?? null}
                      />
                    ))}
                  </div>
                )
              })}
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
            </div>
          </div>
          <p className="shrink-0 px-1 pt-2 text-xs text-muted-foreground" title={AXIS_MODE_HINT[axisMode]}>
            Box = middle half of the annotations, line = median, whiskers = 5th to 95th percentile, on a log scale (shown under each gene name).{" "}
            <span className="text-amber-600 dark:text-amber-400">Amber</span> = two size groups.
          </p>
        </div>
      )}
      <HeatmapFloatingTooltip ref={tipRef} />
    </div>
  )
}
