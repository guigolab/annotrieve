"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, Loader2, Pin } from "lucide-react"
import { toast } from "sonner"

import type { ResolvedTerm } from "@/lib/genes/adapter"
import type {
  AnnotationsSort,
  AnnotationsSortDir,
} from "@/lib/genes/annotations-controls"
import {
  MAX_PINS,
  useCompareStore,
  type PinMode,
} from "@/lib/genes/compare-store"
import { annotationsGeneColumnWidth } from "@/lib/genes/heatmap"
import type { PipelineRow } from "@/lib/genes/keep"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import {
  pinKey,
  pinnedKeys as pinnedKeysFn,
  resolveAndPinMany,
} from "@/lib/genes/pin-gene"
import {
  useVariableVirtualWindow,
  useVirtualColumns,
} from "@/lib/genes/virtual"
import { cn } from "@/lib/utils"

const ROW_H = 44
const HEADER_H = 40
const SPECIES_W = 136
const ASSEMBLY_W = 84
const RELEASE_W = 88
const COV_W = 72

interface GenesAnnotationsTableProps {
  rows: PipelineRow[]
  geneColumns: ResolvedTerm[]
  termCount: number
  openAnnotationId: string | null
  pinMode: PinMode
  pinnedKeys: Set<string>
  pinCountByAnnotation: Map<string, number>
  pendingPinKeys: Set<string>
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  onSortColumnClick: (key: AnnotationsSort) => void
  onPinGeneCell: (
    annotationId: string,
    species: string,
    source: number,
    geneName: string,
  ) => void
  onOpenRow: (annotationId: string, species: string, source: number) => void
  onOpenGeneCell: (
    annotationId: string,
    species: string,
    source: number,
    geneName: string,
    anchorEl: HTMLElement,
  ) => void
  onNavigateDrawer: (direction: -1 | 1) => void
  /** `${annotationId}\0${geneName}` of the open gene peek, if any. */
  peekKey?: string | null
  onScrollClosePeek?: () => void
  /** Extra scroll padding (px) so the last row clears the footer stack. */
  bottomInset?: number
  className?: string
}

