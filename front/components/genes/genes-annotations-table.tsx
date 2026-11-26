"use client"

import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Download, Loader2 } from "lucide-react"

import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { LocusRow } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsSort, AnnotationsSortDir } from "@/lib/genes/annotations-controls"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import type { PipelineRow, ScoredAnnotation } from "@/lib/genes/keep"
import { formatBp } from "@/lib/genes/lengths"
import { pinKey } from "@/lib/genes/pin-gene"
import { useVariableVirtualWindow, useVirtualColumns } from "@/lib/genes/virtual"
import type { OneGenePoint } from "@/lib/hooks/use-one-gene-columns"
import { GeneGlyph } from "@/components/genes/genes-glyph"
import { cn } from "@/lib/utils"

type AnnotationRow = Extract<PipelineRow, { kind: "annotation" }>

const ROW_H = 40
const CHECK_W = 36
const SOURCE_W = 76
const RELEASE_W = 84
const FOUND_W = 80
/** Past this many gene columns the tiles give way to a "28/30 · missing …" summary. */
export const TILE_COLUMNS_MAX = 12

/** Gene columns: one gene gets locus columns, up to 12 get tiles, more get a text summary. */
export type GeneColumnsMode = "one" | "tiles" | "text"

export function geneColumnsMode(count: number): GeneColumnsMode {
  if (count <= 1) return "one"
  if (count <= TILE_COLUMNS_MAX) return "tiles"
  return "text"
}

/** Column pitch for gene tiles: roomy for a handful, tight at twelve. */
function tileColumnWidth(count: number): number {
  if (count <= 4) return 64
  if (count <= 8) return 48
  return 40
}

const ONE_GENE_COLS: { key: string; label: string; width: number; hideWithPanel?: boolean }[] = [
  { key: "locus", label: "Locus", width: 236 },
  { key: "strand", label: "Strand", width: 60, hideWithPanel: true },
  { key: "length", label: "Length", width: 88 },
  { key: "biotype", label: "Biotype", width: 132, hideWithPanel: true },
  { key: "copies", label: "Copies", width: 64, hideWithPanel: true },
  { key: "via", label: "Via", width: 84 },
  { key: "gff", label: "GFF", width: 56 },
]

/** Width of the summary column when the set has more than 12 genes. */
const TEXT_SUMMARY_W = 360

/**
 * The table's widths for a set size, and whether the side panel makes it drop the columns the
 * panel repeats (`lean`). The view uses the same numbers to decide where the panel goes.
 */
export function annotationsTableLayout(opts: { geneCount: number; narrow: boolean; lean: boolean }) {
  const mode = geneColumnsMode(opts.geneCount)
  const showFound = !(opts.lean && mode === "tiles")
  const speciesW = opts.narrow ? 140 : 236
  const identityW = CHECK_W + speciesW + (opts.narrow ? 0 : SOURCE_W + RELEASE_W) + (showFound ? FOUND_W : 0)
  const oneCols = ONE_GENE_COLS.filter((c) => !(opts.lean && c.hideWithPanel))
  const tileW = tileColumnWidth(opts.geneCount)
  const geneAreaW =
    mode === "one"
      ? oneCols.reduce((sum, c) => sum + c.width, 0)
      : mode === "tiles"
        ? opts.geneCount * tileW
        : TEXT_SUMMARY_W
  return { mode, showFound, speciesW, identityW, oneCols, tileW, geneAreaW, width: identityW + geneAreaW }
}

export interface RowSelection {
  /** Whether every gene of the row (in scope) is selected, some, or none. */
  state: "all" | "some" | "none"
  /** Genes the row checkbox would add or remove. */
  count: number
}

export interface GeneColumnSelection {
  state: "all" | "some" | "none"
  /** Rows of the list that have the gene. */
  rows: number
  /** What a click adds, given the room left in the selection. */
  adds: number
}

