"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent } from "react"

import type { NodeNameCounts } from "@/lib/genes/heatmap"
import { heatmapLayout, type HeatmapShade } from "@/lib/genes/heatmap-layout"
import type { FlatHitTreeRow } from "@/lib/genes/tree"
import { useVirtualColumns } from "@/lib/genes/virtual"
import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"
import { EMPTY_COUNTS } from "@/components/genes/genes-heatmap-constants"

import { GenesHeatmapCanvas } from "@/components/genes/genes-heatmap-canvas"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"
import { CladeBarCell, ColumnHeader, HeatmapFloatingTooltip, TaxonCell, useScrollShadows, type HeatmapTooltipHandle } from "@/components/genes/genes-heatmap-parts"

export type { HeatmapNameColumn }

interface GenesHeatmapTableProps {
  columns: HeatmapNameColumn[]
  activeColumnCount: number
  rows: FlatHitTreeRow[]
  rowCounts: NodeNameCounts[]
  /** Every annotation (or species) in each row's clade, matched or not. */
  rowTotals: number[]
  expanded: Set<string>
  unit: CountUnit
  /** What tile colour is a share of. */
  shade: HeatmapShade
  onToggleExpand: (id: string) => void
  remaining: number
  onLoadMore: () => void
  className?: string
}


