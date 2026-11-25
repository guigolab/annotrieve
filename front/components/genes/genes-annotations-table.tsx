"use client"

import { useCallback, useEffect, useMemo, useRef } from "react"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Loader2,
  Pin,
  PinOff,
} from "lucide-react"

import { useBulkPin } from "@/components/genes/use-bulk-pin"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type {
  AnnotationsSort,
  AnnotationsSortDir,
} from "@/lib/genes/annotations-controls"
import { MAX_PINS } from "@/lib/genes/compare-store"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import type { PipelineRow } from "@/lib/genes/keep"
import { pinKey } from "@/lib/genes/pin-gene"
import {
  useVariableVirtualWindow,
  useVirtualColumns,
} from "@/lib/genes/virtual"
import { cn } from "@/lib/utils"

const ROW_H = 40
const SPECIES_W = 236
const FOUND_W = 132
const RELEASE_W = 92
const LABEL_W = SPECIES_W + FOUND_W + RELEASE_W
const FOUND_TRACK_W = 56
/** Past this many genes the column names are drawn vertically, like the heatmap. */
const ROTATE_ABOVE = 12

/** Column pitch for gene tiles: tight enough for 50 genes, roomy for a handful. */
function geneColumnWidth(count: number): number {
  if (count <= 6) return 64
  if (count <= 12) return 48
  if (count <= 24) return 36
  return 28
}

interface GenesAnnotationsTableProps {
  rows: PipelineRow[]
  geneColumns: ResolvedTerm[]
  termCount: number
  pinnedKeys: Set<string>
  pendingPinKeys: Set<string>
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  onSortColumnClick: (key: AnnotationsSort) => void
  /** Click on a tile: toggle the pin. */
  onPinGeneCell: (
    annotationId: string,
    species: string,
    source: number,
    geneName: string,
  ) => void
  /** Pointer or focus reached a tile: the view decides when to open the preview. */
  onTileEnter: (
    annotationId: string,
    species: string,
    source: number,
    geneName: string,
    anchorEl: HTMLElement,
  ) => void
  onTileLeave: () => void
  /** `${annotationId}\0${geneName}` of the open gene preview, if any. */
  peekKey?: string | null
  onScrollClosePeek?: () => void
  className?: string
}

function SortHeader({
  label,
  sortKey,
  width,
  sort,
  sortDir,
  onClick,
}: {
  label: string
  sortKey: AnnotationsSort
  width: number
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  onClick: (key: AnnotationsSort) => void
}) {
  const active = sort === sortKey
  const Icon = !active ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown
  return (
    <div
      role="columnheader"
      aria-sort={
        active ? (sortDir === "asc" ? "ascending" : "descending") : "none"
      }
      style={{ width }}
      className="shrink-0"
    >
      <button
        type="button"
        className="flex h-full w-full min-w-0 items-center gap-1 overflow-hidden px-3 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={() => onClick(sortKey)}
      >
        <span className="truncate">{label}</span>
        <Icon
          className={cn(
            "h-3 w-3 shrink-0",
            active ? "text-foreground" : "opacity-50",
          )}
          aria-hidden
        />
      </button>
    </div>
  )
}

