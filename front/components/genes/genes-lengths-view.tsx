"use client"

import { useMemo, useRef, type CSSProperties } from "react"
import { ArrowUpRight, Ruler } from "lucide-react"

import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { AXIS_MODE_HINT } from "@/components/genes/genes-axis-mode"
import { GeneAxis } from "@/components/genes/genes-gene-axis"
import { LengthViolinCell } from "@/components/genes/genes-length-cell"
import {
  HeatmapFloatingTooltip,
  TaxonCell,
  useScrollShadows,
} from "@/components/genes/genes-heatmap-parts"
import { GENES_TREE_PAGE_SIZE } from "@/components/genes/genes-overview-constants"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import type { GeneTotal } from "@/lib/genes/gene-set-totals"
import {
  columnCell,
  geneAxis,
  harmonizeAxes,
  memberNames,
  type AxisMode,
  type LengthColumn,
  type LengthsMatrix,
} from "@/lib/genes/lengths"
import type { CountUnit } from "@/lib/genes/view"
import { useColumnWidth } from "@/lib/hooks/use-column-width"
import { useDomTooltip } from "@/lib/hooks/use-dom-tooltip"
import { useMediaQuery } from "@/lib/hooks/use-media-query"
import { SCOPE_COLUMN_ID, useGeneLengths } from "@/lib/hooks/use-gene-lengths"
import type { TaxonomyRows } from "@/lib/hooks/use-taxonomy-rows"
import { cn } from "@/lib/utils"

const PAGE = GENES_TREE_PAGE_SIZE
const TAXON_W_WIDE = 260
const TAXON_W_NARROW = 140
const IN_CLADE_W = 72
const ROW_H = 44
const PINNED_H = 36
const NAME_H = 30
const AXIS_H = 22
const HEADER_H = NAME_H + AXIS_H

interface GenesLengthsViewProps {
  rows: TaxonomyRows
  /** Columns in display order: one per term; a prefix term pools the names it covers. */
  genes: LengthColumn[]
  expanded: Set<string>
  loading?: boolean
  onToggleExpand: (id: string) => void
  includeTaxids: number[]
  excludeTaxids: number[]
  axisMode: AxisMode
  unit: CountUnit
  /** Whole-scope lengths for the pinned row (`useScopeLengths`). */
  scope: LengthsMatrix | null
  /** Whole-scope found / alias-only per column id. */
  totals: Map<string, GeneTotal>
  onOpenCell?: (nodeId: string, gene: string, opts?: { sortByLength?: boolean }) => void
  onOpenClade?: (nodeId: string) => void
  className?: string
}