export function GenesHeatmapTable({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  rowTotals,
  expanded,
  unit,
  shade,
  onToggleExpand,
  remaining,
  onLoadMore,
  className,
}: GenesHeatmapTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HeatmapTooltipHandle | null>(null)
  const { scrolledX, scrolledY, canScrollX, onScroll } =
    useScrollShadows(scrollRef)

  const [viewW, setViewW] = useState(0)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const measure = () => setViewW(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const longestName = useMemo(
    () => columns.reduce((m, c) => Math.max(m, c.name.length), 0),
    [columns],
  )
  const maxCountChars = useMemo(() => {
    let max = 0
    for (const row of rowCounts) {
      for (const k of row.byName) max = Math.max(max, k)
    }
    return max.toLocaleString().length
  }, [rowCounts])
  // Tiles keep their tier's size (shrinking only when the matrix would crowd the clade
  // bar); the clade bar column takes whatever width is left.
  const layout = useMemo(
    () =>
      heatmapLayout({
        geneCount: columns.length,
        viewW,
        longestName,
        maxCountChars,
      }),
    [columns.length, viewW, longestName, maxCountChars],
  )
  const { taxonW, rowH, stride, cellW, headerH, rotateHeaders } = layout
  const single = layout.density === "single"
  const geneAreaW = layout.heatW
  const { barW, barGap, trackMax } = layout
  const tableWidth = taxonW + geneAreaW + barGap + barW

  const colWin = useVirtualColumns(scrollRef, columns.length, stride, taxonW, 4)

  const maxTotal = useMemo(
    () =>
      rows.reduce(
        (m, _, i) => Math.max(m, rowTotals[i] ?? 0, rowCounts[i]?.n ?? 0),
        0,
      ),
    [rows, rowTotals, rowCounts],
  )
  const maxGeneCount = useMemo(
    () => columns.reduce((m, c) => Math.max(m, c.count), 0),
    [columns],
  )
  const unitLabel = unit === "species" ? "species" : "annotations"
  const barHeading = single
    ? `${columns[0]?.name ?? ""}`
    : `Matched of clade total`

  const showDomTip = useCallback(
    (target: HTMLElement | null, clientX: number, clientY: number) => {
      if (!target) {
        tipRef.current?.hide()
        return
      }
      // Canvas owns its tip path.
      if (target.closest("canvas")) return
      const tipEl = target.closest("[data-tip-primary]") as HTMLElement | null
      if (!tipEl) {
        tipRef.current?.hide()
        return
      }
      const primary = tipEl.dataset.tipPrimary
      if (!primary) {
        tipRef.current?.hide()
        return
      }
      tipRef.current?.show({
        x: clientX,
        y: clientY,
        primary,
        secondary: tipEl.dataset.tipSecondary || undefined,
      })
    },
    [],
  )

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") return
      const target = e.target as HTMLElement
      if (target.closest("canvas")) return
      showDomTip(target, e.clientX, e.clientY)
    },
    [showDomTip],
  )

  const onPointerLeave = useCallback(() => {
    tipRef.current?.hide()
  }, [])

  const onFocusCapture = useCallback(
    (e: FocusEvent<HTMLElement>) => {
      const el = e.target as HTMLElement
      if (el.closest("canvas")) return
      const rect = el.getBoundingClientRect()
      showDomTip(el, rect.left + rect.width / 2, rect.top)
    },
    [showDomTip],
  )

  const onBlurCapture = useCallback((e: FocusEvent<HTMLElement>) => {
    const next = e.relatedTarget as HTMLElement | null
    if (next?.closest?.("[data-tip-primary]")) return
    tipRef.current?.hide()
  }, [])

  return (
    <div
      className={cn(
        "group/heatmap flex h-full min-h-0 flex-col overflow-hidden",
        className,
      )}
      role="grid"
      aria-label="Gene distribution heatmap"
      data-scrolled-x={scrolledX ? "true" : undefined}
      data-scrolled-y={scrolledY ? "true" : undefined}
      style={
        {
          "--cell-w": `${cellW}px`,
          "--row-h": `${rowH}px`,
          "--taxon-w": `${taxonW}px`,
        } as CSSProperties
      }
    >
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="h-full min-h-0 overflow-auto overscroll-contain scroll-smooth [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
          onScroll={onScroll}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onFocusCapture={onFocusCapture}
          onBlurCapture={onBlurCapture}
        >
          <div
            className="relative text-xs"
            style={{ width: tableWidth, minWidth: tableWidth }}
          >
            <div className="sr-only">
              Heatmap of {activeColumnCount} gene names across {rows.length}{" "}
              taxa
              {remaining > 0
                ? ` (showing ${rows.length}; ${remaining} more available)`
                : ""}
              . Hover cells for counts.
            </div>

            {/* Sticky header */}
            <div
              className="sticky top-0 z-20 flex border-b border-border bg-background"
              style={{ height: headerH, width: tableWidth }}
            >
              <div
                className="sticky left-0 z-30 flex shrink-0 flex-col justify-end bg-background px-3 pb-2"
                style={{
                  width: taxonW,
                  minWidth: taxonW,
                  height: headerH,
                }}
              >
                <span className="text-xs font-medium text-muted-foreground">
                  Clade
                </span>
              </div>
              {!single ? (
                <div
                  className="relative flex shrink-0"
                  style={{ width: geneAreaW, height: headerH }}
                >
                  <div
                    className="absolute top-0 flex"
                    style={{ left: colWin.offsetX }}
                  >
                    {colWin.visibleIndexes.map((ci) => {
                      const col = columns[ci]
                      if (!col) return null
                      return (
                        <div
                          key={col.id}
                          className="shrink-0"
                          style={{ width: stride }}
                        >
                          <ColumnHeader
                            col={col}
                            cellW={cellW}
                            headerH={headerH}
                            rotateHeaders={rotateHeaders}
                            scrolledY={scrolledY}
                            prevalence={
                              maxGeneCount > 0 ? col.count / maxGeneCount : 0
                            }
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : null}
              <div
                className="flex shrink-0 flex-col justify-end gap-0.5 pb-2 pl-1"
                style={{ width: barW, marginLeft: barGap }}
              >
                {single ? (
                  <span className="truncate font-mono text-[11px] font-semibold uppercase leading-none text-foreground">
                    {barHeading}
                  </span>
                ) : null}
                <span className="truncate text-xs text-muted-foreground">
                  {single ? "" : `${barHeading} · `}
                  {unitLabel}
                </span>
              </div>
            </div>

            {/* Body: sticky taxon column, canvas gene tiles, clade bar */}
            <div className="flex" style={{ width: tableWidth }}>
              <div
                className="sticky left-0 z-10 shrink-0 bg-background"
                style={{ width: taxonW }}
              >
                {rows.map((item, index) => {
                  const { node, depth } = item
                  const counts = rowCounts[index] ?? EMPTY_COUNTS
                  const n = counts.n
                  const total = Math.max(rowTotals[index] ?? 0, n)
                  const hasKids = node.children.length > 0
                  const open = expanded.has(node.id)
                  return (
                    <div
                      key={`${node.id}-${depth}`}
                      role="row"
                      className="group/row"
                      style={{ height: rowH }}
                    >
                      <TaxonCell
                        nodeId={node.id}
                        label={node.label}
                        rank={node.rank}
                        depth={depth}
                        n={n}
                        total={total}
                        unit={unit}
                        hasKids={hasKids}
                        open={open}
                        scrolledX={scrolledX}
                        taxonW={taxonW}
                        rowH={rowH}
                        showRank={layout.showRank}
                        onToggleExpand={onToggleExpand}
                      />
                    </div>
                  )
                })}
              </div>
              <div
                className="relative shrink-0"
                style={{ width: geneAreaW, height: rows.length * rowH }}
              >
                {columns.length > 0 && rows.length > 0 ? (
                  <GenesHeatmapCanvas
                    columns={columns}
                    activeColumnCount={activeColumnCount}
                    rows={rows}
                    rowCounts={rowCounts}
                    rowTotals={rowTotals}
                    layout={layout}
                    colStart={colWin.start}
                    colEnd={colWin.end}
                    offsetX={colWin.offsetX}
                    shade={shade}
                    unit={unit}
                    tipRef={tipRef}
                  />
                ) : null}
              </div>
              <div
                className="shrink-0"
                style={{ width: barW, marginLeft: barGap }}
              >
                {rows.map((item, index) => {
                  const counts = rowCounts[index] ?? EMPTY_COUNTS
                  const total = Math.max(rowTotals[index] ?? 0, counts.n)
                  return (
                    <div
                      key={`${item.node.id}-${item.depth}`}
                      role="row"
                      className="hover:bg-muted/40"
                    >
                      <CladeBarCell
                        nodeId={item.node.id}
                        n={counts.n}
                        total={total}
                        maxTotal={maxTotal}
                        trackMax={trackMax}
                        barW={barW}
                        rowH={rowH}
                        unit={unit}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {canScrollX ? (
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent"
            aria-hidden
          />
        ) : null}
      </div>

      {remaining > 0 ? (
        <button
          type="button"
          className="shrink-0 border-t border-border px-3 py-2.5 text-left text-xs font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          onClick={onLoadMore}
        >
          Show {remaining.toLocaleString()} more
        </button>
      ) : null}

      <HeatmapFloatingTooltip ref={tipRef} />
    </div>
  )
}
