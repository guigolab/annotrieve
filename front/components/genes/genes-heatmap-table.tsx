"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent } from "react"

import type { GeneTotal } from "@/lib/genes/gene-set-totals"
import { cladeSizeText, describeCladeSize, describeTile, type CladeCounts } from "@/lib/genes/clade-counts"
import { SCOPE_CELL_TAXID } from "@/lib/genes/filters"
import { cellBackground, cellTextIsDark, type NodeNameCounts } from "@/lib/genes/heatmap"
import { formatShare, heatmapLayout } from "@/lib/genes/heatmap-layout"
import type { FlatHitTreeRow } from "@/lib/genes/tree"
import { useVirtualColumns } from "@/lib/genes/virtual"
import { type CountUnit, unitNoun } from "@/lib/genes/view"
import { cn } from "@/lib/utils"
import { EMPTY_COUNTS } from "@/components/genes/genes-heatmap-constants"

import { describeHit, GenesHeatmapCanvas, type HitCell } from "@/components/genes/genes-heatmap-canvas"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"
import { CladeBarCell, ColumnHeader, HeatmapFloatingTooltip, TaxonCell, useScrollShadows, type CladeSize, type HeatmapTooltipHandle } from "@/components/genes/genes-heatmap-parts"

export type { HeatmapNameColumn }

/** The pinned "All clades" row: the whole scope, drawn like any clade. */
export interface HeatmapPinned {
  /** Per column, in column order: found by symbol and alias-only, over the whole scope. */
  totals: GeneTotal[]
  /** What a tile is a share of: the scope's annotations (or species) with gene names. */
  base: number
  /** The scope's sizes (catalogue and gene index). */
  counts: CladeCounts
  /** Annotations (or species) of the scope that sit under none of the top rows (lineages without that rank). */
  outsideRows?: number
  /** Lists every annotation of the scope. */
  onOpen?: () => void
}

interface GenesHeatmapTableProps {
  columns: HeatmapNameColumn[]
  activeColumnCount: number
  rows: FlatHitTreeRow[]
  rowCounts: NodeNameCounts[]
  /** Each row's denominator: annotations (or species) with gene names, or the whole clade. */
  rowTotals: number[]
  /** Per row: the clade's sizes in the catalogue and the gene index (null while unknown). */
  cladeCounts?: (CladeCounts | null)[] | null
  expanded: Set<string>
  unit: CountUnit
  onToggleExpand: (id: string) => void
  remaining: number
  onLoadMore: () => void
  /** Open the annotations behind a tile (clade × gene). */
  onOpenCell?: (nodeId: string, gene: string) => void
  /** Open every annotation of a clade. */
  onOpenClade?: (nodeId: string) => void
  /** Open the annotations that have a name, over the whole scope (an "All clades" tile). */
  onOpenName?: (gene: string) => void
  pinned?: HeatmapPinned | null
  /** Room to leave under the last row (the points card floats over the bottom). */
  bottomInset?: number
  /** Set (even to null) when the matrix is a filter: clade names are buttons, this one is marked. */
  selectedId?: string | null
  /** The clade × gene the matrix is filtered by. */
  selectedCell?: { taxid: string; gene: string } | null
  className?: string
}