/**
 * Overview, Length lens: one row per clade (the rows the Presence lens shows), one column per
 * gene, and in each cell a violin of the gene's length in that clade, on the gene's log axis.
 * Two pinned rows give the same over the whole scope.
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
  unit,
  scope,
  totals,
  onOpenCell,
  onOpenClade,
  className,
}: GenesLengthsViewProps) {
  const narrow = useMediaQuery("(max-width: 640px)")
  const TAXON_W = narrow ? TAXON_W_NARROW : TAXON_W_WIDE
  const rootRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const { tipRef, onPointerMove, onPointerLeave } = useDomTooltip()
  const { scrolledX, scrolledY, onScroll } = useScrollShadows(scrollRef)

  const { roots, visible, remaining, loadMore } = rows
  const geneNames = useMemo(() => memberNames(shown), [shown])
  const nodeIds = useMemo(() => visible.map((r) => r.node.id), [visible])
  const lengths = useGeneLengths({
    enabled: !loading && shown.length > 0,
    geneNames,
    nodeIds,
    includeTaxids,
    excludeTaxids,
  })
  const matrix = lengths.matrix

  const cellW = useColumnWidth(rootRef, shown.length, TAXON_W + IN_CLADE_W)

  const axes = useMemo(() => {
    if (!matrix) return []
    const own = shown.map((g) =>
      geneAxis([
        ...visible.map((r) => columnCell(matrix, g, r.node.id)),
        columnCell(scope, g, SCOPE_COLUMN_ID),
      ]),
    )
    return harmonizeAxes(own, axisMode)
  }, [matrix, scope, shown, visible, axisMode])

  const empty = !loading && (!roots.length || !shown.length)
  const unitLabel = unit === "species" ? "species" : "annotations"
  const scopeTotal = scope?.clade.get(SCOPE_COLUMN_ID) ?? 0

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
          style={{ "--taxon-w": `${TAXON_W}px` } as CSSProperties}
        >
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
            onScroll={onScroll}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            title={AXIS_MODE_HINT[axisMode]}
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
                      data-tip-secondary={g.members.length > 1 ? `Pools ${g.members.length} names: ${g.members.join(", ")}` : undefined}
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
                  <div
                    className="flex shrink-0 items-end pb-2 pl-2 text-xs font-medium text-muted-foreground"
                    style={{ width: IN_CLADE_W, height: HEADER_H }}
                  >
                    In clade
                  </div>
                </div>

                {/* Pinned "All clades" rows: found in, and length over the whole scope. */}
                <div role="row" className="flex border-b border-border/60">
                  <div
                    className={cn(
                      "sticky left-0 z-30 flex shrink-0 items-center bg-background px-3 text-xs text-muted-foreground",
                      scrolledX && "shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]",
                    )}
                    style={{ width: TAXON_W, height: PINNED_H }}
                    data-tip-primary={`How many ${unitLabel} have each name, over the whole scope`}
                  >
                    <span className="font-medium text-foreground">All clades</span>
                    <span className="ml-1.5">· found in</span>
                  </div>
                  {shown.map((g) => {
                    const t = totals.get(g.id)
                    const n = columnCell(scope, g, SCOPE_COLUMN_ID)?.n
                    return (
                      <div
                        key={g.id}
                        className="flex shrink-0 items-center justify-center px-1 text-[11px] tabular-nums text-muted-foreground"
                        style={{ width: cellW, height: PINNED_H }}
                        data-tip-primary={
                          t
                            ? `${g.name} · ${t.found.toLocaleString()} ${unitLabel} by symbol`
                            : `${g.name} · ${(n ?? 0).toLocaleString()} annotations with a length`
                        }
                        data-tip-secondary={t?.aliasOnly ? `+${t.aliasOnly.toLocaleString()} only through an alias` : undefined}
                      >
                        <span className="font-medium text-foreground">
                          {(t?.found ?? n ?? 0).toLocaleString()}
                        </span>
                        {t?.aliasOnly && cellW >= 120 ? <span>&nbsp;· +{t.aliasOnly.toLocaleString()} alias</span> : null}
                      </div>
                    )
                  })}
                  <div className="shrink-0" style={{ width: IN_CLADE_W }} />
                </div>
                <div role="row" className="flex border-b border-border">
                  <div
                    className={cn(
                      "sticky left-0 z-30 flex shrink-0 items-center bg-background px-3 text-xs text-muted-foreground",
                      scrolledX && "shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]",
                    )}
                    style={{ width: TAXON_W, height: PINNED_H }}
                  >
                    <span className="font-medium text-foreground">All clades</span>
                    <span className="ml-1.5">· length</span>
                  </div>
                  {shown.map((g, gi) => (
                    <LengthViolinCell
                      key={g.id}
                      gene={g.name}
                      clade="all clades"
                      cell={columnCell(scope, g, SCOPE_COLUMN_ID)}
                      cladeTotal={scopeTotal}
                      width={cellW}
                      height={PINNED_H}
                      axis={axes[gi] ?? null}
                      compact
                    />
                  ))}
                  <div className="shrink-0" style={{ width: IN_CLADE_W }} />
                </div>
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
                        taxonW={TAXON_W}
                        rowH={ROW_H}
                        showRank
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
                          cladeTotal={total}
                          width={cellW}
                          height={ROW_H}
                          axis={axes[gi] ?? null}
                          onOpen={cell && onOpenCell ? () => onOpenCell(row.node.id, g.name, { sortByLength: true }) : undefined}
                        />
                      )
                    })}
                    <div
                      className="flex shrink-0 items-center justify-between gap-1 pl-2 pr-1 text-xs tabular-nums text-muted-foreground"
                      style={{ width: IN_CLADE_W, height: ROW_H }}
                      data-tip-primary={`${total.toLocaleString()} annotations in ${row.node.label}`}
                    >
                      <span className="truncate">{total.toLocaleString()}</span>
                      {onOpenClade ? (
                        <button
                          type="button"
                          onClick={() => onOpenClade(row.node.id)}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`List the annotations of ${row.node.label}`}
                          data-tip-primary={`List the annotations of ${row.node.label}`}
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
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
        </div>
      )}
      <HeatmapFloatingTooltip ref={tipRef} />
    </div>
  )
}