export function GenesAnnotationsTable({
  rows,
  geneColumns,
  termCount,
  openAnnotationId,
  pinMode,
  pinnedKeys,
  pinCountByAnnotation,
  pendingPinKeys,
  sort,
  sortDir,
  onSortColumnClick,
  onPinGeneCell,
  onOpenRow,
  onOpenGeneCell,
  onNavigateDrawer,
  peekKey = null,
  onScrollClosePeek,
  bottomInset = 0,
  className,
}: GenesAnnotationsTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [headerPinBusyGene, setHeaderPinBusyGene] = useState<string | null>(
    null,
  )

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !onScrollClosePeek) return
    const onScroll = () => onScrollClosePeek()
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => el.removeEventListener("scroll", onScroll)
  }, [onScrollClosePeek])

  const geneColW = annotationsGeneColumnWidth(geneColumns.length)
  const labelW = SPECIES_W + ASSEMBLY_W + RELEASE_W + COV_W

  const getHeight = useCallback(() => ROW_H, [])

  const annotationRows = useMemo(
    () => rows.filter((r) => r.kind === "annotation"),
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
    labelW,
    4,
  )

  const onPinGeneColumn = useCallback(
    async (geneName: string, termIndex: number) => {
      if (headerPinBusyGene) return
      const room = Math.max(
        0,
        MAX_PINS - useCompareStore.getState().pins.length,
      )
      if (room === 0) {
        toast.error(`Pin limit reached (${MAX_PINS})`)
        return
      }
      const already = pinnedKeysFn(useCompareStore.getState().pins)
      const targets = []
      for (const row of annotationRows) {
        if (row.kind !== "annotation") continue
        const { item } = row
        if (!item.row.matchedTerms.includes(termIndex)) continue
        if (already.has(pinKey(item.row.annotationId, geneName))) continue
        targets.push({
          annotationId: item.row.annotationId,
          species: item.speciesLabel,
          source: item.row.source,
          geneNames: [geneName],
        })
      }
      if (!targets.length) {
        toast.message(`Nothing new to pin for ${geneName}`)
        return
      }
      setHeaderPinBusyGene(geneName)
      try {
        // Walk all candidates; keep resolving past failures until `room` pins land.
        const result = await resolveAndPinMany(targets, room)
        if (result.pinned === 0) {
          toast.message(
            result.missing.length
              ? `Nothing pinned · ${result.missing.length} not found`
              : "Nothing pinned (already pinned or not found)",
          )
          return
        }
        if (result.pinned < room && result.missing.length) {
          toast.message(
            `Pinned ${result.pinned} of ${room} · ${result.missing.length} not found`,
          )
        } else if (
          result.truncated ||
          useCompareStore.getState().pins.length >= MAX_PINS
        ) {
          toast.message(`Pinned ${result.pinned}; pin limit is ${MAX_PINS}`)
        } else {
          toast.message(
            `Pinned ${result.pinned} ${geneName} annotation${result.pinned === 1 ? "" : "s"}`,
          )
        }
      } finally {
        setHeaderPinBusyGene(null)
      }
    },
    [headerPinBusyGene, annotationRows],
  )

  // Arrows while drawer open; Esc handled by GenesAnnotationDrawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }
      if (!openAnnotationId) return
      if (e.key === "ArrowDown") {
        e.preventDefault()
        onNavigateDrawer(1)
      } else if (e.key === "ArrowUp") {
        e.preventDefault()
        onNavigateDrawer(-1)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [openAnnotationId, onNavigateDrawer])

  const onRowKeyDown = useCallback(
    (
      e: ReactKeyboardEvent,
      annotationId: string,
      species: string,
      source: number,
    ) => {
      if (e.key === "Enter") {
        e.preventDefault()
        onOpenRow(annotationId, species, source)
      }
    },
    [onOpenRow],
  )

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
        className="h-full overflow-auto overscroll-contain [scrollbar-width:thin]"
      >
        <div
          className="relative"
          style={{
            height: win.totalHeight + HEADER_H + Math.max(0, bottomInset),
            width: labelW + colWin.totalWidth,
            minWidth: "100%",
          }}
        >
          <div
            className="sticky top-0 z-20 flex border-b border-border bg-card text-xs font-medium text-muted-foreground"
            style={{ height: HEADER_H }}
          >
            <div
              className="sticky left-0 z-30 flex shrink-0 border-r border-border bg-card"
              style={{ width: labelW }}
            >
              <button
                type="button"
                className="flex min-w-0 items-center gap-1 overflow-hidden px-2 text-left hover:text-foreground"
                style={{ width: SPECIES_W }}
                aria-sort={
                  sort === "species"
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                onClick={() => onSortColumnClick("species")}
              >
                <span className="truncate">Organisms</span>
                {sort === "species" ? (
                  sortDir === "asc" ? (
                    <ArrowUp className="h-3 w-3 shrink-0 text-foreground" aria-hidden />
                  ) : (
                    <ArrowDown className="h-3 w-3 shrink-0 text-foreground" aria-hidden />
                  )
                ) : (
                  <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" aria-hidden />
                )}
              </button>
              <div className="flex items-center px-2" style={{ width: ASSEMBLY_W }}>
                Assembly
              </div>
              <button
                type="button"
                className="flex min-w-0 items-center gap-1 overflow-hidden px-2 text-left hover:text-foreground"
                style={{ width: RELEASE_W }}
                aria-sort={
                  sort === "release"
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                onClick={() => onSortColumnClick("release")}
              >
                <span className="truncate">Release</span>
                {sort === "release" ? (
                  sortDir === "asc" ? (
                    <ArrowUp className="h-3 w-3 shrink-0 text-foreground" aria-hidden />
                  ) : (
                    <ArrowDown className="h-3 w-3 shrink-0 text-foreground" aria-hidden />
                  )
                ) : (
                  <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" aria-hidden />
                )}
              </button>
              <button
                type="button"
                className="flex min-w-0 items-center gap-1 overflow-hidden px-2 text-left hover:text-foreground"
                style={{ width: COV_W }}
                aria-sort={
                  sort === "coverage"
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                onClick={() => onSortColumnClick("coverage")}
              >
                <span className="truncate">Genes</span>
                {sort === "coverage" ? (
                  sortDir === "asc" ? (
                    <ArrowUp className="h-3 w-3 shrink-0 text-foreground" aria-hidden />
                  ) : (
                    <ArrowDown className="h-3 w-3 shrink-0 text-foreground" aria-hidden />
                  )
                ) : (
                  <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" aria-hidden />
                )}
              </button>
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
                const busy = headerPinBusyGene === col.name
                return (
                  <button
                    key={col.id}
                    type="button"
                    title={`Pin ${col.name} from top (up to ${MAX_PINS})`}
                    aria-label={`Pin ${col.name} from top (up to ${MAX_PINS})`}
                    disabled={Boolean(headerPinBusyGene)}
                    className={cn(
                      "flex shrink-0 items-center justify-center gap-0.5 px-0.5 text-xs font-medium",
                      "text-muted-foreground hover:bg-primary/10 hover:text-primary",
                      "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      "disabled:pointer-events-none disabled:opacity-60",
                      busy && "text-primary",
                    )}
                    style={{ width: geneColW }}
                    onClick={() => {
                      void onPinGeneColumn(col.name, col.termIndex)
                    }}
                  >
                    {busy ? (
                      <Loader2
                        className="h-3 w-3 shrink-0 animate-spin"
                        aria-hidden
                      />
                    ) : (
                      <Pin
                        className="h-3 w-3 shrink-0 opacity-50"
                        aria-hidden
                      />
                    )}
                    <span className="block min-w-0 truncate text-center">
                      {col.name}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div style={{ height: win.offsetY }} />

          {win.visibleIndexes.map((index) => {
            const row = annotationRows[index]!
            if (row.kind !== "annotation") return null
            const top = win.offsetForIndex(index)
            const { item } = row
            const ann = item.row
            const matchedSet = new Set(ann.matchedTerms)
            const isOpen = openAnnotationId === ann.annotationId
            const rowPinCount = pinCountByAnnotation.get(ann.annotationId) ?? 0
            const rowPinned = rowPinCount > 0

            return (
              <div
                key={ann.annotationId}
                role="row"
                tabIndex={0}
                data-ann-id={ann.annotationId}
                className={cn(
                  "absolute left-0 flex w-full border-b border-border/50 text-xs outline-none hover:bg-muted/30 focus-visible:bg-muted/40 focus-visible:ring-1 focus-visible:ring-ring",
                  isOpen && "bg-primary/10",
                )}
                style={{ top: top + HEADER_H, height: ROW_H }}
                onKeyDown={(e) =>
                  onRowKeyDown(
                    e,
                    ann.annotationId,
                    item.speciesLabel,
                    ann.source,
                  )
                }
              >
                {rowPinned ? (
                  <span
                    className="absolute bottom-0 left-0 top-0 z-10 w-0.5 bg-primary"
                    aria-hidden
                  />
                ) : null}
                <div
                  className="sticky left-0 z-[5] flex shrink-0 border-r border-border/50 bg-card"
                  style={{ width: labelW }}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center text-left"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("input,button"))
                        return
                      onOpenRow(
                        ann.annotationId,
                        item.speciesLabel,
                        ann.source,
                      )
                    }}
                  >
                    <span
                      className="flex min-w-0 items-center gap-1.5 truncate px-2 italic"
                      style={{ width: SPECIES_W }}
                      title={item.speciesLabel}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: sourceColor(ann.source) }}
                        title={sourceLabel(ann.source)}
                        aria-label={sourceLabel(ann.source)}
                      />
                      <span className="truncate">{item.speciesLabel}</span>
                      {rowPinned ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 tabular-nums text-[10px] font-medium not-italic text-primary"
                          title={`${rowPinCount} pinned`}
                        >
                          <Pin className="h-2.5 w-2.5 fill-current" aria-hidden />
                          {rowPinCount}
                        </span>
                      ) : null}
                    </span>
                    <span
                      className="truncate px-2 text-muted-foreground"
                      style={{ width: ASSEMBLY_W }}
                      title={ann.assemblyName ?? ann.annotationId}
                    >
                      {ann.assemblyName ?? ann.annotationId}
                    </span>
                    <span
                      className="truncate px-2 tabular-nums text-muted-foreground"
                      style={{ width: RELEASE_W }}
                    >
                      {formatReleaseDate(ann.releaseDate) ?? "—"}
                    </span>
                    <span
                      className="px-2 tabular-nums text-muted-foreground"
                      style={{ width: COV_W }}
                    >
                      {item.k}/{termCount}
                    </span>
                  </button>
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
                          className="flex shrink-0 items-center justify-center"
                          style={{ width: geneColW }}
                          aria-label={`${col.name} absent`}
                        >
                          <span
                            className="block h-px w-3 rounded-full bg-muted-foreground/30"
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
                    const pinLabel = cellPinned
                      ? `Unpin ${col.name} in ${item.speciesLabel}`
                      : `Pin ${col.name} in ${item.speciesLabel}`
                    return (
                      <button
                        key={col.id}
                        type="button"
                        className={cn(
                          "group flex shrink-0 items-center justify-center rounded-sm",
                          "hover:bg-primary/10",
                          "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                          cellPeeked && "bg-primary/15 ring-1 ring-primary/40",
                          cellPinned && "bg-primary/10",
                        )}
                        style={{ width: geneColW }}
                        aria-label={
                          pinMode === "pin"
                            ? pinLabel
                            : `View ${col.name} details in ${item.speciesLabel}`
                        }
                        aria-pressed={
                          pinMode === "pin" ? cellPinned : undefined
                        }
                        aria-expanded={
                          pinMode === "inspect" ? cellPeeked : undefined
                        }
                        title={
                          pinMode === "pin"
                            ? pinLabel
                            : `${col.name} — view gene details`
                        }
                        onClick={(e) => {
                          e.stopPropagation()
                          if (pinMode === "pin") {
                            onPinGeneCell(
                              ann.annotationId,
                              item.speciesLabel,
                              ann.source,
                              col.name,
                            )
                            return
                          }
                          onOpenGeneCell(
                            ann.annotationId,
                            item.speciesLabel,
                            ann.source,
                            col.name,
                            e.currentTarget,
                          )
                        }}
                      >
                        {cellPending ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-primary"
                            aria-hidden
                          />
                        ) : cellPinned ? (
                          <Pin
                            className="h-3.5 w-3.5 fill-current text-primary"
                            aria-hidden
                          />
                        ) : pinMode === "pin" ? (
                          <>
                            <span
                              className="block h-2.5 w-2.5 rounded-full bg-primary group-hover:hidden"
                              aria-hidden
                            />
                            <Pin
                              className="hidden h-3.5 w-3.5 text-primary group-hover:block"
                              aria-hidden
                            />
                          </>
                        ) : (
                          <span
                            className="block h-2.5 w-2.5 rounded-full bg-primary"
                            aria-hidden
                          />
                        )}
                      </button>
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
