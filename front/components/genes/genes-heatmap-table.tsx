"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from "react"
import { ArrowUpRight } from "lucide-react"

import type { GeneTotal } from "@/lib/genes/gene-set-totals"
import type { NodeNameCounts } from "@/lib/genes/heatmap"
import { formatShare, heatmapLayout } from "@/lib/genes/heatmap-layout"
import type { FlatHitTreeRow } from "@/lib/genes/tree"
import { useVirtualColumns } from "@/lib/genes/virtual"
import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"
import { EMPTY_COUNTS } from "@/components/genes/genes-heatmap-constants"

import { describeHit, GenesHeatmapCanvas, type HitCell } from "@/components/genes/genes-heatmap-canvas"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"
import { CladeBarCell, ColumnHeader, HeatmapFloatingTooltip, TaxonCell, useScrollShadows, type HeatmapTooltipHandle } from "@/components/genes/genes-heatmap-parts"

export type { HeatmapNameColumn }

/** Height of each pinned "All clades" row. */
const PINNED_ROW_H = 32

export interface HeatmapPinned {
  /** Per column, in column order: found by symbol and alias-only, over the whole scope. */
  totals: GeneTotal[]
  /** Annotations (or species) in the scope with at least one name of the set. */
  scope: number
  /** Draws the whole-scope length summary of column `index` at `width` px, or null while loading. */
  renderLength?: (index: number, width: number, height: number) => ReactNode
}

interface GenesHeatmapTableProps {
  columns: HeatmapNameColumn[]
  activeColumnCount: number
  rows: FlatHitTreeRow[]
  rowCounts: NodeNameCounts[]
  /** Each row's denominator: annotations (or species) with gene names, or the whole clade. */
  rowTotals: number[]
  /** Every annotation (or species) of each clade, named or not; for the right-hand column. */
  cladeSizes?: number[]
  /** Per row, true when no annotation of the clade carries gene names (null: not known). */
  unsearchable?: boolean[] | null
  expanded: Set<string>
  unit: CountUnit
  onToggleExpand: (id: string) => void
  remaining: number
  onLoadMore: () => void
  /** Open the annotations behind a tile (clade × gene). */
  onOpenCell?: (nodeId: string, gene: string) => void
  /** Open every annotation of a clade. */
  onOpenClade?: (nodeId: string) => void
  pinned?: HeatmapPinned | null
  className?: string
}