interface GenesAnnotationsTableProps {
  rows: PipelineRow[]
  geneColumns: ResolvedTerm[]
  termCount: number
  pinnedKeys: Set<string>
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  onSortColumnClick: (key: AnnotationsSort) => void
  /** One-gene layout: sort by length (local to the list). */
  lengthSort: "asc" | "desc" | null
  onLengthSortClick: () => void
  /** Open the side panel on this row, focused on `gene` (or the row's first gene). */
  onOpenRow: (item: ScoredAnnotation, gene: string | null) => void
  /** The row whose panel is open. */
  openId: string | null
  rowSelection: (item: ScoredAnnotation) => RowSelection
  onToggleRow: (item: ScoredAnnotation) => void
  geneSelection: (term: ResolvedTerm) => GeneColumnSelection
  onToggleGene: (term: ResolvedTerm) => void
  /** Rows whose row checkbox is resolving genes. */
  busyRows: Set<string>
  points: Map<string, OneGenePoint> | null
  loci: Map<string, LocusRow[]> | null
  lociFetching: boolean
  /** Loci of the rows in view failed to load: offer a retry in their cells. */
  onRetryLoci?: (() => void) | null
  /** One-gene layout: the annotation ids currently on screen (loci are fetched for them). */
  onVisibleIdsChange?: (ids: string[]) => void
  /** The side panel is open: drop the columns it repeats. */
  panelOpen: boolean
  /** Narrow screen: a 140 px identity column with source and release under the name. */
  narrow: boolean
  className?: string
}

function SortHeader({
  label,
  active,
  dir,
  width,
  onClick,
}: {
  label: string
  active: boolean
  dir: "asc" | "desc"
  width: number
  onClick: () => void
}) {
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown
  return (
    <div
      role="columnheader"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      style={{ width }}
      className="shrink-0"
    >
      <button
        type="button"
        className="flex h-full w-full min-w-0 items-center gap-1 overflow-hidden px-2 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={onClick}
      >
        <span className="truncate">{label}</span>
        <Icon className={cn("h-3 w-3 shrink-0", active ? "text-foreground" : "opacity-50")} aria-hidden />
      </button>
    </div>
  )
}

function SelectBox({
  state,
  label,
  onToggle,
  busy,
}: {
  state: "all" | "some" | "none"
  label: string
  onToggle: () => void
  busy?: boolean
}) {
  if (busy) {
    return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Adding to the selection" />
  }
  return (
    <Checkbox
      checked={state === "all" ? true : state === "some" ? "indeterminate" : false}
      onCheckedChange={onToggle}
      aria-label={label}
      title={label}
    />
  )
}

