"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent } from "react"

import { heatmapColumnLayout, heatmapHeaderHeight, HEATMAP_COUNT_MIN_CELL_W, type NodeNameCounts } from "@/lib/genes/heatmap"
import type { FlatHitTreeRow } from "@/lib/genes/tree"
import { useVirtualColumns } from "@/lib/genes/virtual"
import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"
import { TAXON_COL_W, ROW_H, GAP, MIN_CELL_W, MAX_FILL_CELL_W, EMPTY_COUNTS } from "@/components/genes/genes-heatmap-constants"

import { FlowHeatmapCanvas } from "@/components/genes-flow/flow-heatmap-canvas"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"
import { ColumnHeader, HeatmapFloatingTooltip, TaxonCell, useScrollShadows, type HeatmapTooltipHandle } from "@/components/genes-flow/flow-heatmap-parts"

export type { HeatmapNameColumn }

interface GenesHeatmapTableProps {
  columns: HeatmapNameColumn[]
  activeColumnCount: number
  rows: FlatHitTreeRow[]
  rowCounts: NodeNameCounts[]
  expanded: Set<string>
  unit: CountUnit
  /** Absolute horizontal bars when a single gene column is active. */
  singleGeneBars?: boolean
  onToggleExpand: (id: string) => void
  /** Ticked clades; with `onToggleSelect`, rows get a checkbox. */
  selectedIds?: Set<string>
  onToggleSelect?: (id: string) => void
  remaining: number
  onLoadMore: () => void
  className?: string
}


export function FlowHeatmapTable({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  expanded,
  unit,
  singleGeneBars = false,
  onToggleExpand,
  selectedIds,
  onToggleSelect,
  remaining,
  onLoadMore,
  className,
}: GenesHeatmapTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HeatmapTooltipHandle | null>(null)
  const { scrolledX, scrolledY, canScrollX, onScroll } =
    useScrollShadows(scrollRef)

  const layout = useMemo(
    () => heatmapColumnLayout(columns.length),
    [columns.length],
  )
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
  // With few genes the matrix grows to the available width, so it does not sit in a corner.
  const fillW =
    viewW > 0 && columns.length > 0
      ? Math.floor((viewW - TAXON_COL_W) / columns.length) - GAP
      : 0
  const cellW = Math.max(
    layout.cellW,
    MIN_CELL_W,
    Math.min(fillW, MAX_FILL_CELL_W),
  )
  const stride = cellW + GAP
  const rotateHeaders = layout.rotateHeaders || columns.length > 6
  const headerH = useMemo(
    () =>
      heatmapHeaderHeight(
        rotateHeaders,
        columns.map((c) => c.name),
        cellW,
      ),
    [rotateHeaders, columns, cellW],
  )
  const showCellCounts = cellW >= HEATMAP_COUNT_MIN_CELL_W
  const geneAreaW = columns.length * stride
  const tableWidth = TAXON_COL_W + geneAreaW

  const colWin = useVirtualColumns(
    scrollRef,
    columns.length,
    stride,
    TAXON_COL_W,
    4,
  )

  const maxK = useMemo(() => {
    if (!singleGeneBars) return 0
    let m = 0
    for (const row of rowCounts) {
      m = Math.max(m, row.byName[0] ?? 0)
    }
    return m
  }, [singleGeneBars, rowCounts])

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

  const handleScroll = useCallback(() => {
    onScroll()
  }, [onScroll])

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
          "--row-h": `${ROW_H}px`,
          "--taxon-w": `${TAXON_COL_W}px`,
        } as CSSProperties
      }
    >
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="h-full min-h-0 overflow-auto overscroll-contain scroll-smooth [scrollbar-width:thin]"
          onScroll={handleScroll}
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
              className="sticky top-0 z-20 flex border-b border-border bg-card"
              style={{ height: headerH, width: tableWidth }}
            >
              <div
                className={cn(
                  "sticky left-0 z-30 flex shrink-0 items-end border-r border-border bg-card px-2.5 py-2",
                )}
                style={{
                  width: TAXON_COL_W,
                  minWidth: TAXON_COL_W,
                  height: headerH,
                }}
              >
                <span className="text-xs font-medium text-muted-foreground">
                  Taxon
                </span>
              </div>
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
                          unit={unit}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Body: sticky taxon column + canvas gene tiles */}
            <div className="flex" style={{ width: tableWidth }}>
              <div
                className="sticky left-0 z-10 shrink-0 bg-card"
                style={{ width: TAXON_COL_W }}
              >
                {rows.map((item, index) => {
                  const { node, depth } = item
                  const counts = rowCounts[index] ?? EMPTY_COUNTS
                  const n = counts.n
                  const hasKids = node.children.length > 0
                  const open = expanded.has(node.id)
                  return (
                    <div
                      key={`${node.id}-${depth}`}
                      role="row"
                      className="group/row"
                      style={{ height: ROW_H }}
                    >
                      <TaxonCell
                        nodeId={node.id}
                        label={node.label}
                        rank={node.rank}
                        depth={depth}
                        n={n}
                        unit={unit}
                        hasKids={hasKids}
                        open={open}
                        scrolledX={scrolledX}
                        onToggleExpand={onToggleExpand}
                        selected={selectedIds?.has(node.id)}
                        onToggleSelect={onToggleSelect}
                      />
                    </div>
                  )
                })}
              </div>
              <div
                className="relative shrink-0"
                style={{ width: geneAreaW, height: rows.length * ROW_H }}
              >
                {columns.length > 0 && rows.length > 0 ? (
                  <FlowHeatmapCanvas
                    columns={columns}
                    activeColumnCount={activeColumnCount}
                    rows={rows}
                    rowCounts={rowCounts}
                    cellW={cellW}
                    stride={stride}
                    colStart={colWin.start}
                    colEnd={colWin.end}
                    offsetX={colWin.offsetX}
                    showCounts={showCellCounts}
                    singleGeneBars={singleGeneBars}
                    maxK={maxK}
                    unit={unit}
                    tipRef={tipRef}
                  />
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {canScrollX ? (
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-card to-transparent"
            aria-hidden
          />
        ) : null}
      </div>

      {remaining > 0 ? (
        <div className="shrink-0 border-t border-border px-3 py-2">
          <button
            type="button"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={onLoadMore}
          >
            Load more
            <span className="rounded-full bg-muted px-1.5 py-0.5 tabular-nums text-muted-foreground">
              {remaining.toLocaleString()}
            </span>
          </button>
        </div>
      ) : null}

      <HeatmapFloatingTooltip ref={tipRef} />
    </div>
  )
}