export function GenesHeatmapTable({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  rowTotals,
  cladeSizes,
  unsearchable = null,
  expanded,
  unit,
  onToggleExpand,
  remaining,
  onLoadMore,
  onOpenCell,
  onOpenClade,
  pinned = null,
  className,
}: GenesHeatmapTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HeatmapTooltipHandle | null>(null)
  const { scrolledX, scrolledY, canScrollX, onScroll } =
    useScrollShadows(scrollRef)
  const [announce, setAnnounce] = useState("")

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
  const layout = useMemo(
    () =>
      heatmapLayout({
        geneCount: columns.length,
        viewW,
        longestName,
        // Tiles show a percentage ("100%"): at most four characters.
        maxCountChars: 4,
      }),
    [columns.length, viewW, longestName],
  )
  const { taxonW, rowH, stride, cellW, headerH, rotateHeaders } = layout
  const single = layout.density === "single"
  const geneAreaW = layout.heatW
  const { barW, barGap, trackMax } = layout
  const tableWidth = taxonW + geneAreaW + barGap + barW

  const colWin = useVirtualColumns(scrollRef, columns.length, stride, taxonW, 4)

  // A phone keeps one pinned row (found in); the length row needs width to read.
  const phone = taxonW < 200
  const pinnedRows = pinned ? (phone ? 1 : 2) : 0
  const pinnedH = pinnedRows * PINNED_ROW_H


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

  const onOpenHit = useCallback(
    (hit: HitCell) => onOpenCell?.(hit.nodeId, hit.gene),
    [onOpenCell],
  )

  // Keyboard focus on a tile: bring its column into view and say what it holds.
  const onFocusCell = useCallback(
    (hit: HitCell | null) => {
      if (!hit) return
      const el = scrollRef.current
      if (el) {
        const left = taxonW + hit.col * stride
        const right = left + stride
        if (left - taxonW < el.scrollLeft) el.scrollLeft = left - taxonW
        else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth
        const top = hit.row * rowH
        const visibleTop = el.scrollTop
        const bodyH = el.clientHeight - headerH - pinnedH
        if (top < visibleTop) el.scrollTop = top
        else if (top + rowH > visibleTop + bodyH) el.scrollTop = top + rowH - bodyH
      }
      const tip = describeHit(hit, unit)
      setAnnounce(`${tip.primary}. ${tip.secondary}`)
    },
    [headerH, pinnedH, rowH, stride, taxonW, unit],
  )


  return (
    <div
      className={cn(
        "group/heatmap flex h-full min-h-0 flex-col overflow-hidden",
        className,
      )}
      role="group"
      aria-label="Genes by clade"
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
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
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
              {activeColumnCount} gene names across {rows.length} clades
              {remaining > 0
                ? ` (showing ${rows.length}; ${remaining} more available)`
                : ""}
              .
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
                className="flex shrink-0 flex-col justify-end pb-2 pl-1"
                style={{ width: barW, marginLeft: barGap }}
              >
                {single ? (
                  <span className="truncate text-xs text-muted-foreground">
                    <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                      {columns[0]?.name ?? ""}
                    </span>{" "}
                    · share of the clade&apos;s {unitLabel} with the name
                  </span>
                ) : (
                  <span className="truncate text-xs font-medium text-muted-foreground">
                    {unsearchable ? "Searchable" : "In clade"}
                  </span>
                )}
              </div>
            </div>

            {pinned ? (
              <PinnedRows
                pinned={pinned}
                columns={columns}
                single={single}
                taxonW={taxonW}
                geneAreaW={geneAreaW}
                stride={stride}
                cellW={cellW}
                barW={barW}
                barGap={barGap}
                tableWidth={tableWidth}
                headerH={headerH}
                visibleIndexes={colWin.visibleIndexes}
                offsetX={colWin.offsetX}
                unit={unit}
                trackMax={trackMax}
                scrolledX={scrolledX}
                showLength={!phone}
              />
            ) : null}

            {/* Body: sticky taxon column, canvas gene tiles, right-hand column */}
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
                {!single && columns.length > 0 && rows.length > 0 ? (
                  <GenesHeatmapCanvas
                    columns={columns}
                    activeColumnCount={activeColumnCount}
                    rows={rows}
                    rowCounts={rowCounts}
                    rowTotals={rowTotals}
                    unsearchable={unsearchable}
                    layout={layout}
                    colStart={colWin.start}
                    colEnd={colWin.end}
                    offsetX={colWin.offsetX}
                    shade="clade"
                    unit={unit}
                    tipRef={tipRef}
                    onOpenCell={onOpenHit}
                    onFocusCell={onFocusCell}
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
                  const gene = columns[0]?.name ?? ""
                  return (
                    <div
                      key={`${item.node.id}-${item.depth}`}
                      className="hover:bg-muted/40"
                    >
                      {single ? (
                        <CladeBarCell
                          nodeId={item.node.id}
                          n={counts.byName[0] ?? 0}
                          alias={counts.aliasByName?.[0] ?? 0}
                          total={total}
                          maxTotal={maxTotal}
                          trackMax={trackMax}
                          barW={barW}
                          rowH={rowH}
                          unit={unit}
                          label={`${item.node.label} · ${gene}`}
                          onOpen={
                            onOpenCell && ((counts.byName[0] ?? 0) > 0 || (counts.aliasByName?.[0] ?? 0) > 0)
                              ? () => onOpenCell(item.node.id, gene)
                              : undefined
                          }
                        />
                      ) : (
                        <InCladeCell
                          label={item.node.label}
                          total={Math.max(cladeSizes?.[index] ?? total, total)}
                          searchable={unsearchable ? total : null}
                          unit={unit}
                          rowH={rowH}
                          onOpen={onOpenClade ? () => onOpenClade(item.node.id) : undefined}
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {canScrollX ? (
          <div
            className="pointer-events-none absolute right-0 w-8 bg-gradient-to-l from-background to-transparent"
            style={{ top: headerH + pinnedH, bottom: 0 }}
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

/** "8,956 annotations" and a ↗ that lists every annotation of the clade. */
function InCladeCell({
  label,
  total,
  searchable,
  unit,
  rowH,
  onOpen,
}: {
  label: string
  total: number
  /** With `/coverage`: how many carry gene names (the tiles' denominator). */
  searchable: number | null
  unit: CountUnit
  rowH: number
  onOpen?: () => void
}) {
  const unitLabel = unit === "species" ? "species" : "annotations"
  return (
    <div
      className="flex items-center justify-between gap-1 pl-1 pr-1"
      style={{ height: rowH }}
      data-tip-primary={
        searchable != null
          ? `${searchable.toLocaleString()} of ${total.toLocaleString()} ${unitLabel} in ${label} carry gene names`
          : `${total.toLocaleString()} ${unitLabel} in ${label}`
      }
      data-tip-secondary={
        searchable != null
          ? searchable === 0
            ? "None can be searched by name: not found here says nothing"
            : "Tiles are a share of these"
          : "Every one, with gene names or not"
      }
    >
      <span className="truncate text-xs tabular-nums text-muted-foreground">
        {searchable != null ? (
          <>
            <span className="text-foreground">{searchable.toLocaleString()}</span> / {total.toLocaleString()}
          </>
        ) : (
          total.toLocaleString()
        )}
      </span>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`List the annotations of ${label}`}
          data-tip-primary={`List the annotations of ${label}`}
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  )
}

interface PinnedRowsProps {
  pinned: HeatmapPinned
  columns: HeatmapNameColumn[]
  single: boolean
  taxonW: number
  geneAreaW: number
  stride: number
  cellW: number
  barW: number
  barGap: number
  tableWidth: number
  headerH: number
  visibleIndexes: number[]
  offsetX: number
  unit: CountUnit
  trackMax: number
  scrolledX: boolean
  /** Draw the length row (off on a phone). */
  showLength: boolean
}

/**
 * The two "All clades" rows pinned under the header: how widely each name is found over the
 * whole scope, and how long it is. Same columns as the tiles below.
 */
function PinnedRows(p: PinnedRowsProps) {
  const unitShort = p.unit === "species" ? "sp" : "ann."
  const unitLabel = p.unit === "species" ? "species" : "annotations"
  const maxFound = Math.max(1, ...p.pinned.totals.map((t) => t.found))
  const rowClass = "flex border-b border-border/60 bg-background"
  const labelCell = (text: string, hint: string) => (
    <div
      className={cn(
        "sticky left-0 z-10 flex shrink-0 items-center bg-background px-3 text-xs text-muted-foreground",
        p.scrolledX && "shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]",
      )}
      style={{ width: p.taxonW, height: PINNED_ROW_H }}
      data-tip-primary={hint}
    >
      <span className="font-medium text-foreground">All clades</span>
      <span className="ml-1.5">· {text}</span>
    </div>
  )

  const foundCell = (index: number, width: number) => {
    const t = p.pinned.totals[index]
    if (!t) return null
    const name = p.columns[index]?.name ?? ""
    const share = formatShare(t.found, p.pinned.scope)
    const barMax = Math.max(8, width - 8)
    const bar = t.found > 0 ? Math.max(2, Math.round((barMax * t.found) / maxFound)) : 0
    const compact = width < 96
    return (
      <div
        className="flex h-full flex-col justify-center gap-0.5 px-1"
        data-tip-primary={`${name} · ${t.found.toLocaleString()} ${unitLabel} by symbol (${share} of those matching the set)`}
        data-tip-secondary={t.aliasOnly ? `+${t.aliasOnly.toLocaleString()} only through an alias` : undefined}
      >
        <span className="block h-1.5 rounded-full bg-muted" style={{ width: barMax }} aria-hidden>
          <span className="block h-full rounded-full bg-primary" style={{ width: bar }} />
        </span>
        <span className="truncate text-[11px] leading-none tabular-nums text-muted-foreground">
          <span className="font-medium text-foreground">{t.found.toLocaleString()}</span>
          {compact ? "" : ` ${unitShort}`}
          {t.aliasOnly && !compact ? ` · +${t.aliasOnly.toLocaleString()} alias` : ""}
        </span>
      </div>
    )
  }

  return (
    <div className="sticky z-[15]" style={{ top: p.headerH, width: p.tableWidth }}>
      <div className={rowClass} style={{ height: PINNED_ROW_H }}>
        {labelCell(`found in`, `How many ${unitLabel} have each name, over the whole scope`)}
        {p.single ? (
          <div style={{ width: p.barW }} className="shrink-0">
            {foundCell(0, Math.min(p.barW, 320))}
          </div>
        ) : (
          <div className="relative shrink-0" style={{ width: p.geneAreaW, height: PINNED_ROW_H }}>
            <div className="absolute top-0 flex h-full" style={{ left: p.offsetX }}>
              {p.visibleIndexes.map((ci) => (
                <div key={ci} className="shrink-0" style={{ width: p.stride }}>
                  <div style={{ width: p.cellW, height: PINNED_ROW_H }}>{foundCell(ci, p.cellW)}</div>
                </div>
              ))}
            </div>
          </div>
        )}
        {!p.single ? (
          <div
            className="flex shrink-0 items-center pl-1 text-xs tabular-nums text-muted-foreground"
            style={{ width: p.barW, marginLeft: p.barGap }}
            data-tip-primary={`${p.pinned.scope.toLocaleString()} ${unitLabel} carry at least one name of the set`}
          >
            {p.pinned.scope.toLocaleString()}
          </div>
        ) : null}
      </div>
      {p.showLength ? <div className={rowClass} style={{ height: PINNED_ROW_H }}>
        {labelCell(`length`, "Gene length over the whole scope: median, middle half and shape")}
        {p.single ? (
          <div style={{ width: p.barW }} className="shrink-0">
            {p.pinned.renderLength?.(0, Math.min(p.barW, 480), PINNED_ROW_H) ?? null}
          </div>
        ) : (
          <div className="relative shrink-0" style={{ width: p.geneAreaW, height: PINNED_ROW_H }}>
            <div className="absolute top-0 flex h-full" style={{ left: p.offsetX }}>
              {p.visibleIndexes.map((ci) => (
                <div key={ci} className="shrink-0" style={{ width: p.stride }}>
                  {p.pinned.renderLength?.(ci, p.cellW, PINNED_ROW_H) ?? null}
                </div>
              ))}
            </div>
          </div>
        )}
        {!p.single ? <div className="shrink-0" style={{ width: p.barW, marginLeft: p.barGap }} /> : null}
      </div> : null}
    </div>
  )
}