export function GenesAnnotationsTable({
  rows,
  geneColumns,
  termCount,
  pinnedKeys,
  sort,
  sortDir,
  onSortColumnClick,
  lengthSort,
  onLengthSortClick,
  onOpenRow,
  openId,
  rowSelection,
  onToggleRow,
  geneSelection,
  onToggleGene,
  busyRows,
  points,
  loci,
  lociFetching,
  onRetryLoci = null,
  onVisibleIdsChange,
  panelOpen,
  narrow,
  className,
}: GenesAnnotationsTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const { mode, showFound, speciesW, identityW, oneCols, tileW, geneAreaW } = useMemo(
    () => annotationsTableLayout({ geneCount: geneColumns.length, narrow, lean: panelOpen }),
    [geneColumns.length, narrow, panelOpen],
  )
  const tileSize = Math.max(16, Math.min(26, tileW - 14))
  const headerH = mode === "tiles" && geneColumns.length > 8 ? 84 : 44

  const getHeight = useCallback(() => ROW_H, [])
  const annotationRows = useMemo(
    () => rows.filter((r): r is AnnotationRow => r.kind === "annotation"),
    [rows],
  )

  const win = useVariableVirtualWindow(scrollRef, annotationRows.length, getHeight, 8)
  const colWin = useVirtualColumns(
    scrollRef,
    mode === "tiles" ? geneColumns.length : 0,
    tileW,
    identityW,
    4,
  )

  // One-gene layout: tell the view which annotations are on screen, for their loci.
  const visibleKey = win.visibleIndexes.map((i) => annotationRows[i]?.item.row.annotationId).join(",")
  useEffect(() => {
    if (mode !== "one" || !onVisibleIdsChange) return
    onVisibleIdsChange(visibleKey ? visibleKey.split(",") : [])
  }, [mode, onVisibleIdsChange, visibleKey])

  if (!annotationRows.length) {
    return (
      <div className={cn("flex flex-1 items-center justify-center text-sm text-muted-foreground", className)}>
        No annotations match
      </div>
    )
  }

  const gene = geneColumns[0]
  const sortActive = (key: AnnotationsSort) => sort === key && !lengthSort

  const headerCells: ReactNode =
    mode === "one" ? (
      oneCols.map((c) =>
        c.key === "length" ? (
          <SortHeader
            key={c.key}
            label="Length"
            width={c.width}
            active={lengthSort != null}
            dir={lengthSort ?? "desc"}
            onClick={onLengthSortClick}
          />
        ) : (
          <div key={c.key} role="columnheader" className="flex shrink-0 items-center px-2" style={{ width: c.width }}>
            {c.label}
          </div>
        ),
      )
    ) : mode === "tiles" ? (
      <div className="relative flex" style={{ width: colWin.totalWidth, paddingLeft: colWin.offsetX }}>
        {colWin.visibleIndexes.map((ci) => {
          const col = geneColumns[ci]!
          const sel = geneSelection(col)
          const rotate = geneColumns.length > 8
          const label =
            sel.state === "all"
              ? `Remove ${col.name} of the ${sel.rows} listed rows from the selection`
              : `Select ${col.name} in the ${sel.rows} listed rows${sel.adds < sel.rows ? ` (adds ${sel.adds}; the selection holds 40)` : ""}`
          return (
            <div
              key={col.id}
              role="columnheader"
              className="flex shrink-0 flex-col items-center justify-end gap-1 pb-1.5 font-mono text-[11px] font-semibold uppercase text-foreground"
              style={{ width: tileW }}
            >
              <span
                className={cn(
                  "min-h-0 max-w-full overflow-hidden text-ellipsis leading-none",
                  rotate ? "[writing-mode:vertical-rl] rotate-180 tracking-wide" : "truncate px-0.5",
                )}
                title={col.name}
              >
                {col.name}
              </span>
              <SelectBox state={sel.state} label={label} onToggle={() => onToggleGene(col)} />
            </div>
          )
        })}
      </div>
    ) : (
      <div role="columnheader" className="flex shrink-0 items-center gap-2 px-2" style={{ width: geneAreaW }}>
        <span>Genes of the set</span>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Select gene <ChevronDown className="h-3 w-3" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="max-h-[min(60vh,28rem)] w-72 overflow-y-auto p-1.5">
            <p className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground">
              Tick a gene to take it from every listed annotation that has it.
            </p>
            <ul>
              {geneColumns.map((col) => {
                const sel = geneSelection(col)
                return (
                  <li key={col.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-xs hover:bg-muted">
                      <SelectBox
                        state={sel.state}
                        label={`${sel.state === "all" ? "Remove" : "Select"} ${col.name} in the ${sel.rows} listed rows`}
                        onToggle={() => onToggleGene(col)}
                      />
                      <span className="font-mono font-semibold uppercase">{col.name}</span>
                      <span className="ml-auto tabular-nums text-muted-foreground">
                        {sel.state === "all" ? `${sel.rows} selected` : `${sel.rows} rows${sel.adds < sel.rows ? ` · adds ${sel.adds}` : ""}`}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </PopoverContent>
        </Popover>
      </div>
    )

  return (
    <div className={cn("relative min-h-0 flex-1", className)} role="grid" aria-label="Annotations" aria-rowcount={annotationRows.length}>
      <div
        ref={scrollRef}
        className="h-full overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
      >
        <div
          className="relative"
          style={{ height: win.totalHeight + headerH, width: identityW + geneAreaW, minWidth: "100%" }}
        >
          <div
            role="row"
            className="sticky top-0 z-20 flex border-b border-border bg-background text-xs font-medium text-muted-foreground"
            style={{ height: headerH }}
          >
            <div className="sticky left-0 z-30 flex shrink-0 items-end bg-background" style={{ width: identityW, height: headerH }}>
              <div className="flex h-10 w-full">
                <div className="flex shrink-0 items-center justify-center" style={{ width: CHECK_W }} />
                <SortHeader
                  label="Organism"
                  width={speciesW}
                  active={sortActive("species")}
                  dir={sortDir}
                  onClick={() => onSortColumnClick("species")}
                />
                {!narrow ? (
                  <>
                    <div className="flex shrink-0 items-center px-2" style={{ width: SOURCE_W }}>
                      Source
                    </div>
                    <SortHeader
                      label="Released"
                      width={RELEASE_W}
                      active={sortActive("release")}
                      dir={sortDir}
                      onClick={() => onSortColumnClick("release")}
                    />
                  </>
                ) : null}
                {showFound ? (
                  <SortHeader
                    label="Found"
                    width={FOUND_W}
                    active={sortActive("coverage")}
                    dir={sortDir}
                    onClick={() => onSortColumnClick("coverage")}
                  />
                ) : null}
              </div>
            </div>
            <div className="flex items-end" style={{ height: headerH }}>
              <div className="flex h-full items-end">{headerCells}</div>
            </div>
          </div>

          <div style={{ height: win.offsetY }} />

          {win.visibleIndexes.map((index) => {
            const row = annotationRows[index]!
            const top = win.offsetForIndex(index)
            const { item } = row
            const ann = item.row
            const matched = new Set(ann.matchedTerms)
            const aliasOnly = new Set((ann.aliasTerms ?? []).filter((t) => !matched.has(t)))
            const aliasCount = geneColumns.filter((c) => aliasOnly.has(c.termIndex)).length
            const sel = rowSelection(item)
            const open = openId === ann.annotationId
            const release = formatReleaseDate(ann.releaseDate) ?? "—"
            const firstGene =
              geneColumns.find((c) => matched.has(c.termIndex))?.name ??
              geneColumns.find((c) => aliasOnly.has(c.termIndex))?.name ??
              null

            return (
              <div
                key={ann.annotationId}
                role="row"
                aria-rowindex={index + 1}
                aria-selected={open}
                data-ann-id={ann.annotationId}
                className={cn(
                  "group/row absolute left-0 flex w-full border-b border-border/40 text-xs hover:bg-muted/40",
                  open && "bg-primary/5",
                )}
                style={{ top: top + headerH, height: ROW_H }}
              >
                <div
                  className={cn(
                    "sticky left-0 z-[5] flex shrink-0 items-center bg-background group-hover/row:bg-muted",
                    open && "bg-primary/5",
                  )}
                  style={{ width: identityW }}
                >
                  <div role="gridcell" className="flex shrink-0 items-center justify-center" style={{ width: CHECK_W }}>
                    <SelectBox
                      state={sel.state}
                      busy={busyRows.has(ann.annotationId)}
                      label={
                        sel.state === "all"
                          ? `Remove the genes of ${item.speciesLabel} from the selection`
                          : `Select the ${sel.count} gene${sel.count === 1 ? "" : "s"} of ${item.speciesLabel}`
                      }
                      onToggle={() => onToggleRow(item)}
                    />
                  </div>
                  <button
                    type="button"
                    role="gridcell"
                    onClick={() => onOpenRow(item, firstGene)}
                    className="flex h-full min-w-0 items-center gap-2 px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    style={{ width: speciesW }}
                    title={`${item.speciesLabel} · ${ann.assemblyName ?? ann.annotationId}${ann.assemblyAccession ? ` · ${ann.assemblyAccession}` : ""}`}
                  >
                    {narrow ? null : (
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden />
                    )}
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-sm italic">{item.speciesLabel}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {narrow ? (
                          <>
                            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden />
                            {sourceLabel(ann.source)} · {release}
                          </>
                        ) : (
                          ann.assemblyName ?? ann.annotationId
                        )}
                      </span>
                    </span>
                  </button>
                  {!narrow ? (
                    <>
                      <span role="gridcell" className="truncate px-2 text-muted-foreground" style={{ width: SOURCE_W }}>
                        {sourceLabel(ann.source)}
                      </span>
                      <span role="gridcell" className="truncate px-2 tabular-nums text-muted-foreground" style={{ width: RELEASE_W }}>
                        {release}
                      </span>
                    </>
                  ) : null}
                  {showFound ? (
                    <span
                      role="gridcell"
                      className="truncate px-2 tabular-nums"
                      style={{ width: FOUND_W }}
                      title={`${item.k} of ${termCount} found as a gene symbol${aliasCount ? `; ${aliasCount} more only as an alias` : ""}`}
                    >
                      <span className="font-medium text-foreground">{item.k}</span>
                      <span className="text-muted-foreground">/{termCount}</span>
                      {aliasCount ? <span className="text-muted-foreground"> +{aliasCount}</span> : null}
                    </span>
                  ) : null}
                </div>

                {mode === "one" && gene ? (
                  <OneGeneCells
                    cols={oneCols}
                    gene={gene}
                    point={points?.get(ann.annotationId) ?? null}
                    pointsLoading={points == null}
                    loci={loci?.get(ann.annotationId) ?? null}
                    lociFetching={lociFetching}
                    onRetry={onRetryLoci}
                    found={matched.has(gene.termIndex)}
                    alias={aliasOnly.has(gene.termIndex)}
                    onOpen={() => onOpenRow(item, gene.name)}
                  />
                ) : mode === "tiles" ? (
                  <div className="relative flex" style={{ width: colWin.totalWidth, paddingLeft: colWin.offsetX }}>
                    {colWin.visibleIndexes.map((ci) => {
                      const col = geneColumns[ci]!
                      const isFound = matched.has(col.termIndex)
                      const isAlias = !isFound && aliasOnly.has(col.termIndex)
                      const selected = pinnedKeys.has(pinKey(ann.annotationId, col.name))
                      return (
                        <div key={col.id} role="gridcell" className="flex shrink-0 items-center justify-center" style={{ width: tileW }}>
                          {isFound || isAlias ? (
                            <button
                              type="button"
                              onClick={() => onOpenRow(item, col.name)}
                              title={`${col.name} · ${isFound ? "found as a gene symbol" : "alias only"}${selected ? " · selected" : ""} · click for details`}
                              aria-label={`${col.name} in ${item.speciesLabel}: ${isFound ? "found as a gene symbol" : "alias only"}${selected ? ", selected" : ""}. Open details`}
                              className={cn(
                                "relative rounded-[4px] transition-colors motion-reduce:transition-none",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                                isFound ? "bg-primary/75 hover:bg-primary" : "border-2 border-primary hover:bg-primary/15",
                                selected && "ring-2 ring-foreground ring-offset-1 ring-offset-background",
                              )}
                              style={{ width: tileSize, height: tileSize }}
                            />
                          ) : (
                            <span className="h-1 w-1 rounded-full bg-muted-foreground/45" aria-label={`${col.name} not found`} />
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <TextSummary
                    width={geneAreaW}
                    columns={geneColumns}
                    matched={matched}
                    aliasOnly={aliasOnly}
                    onOpen={() => onOpenRow(item, firstGene)}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** 13+ genes: "28/30 · missing PAX6, NANOG", with the alias-only names named too. */
function TextSummary({
  width,
  columns,
  matched,
  aliasOnly,
  onOpen,
}: {
  width: number
  columns: ResolvedTerm[]
  matched: Set<number>
  aliasOnly: Set<number>
  onOpen: () => void
}) {
  const missing = columns.filter((c) => !matched.has(c.termIndex) && !aliasOnly.has(c.termIndex)).map((c) => c.name)
  const alias = columns.filter((c) => aliasOnly.has(c.termIndex)).map((c) => c.name)
  const found = columns.length - missing.length - alias.length
  const parts = [
    missing.length ? `missing ${missing.join(", ")}` : "all found",
    alias.length ? `alias only ${alias.join(", ")}` : null,
  ].filter(Boolean)
  const pct = columns.length ? found / columns.length : 0
  return (
    <button
      type="button"
      role="gridcell"
      onClick={onOpen}
      className="flex h-full min-w-0 items-center gap-2 px-2 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      style={{ width }}
      title={parts.join(" · ")}
    >
      <span className="relative block h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${Math.round(pct * 100)}%` }} />
      </span>
      <span className="shrink-0 tabular-nums text-foreground">
        {found}/{columns.length}
      </span>
      <span className="min-w-0 truncate text-muted-foreground">· {parts.join(" · ")}</span>
    </button>
  )
}

/** One gene: locus, strand, length, biotype, copies, via and the GFF slice, in columns. */
function OneGeneCells({
  cols,
  gene,
  point,
  pointsLoading,
  loci,
  lociFetching,
  onRetry,
  found,
  alias,
  onOpen,
}: {
  cols: typeof ONE_GENE_COLS
  gene: ResolvedTerm
  point: OneGenePoint | null
  pointsLoading: boolean
  loci: LocusRow[] | null
  lociFetching: boolean
  onRetry: (() => void) | null
  found: boolean
  alias: boolean
  onOpen: () => void
}) {
  const first = loci?.[0] ?? null
  const more = (loci?.length ?? 0) - 1
  const skeleton = <span className="block h-2.5 w-16 animate-pulse rounded bg-muted" aria-hidden />
  const via = point ? point.via : alias && !found ? 1 : found ? 0 : null
  const cell = (key: string): ReactNode => {
    switch (key) {
      case "locus":
        return first ? (
          <button
            type="button"
            onClick={onOpen}
            className="min-w-0 truncate rounded-sm text-left font-mono tabular-nums hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`${first.seqid}:${first.start.toLocaleString()}–${first.end.toLocaleString()}${more > 0 ? ` and ${more} more` : ""} · details`}
          >
            {first.seqid}:{first.start.toLocaleString()}–{first.end.toLocaleString()}
            {more > 0 ? <span className="text-muted-foreground"> +{more}</span> : null}
          </button>
        ) : lociFetching ? (
          skeleton
        ) : onRetry ? (
          <span className="text-muted-foreground">
            —{" "}·{" "}
            <button type="button" onClick={onRetry} className="text-primary underline-offset-2 hover:underline">
              retry
            </button>
          </span>
        ) : (
          <button type="button" onClick={onOpen} className="text-muted-foreground hover:text-foreground">
            details
          </button>
        )
      case "strand":
        return first ? <span className="tabular-nums">{first.strand}</span> : lociFetching ? skeleton : "—"
      case "length":
        return point ? (
          <span className="tabular-nums">{formatBp(point.length)}</span>
        ) : pointsLoading ? (
          skeleton
        ) : (
          "—"
        )
      case "biotype":
        return first ? <span className="truncate">{first.biotype ?? first.feature_type ?? "—"}</span> : lociFetching ? skeleton : "—"
      case "copies":
        return point ? (
          <span className={cn("tabular-nums", point.copies > 1 && "font-medium text-foreground")}>
            {point.copies}
            {point.copies > 1 ? " ⁺" : ""}
          </span>
        ) : pointsLoading ? (
          skeleton
        ) : (
          "—"
        )
      case "via":
        return via == null ? (
          "—"
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <GeneGlyph kind={via === 1 ? "alias" : "found"} />
            {via === 1 ? "alias" : "symbol"}
          </span>
        )
      case "gff":
        return first ? (
          <a
            href={first.gff_url}
            className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
            title={`GFF lines of ${gene.name} at this locus`}
            aria-label={`Download the GFF slice of ${gene.name}`}
          >
            <Download className="h-3.5 w-3.5" />
          </a>
        ) : lociFetching ? (
          skeleton
        ) : (
          "—"
        )
      default:
        return null
    }
  }
  return (
    <div className="flex">
      {cols.map((c) => (
        <div
          key={c.key}
          role="gridcell"
          className="flex h-full shrink-0 items-center overflow-hidden px-2 text-muted-foreground"
          style={{ width: c.width, height: ROW_H }}
        >
          {cell(c.key)}
        </div>
      ))}
    </div>
  )
}