export function GenesAnnotationsTable({
  rows,
  geneColumns,
  termCount,
  pinnedKeys,
  pendingPinKeys,
  sort,
  sortDir,
  onSortColumnClick,
  onPinGeneCell,
  onTileEnter,
  onTileLeave,
  peekKey = null,
  onScrollClosePeek,
  className,
}: GenesAnnotationsTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => onScrollClosePeek?.()
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => el.removeEventListener("scroll", onScroll)
  }, [onScrollClosePeek])

  const geneColW = geneColumnWidth(geneColumns.length)
  const tileSize = Math.max(14, Math.min(24, geneColW - 8))
  const rotate = geneColumns.length > ROTATE_ABOVE
  const headerH = rotate ? 96 : 44

  const getHeight = useCallback(() => ROW_H, [])
  const annotationRows = useMemo(
    () =>
      rows.filter(
        (r): r is Extract<PipelineRow, { kind: "annotation" }> =>
          r.kind === "annotation",
      ),
    [rows],
  )

  const win = useVariableVirtualWindow(
    scrollRef,
    annotationRows.length,
    getHeight,
    8,
  )
  const colWin = useVirtualColumns(
    scrollRef,
    geneColumns.length,
    geneColW,
    LABEL_W,
    4,
  )
  const bulk = useBulkPin(geneColumns)

  if (!annotationRows.length) {
    return (
      <div
        className={cn(
          "flex flex-1 items-center justify-center text-sm text-muted-foreground",
          className,
        )}
      >
        No annotations match
      </div>
    )
  }

  return (
    <div
      className={cn("relative min-h-0 flex-1", className)}
      role="grid"
      aria-label="Annotations"
    >
      <div
        ref={scrollRef}
        className="h-full overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
      >
        <div
          className="relative"
          style={{
            height: win.totalHeight + headerH,
            width: LABEL_W + colWin.totalWidth,
            minWidth: "100%",
          }}
        >
          <div
            role="row"
            className="sticky top-0 z-20 flex border-b border-border bg-background text-xs font-medium text-muted-foreground"
            style={{ height: headerH }}
          >
            <div
              className="sticky left-0 z-30 flex shrink-0 items-end bg-background"
              style={{ width: LABEL_W, height: headerH }}
            >
              <div className="flex h-10 w-full">
                <SortHeader
                  label="Organism"
                  sortKey="species"
                  width={SPECIES_W}
                  sort={sort}
                  sortDir={sortDir}
                  onClick={onSortColumnClick}
                />
                <SortHeader
                  label="Genes found"
                  sortKey="coverage"
                  width={FOUND_W}
                  sort={sort}
                  sortDir={sortDir}
                  onClick={onSortColumnClick}
                />
                <SortHeader
                  label="Release"
                  sortKey="release"
                  width={RELEASE_W}
                  sort={sort}
                  sortDir={sortDir}
                  onClick={onSortColumnClick}
                />
              </div>
            </div>
            <div
              className="relative flex"
              style={{
                width: colWin.totalWidth,
                paddingLeft: colWin.offsetX,
              }}
            >
              {colWin.visibleIndexes.map((ci) => {
                const col = geneColumns[ci]!
                return (
                  <div
                    key={col.id}
                    role="columnheader"
                    title={col.name}
                    className="flex shrink-0 items-end justify-center pb-1.5 font-mono text-[11px] font-semibold uppercase text-foreground"
                    style={{ width: geneColW }}
                  >
                    <span
                      className={cn(
                        "min-h-0 max-w-full overflow-hidden text-ellipsis leading-none",
                        rotate
                          ? "[writing-mode:vertical-rl] rotate-180 tracking-wide"
                          : "truncate px-0.5",
                      )}
                    >
                      {col.name}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          <div style={{ height: win.offsetY }} />

          {win.visibleIndexes.map((index) => {
            const row = annotationRows[index]!
            const top = win.offsetForIndex(index)
            const { item } = row
            const ann = item.row
            const matchedSet = new Set(ann.matchedTerms)
            const rowBusy = bulk.busy === `row:${ann.annotationId}`
            const fill = termCount > 0 ? (item.k / termCount) * FOUND_TRACK_W : 0

            return (
              <div
                key={ann.annotationId}
                role="row"
                data-ann-id={ann.annotationId}
                className="group/row absolute left-0 flex w-full border-b border-border/40 text-xs hover:bg-muted/40"
                style={{ top: top + headerH, height: ROW_H }}
              >
                <div
                  role="gridcell"
                  className="sticky left-0 z-[5] flex shrink-0 items-center bg-background group-hover/row:bg-muted"
                  style={{ width: LABEL_W }}
                >
                  <div
                    className="relative flex min-w-0 items-center gap-2.5 px-3"
                    style={{ width: SPECIES_W }}
                    title={`${item.speciesLabel} · ${ann.assemblyName ?? ann.annotationId} · ${sourceLabel(ann.source)}`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: sourceColor(ann.source) }}
                      role="img"
                      aria-label={sourceLabel(ann.source)}
                    />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-sm italic">
                        {item.speciesLabel}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {ann.assemblyName ?? ann.annotationId}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(bulk.busy) || item.k === 0}
                      aria-label={`Pin all ${item.k} genes found in ${item.speciesLabel}`}
                      title={`Pin all ${item.k} found here (up to ${MAX_PINS})`}
                      className={cn(
                        "absolute right-1 top-1/2 flex h-6 -translate-y-1/2 items-center gap-1 rounded-md border border-border bg-background px-1.5 text-xs font-medium text-foreground shadow-sm",
                        "hover:border-primary/50 hover:text-primary",
                        "focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                        "disabled:pointer-events-none",
                        rowBusy
                          ? "opacity-100"
                          : "opacity-0 group-hover/row:opacity-100",
                      )}
                      onClick={() => bulk.pinRow(row)}
                    >
                      {rowBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                      ) : (
                        <Pin className="h-3 w-3" aria-hidden />
                      )}
                      Pin {item.k}
                    </button>
                  </div>
                  <div
                    className="flex items-center gap-2 px-3"
                    style={{ width: FOUND_W }}
                    title={`${item.k} of ${termCount} genes found`}
                  >
                    <span
                      className="relative block h-2 shrink-0 overflow-hidden rounded-full bg-muted-foreground/15"
                      style={{ width: FOUND_TRACK_W }}
                      aria-hidden
                    >
                      <span
                        className="absolute inset-y-0 left-0 rounded-full bg-primary"
                        style={{ width: fill }}
                      />
                    </span>
                    <span className="whitespace-nowrap tabular-nums">
                      <span className="font-medium text-foreground">
                        {item.k}
                      </span>
                      <span className="text-muted-foreground"> / {termCount}</span>
                    </span>
                  </div>
                  <span
                    className="truncate px-3 tabular-nums text-muted-foreground"
                    style={{ width: RELEASE_W }}
                  >
                    {formatReleaseDate(ann.releaseDate) ?? "—"}
                  </span>
                </div>
                <div
                  className="relative flex"
                  style={{
                    width: colWin.totalWidth,
                    paddingLeft: colWin.offsetX,
                  }}
                >
                  {colWin.visibleIndexes.map((ci) => {
                    const col = geneColumns[ci]!
                    const present = matchedSet.has(col.termIndex)
                    if (!present) {
                      return (
                        <div
                          key={col.id}
                          role="gridcell"
                          className="flex shrink-0 items-center justify-center"
                          style={{ width: geneColW }}
                          aria-label={`${col.name} absent`}
                        >
                          <span
                            className="block rounded-[4px] bg-muted/60"
                            style={{ width: tileSize, height: tileSize }}
                            aria-hidden
                          />
                        </div>
                      )
                    }
                    const cellKey = pinKey(ann.annotationId, col.name)
                    const cellPinned = pinnedKeys.has(cellKey)
                    const cellPending = pendingPinKeys.has(cellKey)
                    const cellPeeked =
                      peekKey ===
                      `${ann.annotationId}\0${col.name.toLowerCase()}`
                    return (
                      <div
                        key={col.id}
                        role="gridcell"
                        className="flex shrink-0 items-center justify-center"
                        style={{ width: geneColW }}
                      >
                        <button
                          type="button"
                          aria-pressed={cellPinned}
                          aria-label={`${cellPinned ? "Unpin" : "Pin"} ${col.name} in ${item.speciesLabel}`}
                          className={cn(
                            "group/tile flex items-center justify-center rounded-[4px] transition-colors motion-reduce:transition-none",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            cellPinned
                              ? "bg-primary text-primary-foreground"
                              : "bg-primary/70 text-primary-foreground hover:bg-primary",
                            cellPeeked && "ring-2 ring-primary/40",
                          )}
                          style={{ width: tileSize, height: tileSize }}
                          onClick={() =>
                            onPinGeneCell(
                              ann.annotationId,
                              item.speciesLabel,
                              ann.source,
                              col.name,
                            )
                          }
                          onPointerEnter={(e) =>
                            onTileEnter(
                              ann.annotationId,
                              item.speciesLabel,
                              ann.source,
                              col.name,
                              e.currentTarget,
                            )
                          }
                          onFocus={(e) =>
                            onTileEnter(
                              ann.annotationId,
                              item.speciesLabel,
                              ann.source,
                              col.name,
                              e.currentTarget,
                            )
                          }
                          onPointerLeave={onTileLeave}
                          onBlur={onTileLeave}
                        >
                          {cellPending ? (
                            <Loader2
                              className="h-3 w-3 animate-spin"
                              aria-hidden
                            />
                          ) : cellPinned ? (
                            <>
                              <Pin
                                className="h-3 w-3 fill-current group-hover/tile:hidden"
                                aria-hidden
                              />
                              <PinOff
                                className="hidden h-3 w-3 group-hover/tile:block"
                                aria-hidden
                              />
                            </>
                          ) : (
                            <Pin
                              className="h-3 w-3 opacity-0 group-hover/tile:opacity-100"
                              aria-hidden
                            />
                          )}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