export function GenesHeatmapTable({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  rowTotals,
  cladeCounts = null,
  expanded,
  unit,
  onToggleExpand,
  remaining,
  onLoadMore,
  onOpenCell,
  onOpenClade,
  onOpenName,
  pinned = null,
  bottomInset = 0,
  selectedId,
  selectedCell = null,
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
        panel: selectedId !== undefined,
      }),
    [columns.length, viewW, longestName, selectedId],
  )
  const { taxonW, rowH, stride, cellW, headerH, rotateHeaders } = layout
  const single = layout.density === "single"
  const geneAreaW = layout.heatW
  const { barW, trackMax, barStacked } = layout
  const tableWidth = taxonW + geneAreaW + barW

  const colWin = useVirtualColumns(scrollRef, columns.length, stride, taxonW, 4)

  const pinnedH = pinned ? rowH : 0
  const unsearchable = useMemo(
    () => (cladeCounts ? cladeCounts.map((c) => c?.named === 0) : null),
    [cladeCounts],
  )

  const maxTotal = useMemo(
    () =>
      rows.reduce(
        (m, _, i) => Math.max(m, rowTotals[i] ?? 0, rowCounts[i]?.n ?? 0),
        0,
      ),
    [rows, rowTotals, rowCounts],
  )
  const unitLabel = unitNoun(unit)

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
              {activeColumnCount.toLocaleString()} gene name{activeColumnCount === 1 ? "" : "s"} across {rows.length.toLocaleString()} clade{rows.length === 1 ? "" : "s"}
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
                            selected={selectedCell?.gene.toLowerCase() === col.name.toLowerCase()}
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div
                  className="flex shrink-0 flex-col justify-end pb-2 pl-1"
                  style={{ width: barW }}
                >
                  <span className="truncate text-xs text-muted-foreground">
                    <span className="font-mono text-[11px] font-semibold uppercase text-foreground">
                      {columns[0]?.name ?? ""}
                    </span>{" "}
                    · share of the clade&apos;s {unitLabel} with the name
                  </span>
                </div>
              )}
            </div>

            {pinned ? (
              <SummaryRow
                pinned={pinned}
                columns={columns}
                layout={layout}
                tableWidth={tableWidth}
                visibleIndexes={colWin.visibleIndexes}
                offsetX={colWin.offsetX}
                unit={unit}
                scrolledX={scrolledX}
                onOpenName={onOpenName}
                nameOpens={selectedId !== undefined}
                selectedGene={selectedCell?.taxid === SCOPE_CELL_TAXID ? selectedCell.gene : null}
              />
            ) : null}

            {/* Body: sticky taxon column, then canvas tiles (several genes) or bars (one gene) */}
            <div className="flex" style={{ width: tableWidth }}>
              <div
                className="sticky left-0 z-10 shrink-0 bg-background"
                style={{ width: taxonW }}
              >
                {rows.map((item, index) => {
                  const { node, depth } = item
                  const counts = rowCounts[index] ?? EMPTY_COUNTS
                  const sizes = cladeCounts?.[index] ?? { catalogue: Math.max(rowTotals[index] ?? 0, counts.n), indexed: null, named: null }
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
                        hasKids={node.children.length > 0}
                        open={expanded.has(node.id)}
                        scrolledX={scrolledX}
                        taxonW={taxonW}
                        rowH={rowH}
                        twoLines={layout.showRank}
                        hideSize={!layout.showSize}
                        nameOpens={selectedId !== undefined}
                        selected={selectedId === node.id}
                        size={cladeSize(node.label, sizes, unit, onOpenClade ? () => onOpenClade(node.id) : undefined)}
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
                    cladeCounts={cladeCounts}
                    layout={layout}
                    colStart={colWin.start}
                    colEnd={colWin.end}
                    offsetX={colWin.offsetX}
                    shade="clade"
                    unit={unit}
                    tipRef={tipRef}
                    selectedCell={selectedCell}
                    onOpenCell={onOpenHit}
                    onFocusCell={onFocusCell}
                  />
                ) : null}
              </div>
              {single ? (
                <div className="shrink-0" style={{ width: barW }}>
                  {rows.map((item, index) => {
                    const counts = rowCounts[index] ?? EMPTY_COUNTS
                    const total = Math.max(rowTotals[index] ?? 0, counts.n)
                    const gene = columns[0]?.name ?? ""
                    const n = counts.byName[0] ?? 0
                    const alias = counts.aliasByName?.[0] ?? 0
                    return (
                      <div key={`${item.node.id}-${item.depth}`} className="hover:bg-muted/40">
                        <CladeBarCell
                          nodeId={item.node.id}
                          n={n}
                          alias={alias}
                          total={total}
                          maxTotal={maxTotal}
                          trackMax={trackMax}
                          barW={barW}
                          rowH={rowH}
                          unit={unit}
                          stacked={barStacked}
                          label={`${item.node.label} · ${gene}`}
                          onOpen={onOpenCell && (n > 0 || alias > 0) ? () => onOpenCell(item.node.id, gene) : undefined}
                        />
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </div>
            {bottomInset > 0 ? <div aria-hidden style={{ height: bottomInset }} /> : null}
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

/** The number under a clade's name ("5,696 / 8,956"), its tooltip and its click. */
export function cladeSize(label: string, counts: CladeCounts, unit: CountUnit, onOpen?: () => void): CladeSize {
  const d = describeCladeSize(label, counts, unit, Boolean(onOpen))
  return { text: cladeSizeText(counts), ...d, onOpen }
}

interface SummaryRowProps {
  pinned: HeatmapPinned
  columns: HeatmapNameColumn[]
  layout: ReturnType<typeof heatmapLayout>
  tableWidth: number
  visibleIndexes: number[]
  offsetX: number
  unit: CountUnit
  scrolledX: boolean
  onOpenName?: (gene: string) => void
  nameOpens?: boolean
  selectedGene?: string | null
}

/**
 * "All clades", pinned under the header and drawn like the clade rows below it: a tile per gene
 * (or the bar, for one gene) whose colour is the share of the whole scope that has the name.
 */
function SummaryRow({ pinned, columns, layout, tableWidth, visibleIndexes, offsetX, unit, scrolledX, onOpenName, nameOpens, selectedGene }: SummaryRowProps) {
  const { taxonW, rowH, stride, cellW, tileH, gap, radius, showCounts, barW, trackMax, barStacked } = layout
  const single = layout.density === "single"
  const base = Math.max(1, pinned.base)

  const describe = (name: string, t: GeneTotal) =>
    describeTile({ clade: "All clades", gene: name, found: t.found, alias: t.aliasOnly, aliasUnlisted: t.aliasOnlyUnlisted, outsideRows: pinned.outsideRows, base: pinned.base, counts: pinned.counts, unit })

  const tile = (ci: number) => {
    const col = columns[ci]
    const t = pinned.totals[ci]
    if (!col || !t) return null
    const tip = describe(col.name, t)
    const open = onOpenName && (t.found > 0 || t.aliasOnly > 0) ? () => onOpenName(col.name) : undefined
    const style: CSSProperties = { width: cellW, height: tileH, borderRadius: radius, marginTop: gap / 2 }
    let body: JSX.Element
    if (t.found > 0) {
      body = (
        <span
          className={cn("flex h-full w-full items-center justify-center text-[11px] font-semibold", cellTextIsDark(t.found, base) ? "text-foreground/90" : "text-white/95")}
          style={{ background: cellBackground(t.found, base), borderRadius: radius }}
        >
          {showCounts ? formatShare(t.found, base) : null}
        </span>
      )
    } else if (t.aliasOnly > 0) {
      body = <span className="block h-full w-full border-2 border-primary" style={{ borderRadius: radius }} />
    } else {
      body = (
        <span className="flex h-full w-full items-center justify-center">
          <span className="h-1 w-1 rounded-full bg-muted-foreground/45" />
        </span>
      )
    }
    return (
      <div key={col.id} className="shrink-0" style={{ width: stride, height: rowH }}>
        {open ? (
          <button
            type="button"
            onClick={open}
            data-tip-primary={tip.primary}
            data-tip-secondary={tip.secondary}
            aria-label={`${tip.primary}. ${tip.secondary}`}
            aria-pressed={selectedGene == null ? undefined : selectedGene.toLowerCase() === col.name.toLowerCase()}
            className={cn(
              // The ::before adds the pixel or two a 30px tile lacks for a 32px target.
              "relative block before:absolute before:inset-x-0 before:-inset-y-px before:content-[''] hover:ring-2 hover:ring-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selectedGene?.toLowerCase() === col.name.toLowerCase() && "ring-2 ring-inset ring-foreground [&>span]:opacity-90",
            )}
            style={style}
          >
            {body}
          </button>
        ) : (
          <div data-tip-primary={tip.primary} data-tip-secondary={tip.secondary} style={style}>
            {body}
          </div>
        )}
      </div>
    )
  }

  const t0 = pinned.totals[0]
  const gene0 = columns[0]?.name ?? ""

  return (
    <div
      className="sticky z-[15] flex border-b border-border bg-background"
      style={{ top: layout.headerH, width: tableWidth, height: rowH }}
    >
      <div className="sticky left-0 z-10 shrink-0 bg-background">
        <TaxonCell
          nodeId="all"
          label="All clades"
          rank={null}
          depth={0}
          hasKids={false}
          open={false}
          scrolledX={scrolledX}
          taxonW={taxonW}
          rowH={rowH}
          twoLines={layout.showRank}
          hideSize={!layout.showSize}
          size={cladeSize("All clades", pinned.counts, unit, pinned.onOpen)}
          nameOpens={nameOpens}
          summary
        />
      </div>
      {single ? (
        t0 ? (
          <div className="shrink-0 bg-muted/60" style={{ width: barW }}>
            <CladeBarCell
              nodeId="all"
              n={t0.found}
              alias={t0.aliasOnly}
              total={pinned.base}
              maxTotal={pinned.base}
              trackMax={trackMax}
              barW={barW}
              rowH={rowH}
              unit={unit}
              stacked={barStacked}
              label={`All clades · ${gene0}`}
              onOpen={onOpenName && (t0.found > 0 || t0.aliasOnly > 0) ? () => onOpenName(gene0) : undefined}
            />
          </div>
        ) : null
      ) : (
        <div className="relative shrink-0 bg-muted/60" style={{ width: layout.heatW, height: rowH }}>
          <div className="absolute top-0 flex" style={{ left: offsetX }}>
            {visibleIndexes.map(tile)}
          </div>
        </div>
      )}
    </div>
  )
}
