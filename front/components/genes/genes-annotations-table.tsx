"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, FileText } from "lucide-react"

import { GenesSequencesButton } from "@/components/genes/genes-sequences-drawer"
import { GeneGlyph } from "@/components/genes/genes-glyph"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsSort, AnnotationsSortDir } from "@/lib/genes/annotations-controls"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import { formatBp } from "@/lib/genes/lengths"
import { buildQueryBody } from "@/lib/genes/sequences-download"
import type { DisplayRow } from "@/lib/genes/species-rows"
import { useVariableVirtualWindow } from "@/lib/genes/virtual"
import type { OneGenePoint } from "@/lib/hooks/use-one-gene-columns"
import { cn } from "@/lib/utils"
import { HIT_AREA, HIT_AREA_CHIP } from "@/lib/genes/hit-area"
import { nextRowIndex } from "@/lib/genes/row-keys"
import { CHECK_W, CHIP_MAX_CH, FASTA_W, listLayout, MIN_W, RELEASE_W, SOURCE_W } from "@/lib/genes/annotations-layout"
import { useTextScale } from "@/lib/hooks/use-text-scale"

/** Sizes are for 16px text; the list multiplies them by the reader's text size (`u`), so large text is not clipped. */
const ROW_H = 48
const GENES_W = 280
const LENGTH_W = 224
/** Up to this many genes get one square each; more fall back to the "k of N" count and a bar. */
const MAX_SQUARES = 8

interface GenesAnnotationsTableProps {
  rows: DisplayRow[]
  /** The gene set, in the order typed: the "Your genes" squares follow it. */
  geneColumns: ResolvedTerm[]
  /** One gene: its length and copies instead of the squares. */
  oneGene: boolean
  points: Map<string, OneGenePoint> | null
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  onSortColumnClick: (key: AnnotationsSort) => void
  lengthSort: "asc" | "desc" | null
  onLengthSortClick: () => void
  /** Open (or, on the open row, close) the annotation banner. */
  onOpenRow: (item: ScoredAnnotation) => void
  /** Open the annotation's details sheet. */
  onDetails: (item: ScoredAnnotation) => void
  /** The annotation the banner is open on. */
  activeId: string | null
  /** Room the banner takes over the bottom of the list. */
  bottomInset: number
  /** Show or hide a species' other annotations. */
  onToggleSpecies: (speciesId: number) => void
  onShowAllOthers: (speciesId: number) => void
  /** Ticked annotation ids: the rows "Get sequences" can narrow to. */
  selected: ReadonlySet<string>
  /** Annotations with only some of their genes in Compare: their box is partly filled. */
  partial: ReadonlySet<string>
  onToggleRow: (annotationId: string) => void
  /** The header box: every listed annotation ticked, some, or none. */
  allChecked: boolean | "indeterminate"
  onToggleAll: () => void
  /** A card is docked beside the list: drop the columns that no longer fit (the card shows them). */
  compact?: boolean
  className?: string
}

function SortHeader({
  label,
  active,
  dir,
  width,
  onClick,
  className,
  ariaLabel,
}: {
  label: string
  active: boolean
  dir: "asc" | "desc"
  width?: number
  onClick: () => void
  className?: string
  ariaLabel?: string
}) {
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown
  return (
    <div
      role="columnheader"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      style={width ? { width } : undefined}
      className={cn("shrink-0", className)}
    >
      <button
        type="button"
        className="flex h-full w-full min-w-0 items-center gap-1 overflow-hidden px-2 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={onClick}
        aria-label={ariaLabel}
        title={ariaLabel}
      >
        <span className="truncate">{label}</span>
        <Icon className={cn("h-3 w-3 shrink-0", active ? "text-foreground" : "opacity-40")} aria-hidden />
      </button>
    </div>
  )
}

/** Which of the set an annotation has: ■ found, ▢ alias only, · not found. */
function GenesCell({ item, geneColumns, maxSquares, chips }: { item: ScoredAnnotation; geneColumns: ResolvedTerm[]; maxSquares: number; chips: boolean }) {
  const matched = new Set(item.row.matchedTerms)
  const alias = new Set((item.row.aliasTerms ?? []).filter((t) => !matched.has(t)))
  const total = geneColumns.length
  const found = geneColumns.filter((c) => matched.has(c.termIndex)).length
  const aliasN = geneColumns.filter((c) => alias.has(c.termIndex)).length
  const has = found + aliasN
  const detail = geneColumns
    .map((c) => `${c.name}: ${matched.has(c.termIndex) ? "found" : alias.has(c.termIndex) ? "alias only" : "not found"}`)
    .join(", ")
  const summary = `${has} of ${total} genes${aliasN ? `, ${aliasN} only as an alias` : ""}`
  return (
    <span className="flex min-w-0 items-center gap-2" title={detail} aria-label={`${summary}. ${detail}`}>
      {chips ? (
        <span className="flex min-w-0 items-center gap-1" aria-hidden>
          {geneColumns.map((c) => {
            const kind = matched.has(c.termIndex) ? "found" : alias.has(c.termIndex) ? "alias" : "none"
            return (
              <span
                key={c.id}
                title={c.name}
                className={cn(
                  "inline-flex shrink-0 items-center rounded border px-1.5 font-mono text-[11px] leading-5",
                  kind === "found" && "border-transparent bg-primary/15 text-foreground",
                  kind === "alias" && "border-primary/60 text-foreground",
                  kind === "none" && "border-border text-muted-foreground line-through",
                )}
              >
                {c.name.length > CHIP_MAX_CH ? `${c.name.slice(0, CHIP_MAX_CH - 1)}…` : c.name}
              </span>
            )
          })}
        </span>
      ) : total <= maxSquares ? (
        <span className="flex shrink-0 items-center gap-1" aria-hidden>
          {geneColumns.map((c) => (
            <GeneGlyph key={c.id} kind={matched.has(c.termIndex) ? "found" : alias.has(c.termIndex) ? "alias" : "none"} />
          ))}
        </span>
      ) : (
        <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
          <span className="block h-full rounded-full bg-primary" style={{ width: `${total ? (has / total) * 100 : 0}%` }} />
        </span>
      )}
      <span className="tabular-nums text-muted-foreground">
        {has} of {total}
      </span>
    </span>
  )
}

/** The annotation's details sheet: the same icon button in the row and in the gene panel. */
export function RowDetails({ item, onDetails, tabIndex }: { item: ScoredAnnotation; onDetails: (item: ScoredAnnotation) => void; tabIndex?: number }) {
  const label = `Annotation details: ${item.speciesLabel}, ${item.row.assemblyName ?? item.row.assemblyAccession ?? item.row.annotationId}`
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="ml-1 h-8 w-8 shrink-0 px-0"
      title={label}
      aria-label={label}
      tabIndex={tabIndex}
      onClick={(e) => {
        e.stopPropagation()
        onDetails(item)
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <FileText className="h-3.5 w-3.5" aria-hidden />
    </Button>
  )
}

/** FASTA of the genes of the set that this annotation has (symbol or alias). */
export function RowFasta({ item, geneColumns, tabIndex }: { item: ScoredAnnotation; geneColumns: ResolvedTerm[]; tabIndex?: number }) {
  const id = item.row.annotationId
  const have = useMemo(() => {
    const matched = new Set(item.row.matchedTerms)
    const alias = new Set(item.row.aliasTerms ?? [])
    return geneColumns.filter((c) => matched.has(c.termIndex) || alias.has(c.termIndex)).map((c) => c.id)
  }, [item, geneColumns])
  const buildBody = useCallback((seq: Parameters<typeof buildQueryBody>[2]) => buildQueryBody(have, [id], seq), [have, id])
  return (
    <GenesSequencesButton
      compact
      label={`Get FASTA of ${have.length} gene${have.length === 1 ? "" : "s"} in ${item.speciesLabel}`}
      idPrefix={`row-${id.slice(0, 8)}`}
      disabled={!have.length}
      tabIndex={tabIndex}
      buildBody={buildBody}
    />
  )
}

/**
 * The annotation list: one row per species, standing for its best annotation (assembly, source,
 * release, and which of your genes it has, or the gene's length). A "+N more" chip opens the
 * species' other annotations under it. A click on a row opens its banner (your genes in it, Add to compare, Annotation details).
 */
export function GenesAnnotationsTable({
  rows,
  geneColumns,
  oneGene,
  points,
  sort,
  sortDir,
  onSortColumnClick,
  lengthSort,
  onLengthSortClick,
  onOpenRow,
  onDetails,
  activeId,
  bottomInset,
  onToggleSpecies,
  onShowAllOthers,
  selected,
  partial,
  onToggleRow,
  allChecked,
  onToggleAll,
  compact = false,
  className,
}: GenesAnnotationsTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(Infinity)
  // Measured before the first paint, so a narrow list never shows a frame of the wide layout.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const anyTicked = selected.size > 0 || partial.size > 0
  const u = useTextScale()
  const rowH = Math.round(ROW_H * u)
  const headerH = Math.round(40 * u)
  const checkW = Math.round(CHECK_W * u)
  // Below the width where Source and Date are two columns they share one, the date under the source. At large text the list
  // drops the same columns as beside the panel, rather than clip them (see `listLayout`).
  const { tight, showSource, split, showChips, chipsW } = listLayout(width, u, compact, geneColumns.map((c) => c.name), oneGene)
  const getHeight = useCallback(() => rowH, [rowH])
  const win = useVariableVirtualWindow(scrollRef, rows.length, getHeight, 8)
  const sortActive = (key: AnnotationsSort) => sort === key && !lengthSort
  const lastCol = Math.round((tight ? 150 : oneGene ? LENGTH_W : GENES_W) * u)
  const sourceW = Math.round(SOURCE_W * u)
  const releaseW = Math.round(RELEASE_W * u)
  const fastaW = Math.round(FASTA_W * u)
  const grid = tight
    ? [`${checkW}px minmax(${Math.round(120 * u)}px,1fr)`, showSource ? `${sourceW}px` : "", `${lastCol}px`].filter(Boolean).join(" ")
    : showChips
      ? `${checkW}px minmax(${Math.round(240 * u)}px,1.25fr) ${sourceW}px ${releaseW}px minmax(${chipsW}px,1fr) ${fastaW}px`
      : split
        ? `${checkW}px minmax(${Math.round(200 * u)}px,1fr) ${sourceW}px ${releaseW}px ${lastCol}px ${fastaW}px`
        : `${checkW}px minmax(${Math.round(200 * u)}px,1fr) ${sourceW}px ${lastCol}px ${fastaW}px`
  // Opening a row under the banner brings it into the free part of the list.
  const activeIndex = activeId ? rows.findIndex((r) => r.item.row.annotationId === activeId) : -1
  useEffect(() => {
    const el = scrollRef.current
    if (!el || activeIndex < 0) return
    const top = win.offsetForIndex(activeIndex) + headerH
    const free = el.clientHeight - bottomInset
    if (top + rowH > el.scrollTop + free) el.scrollTop = top + rowH - free
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, bottomInset])

  // One tab stop for the whole list (as a grid should have): the row last focused, or the first
  // one drawn. Arrow keys move between rows; Tab then reaches the controls of that row only.
  const [focusId, setFocusId] = useState<string | null>(null)
  const drawn = win.visibleIndexes.filter((i) => rows[i]!.kind !== "rest").map((i) => rows[i]!.item.row.annotationId)
  const tabId = focusId && drawn.includes(focusId) ? focusId : (drawn[0] ?? null)
  const focusRow = (index: number) => {
    const el = scrollRef.current
    const row = rows[index]
    if (!el || !row) return
    const id = row.item.row.annotationId
    const top = win.offsetForIndex(index) + headerH
    if (top < el.scrollTop + headerH) el.scrollTop = top - headerH
    else if (top + rowH > el.scrollTop + el.clientHeight - bottomInset) el.scrollTop = top + rowH - el.clientHeight + bottomInset
    setFocusId(id)
    // The row may only be drawn once the scroll has landed: look for it for a few frames.
    let tries = 0
    const focusWhenDrawn = () => {
      const row = el.querySelector<HTMLElement>(`[data-ann-id="${CSS.escape(id)}"]`)
      if (row) row.focus({ preventScroll: true })
      else if (++tries < 12) requestAnimationFrame(focusWhenDrawn)
    }
    requestAnimationFrame(focusWhenDrawn)
  }
  const onRowKeys = (e: KeyboardEvent<HTMLDivElement>, index: number) => {
    const to = nextRowIndex(e.key, index, rows.map((r) => r.kind !== "rest"))
    if (to == null) return
    e.preventDefault()
    focusRow(to)
  }
  const maxLength = useMemo(() => {
    if (!oneGene || !points) return 0
    // The 95th percentile, so one huge outlier does not flatten every other bar.
    const lengths = [...points.values()].map((p) => p.length).sort((a, b) => a - b)
    return lengths.length ? lengths[Math.min(lengths.length - 1, Math.floor(lengths.length * 0.95))]! : 0
  }, [oneGene, points])

  return (
    <div className={cn("relative min-h-0 flex-1", className)} role="treegrid" aria-label="Annotations by species" aria-rowcount={rows.length}>
      <div ref={scrollRef} className="h-full overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
        <div className="relative" style={{ height: win.totalHeight + headerH + bottomInset, minWidth: tight ? undefined : Math.round((split ? MIN_W : MIN_W - RELEASE_W) * u) }}>
          <div
            role="row"
            className="sticky top-0 z-20 grid items-stretch border-b border-border bg-background text-xs font-medium text-muted-foreground"
            style={{ height: headerH, gridTemplateColumns: grid }}
          >
            <div role="columnheader" className="flex items-center justify-center">
              <Checkbox
                className={HIT_AREA}
                checked={allChecked}
                onCheckedChange={onToggleAll}
                aria-label="Select every listed annotation"
              />
            </div>
            <SortHeader label="Species · assembly" active={sortActive("species")} dir={sortDir} onClick={() => onSortColumnClick("species")} />
            {split ? (
              <>
                <SortHeader label="Source" ariaLabel="Sort by source" active={sortActive("source")} dir={sortDir} onClick={() => onSortColumnClick("source")} />
                <SortHeader label="Date" ariaLabel="Sort by release date" active={sortActive("release")} dir={sortDir} onClick={() => onSortColumnClick("release")} />
              </>
            ) : showSource ? (
              <div role="columnheader" className="flex min-w-0 items-center" aria-sort={sortActive("source") ? (sortDir === "asc" ? "ascending" : "descending") : sortActive("release") ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
                {([["source", "Source"], ["release", "Date"]] as const).map(([key, label], i) => (
                  <button
                    key={key}
                    type="button"
                    className={cn(
                      "flex h-full min-w-0 items-center gap-1 px-2 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      i === 1 && "pl-1",
                      sortActive(key) ? "text-foreground" : "",
                    )}
                    onClick={() => onSortColumnClick(key)}
                    aria-label={key === "release" ? "Sort by release date" : "Sort by source"}
                    title={key === "release" ? "Sort by release date" : "Sort by source"}
                  >
                    <span className="truncate">{label}</span>
                    {sortActive(key) ? (sortDir === "asc" ? <ArrowUp className="h-3 w-3 shrink-0" aria-hidden /> : <ArrowDown className="h-3 w-3 shrink-0" aria-hidden />) : null}
                  </button>
                ))}
              </div>
            ) : null}
            {oneGene ? (
              <SortHeader
                label={`${geneColumns[0]?.name ?? "Gene"} length · copies`}
                active={lengthSort != null}
                dir={lengthSort ?? "desc"}
                onClick={onLengthSortClick}
              />
            ) : (
              <div role="columnheader" className="flex min-w-0 items-center gap-2 px-2">
                <button
                  type="button"
                  className="flex shrink-0 items-center gap-1 self-stretch hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  onClick={() => onSortColumnClick("coverage")}
                  title="Filled: found as a gene symbol. Outlined: found only as an alias. Struck through or empty: not found. Click to sort."
                  aria-sort={sortActive("coverage") ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                >
                  Genes
                  {sortActive("coverage") ? (
                    sortDir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />
                  ) : (
                    <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden />
                  )}
                </button>
              </div>
            )}
            {tight ? null : <span role="columnheader" aria-hidden />}
          </div>

          <div style={{ height: win.offsetY }} />

          {win.visibleIndexes.map((index) => {
            const row = rows[index]!
            const { item } = row
            const ann = item.row
            const species = row.kind === "species"
            if (row.kind === "rest") {
              return (
                <div
                  key={`rest-${row.speciesId}`}
                  role="row"
                  aria-rowindex={index + 1}
                  aria-level={2}
                  className="absolute left-0 flex w-full items-center gap-2 border-b border-border/40 bg-muted/30 text-xs"
                  style={{ top: win.offsetForIndex(index) + headerH, height: rowH, paddingLeft: checkW + 24 }}
                >
                  <span role="gridcell" className="flex items-center gap-2">
                    <button type="button" className={cn(HIT_AREA_CHIP, "rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")} onClick={() => onShowAllOthers(row.speciesId)}>
                      Show all {row.total.toLocaleString()}
                    </button>
                    <span className="text-muted-foreground" aria-hidden>·</span>
                    <button type="button" className={cn(HIT_AREA_CHIP, "rounded text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")} onClick={() => onToggleSpecies(row.speciesId)}>
                      Hide
                    </button>
                  </span>
                </div>
              )
            }
            const release = formatReleaseDate(ann.releaseDate) ?? "—"
            const assembly = ann.assemblyName ?? ann.assemblyAccession ?? ann.annotationId
            const point = oneGene ? points?.get(ann.annotationId) ?? null : null
            const openRow = () => onOpenRow(item)
            // Only the row Tab stops on offers its controls to Tab.
            const inTab = ann.annotationId === tabId ? undefined : -1
            return (
              <div
                key={species ? `sp-${row.speciesId}` : ann.annotationId}
                role="row"
                tabIndex={ann.annotationId === tabId ? 0 : -1}
                aria-rowindex={index + 1}
                aria-level={species ? 1 : 2}
                aria-expanded={species && row.more > 0 ? row.open : undefined}
                aria-selected={ann.annotationId === activeId}
                aria-label={`${item.speciesLabel}, ${assembly}, ${sourceLabel(ann.source)}, ${release}. Show its genes`}
                data-ann-id={ann.annotationId}
                onClick={openRow}
                onFocus={(e) => {
                  if (e.target === e.currentTarget) setFocusId(ann.annotationId)
                }}
                onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
                  if (e.target !== e.currentTarget) return
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    openRow()
                  } else onRowKeys(e, index)
                }}
                className={cn(
                  "group/row absolute left-0 grid w-full cursor-pointer items-center border-b border-border/40 text-xs outline-none",
                  "hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  species ? "bg-background" : "bg-muted/30",
                  ann.annotationId === activeId && "bg-primary/10 hover:bg-primary/10",
                )}
                style={{ top: win.offsetForIndex(index) + headerH, height: rowH, gridTemplateColumns: grid }}
              >
                <span
                  role="gridcell"
                  className={cn(
                    "flex h-full items-center justify-center",
                    // The box shows on hover, focus, once something is ticked, and on the open row.
                    !anyTicked &&
                      ann.annotationId !== activeId &&
                      "opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100 has-[[data-state=checked]]:opacity-100 has-[[data-state=indeterminate]]:opacity-100 [@media(hover:none)]:opacity-100",
                  )}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <Checkbox
                    className={HIT_AREA}
                    tabIndex={inTab}
                    checked={selected.has(ann.annotationId) ? true : partial.has(ann.annotationId) ? "indeterminate" : false}
                    onCheckedChange={() => onToggleRow(ann.annotationId)}
                    aria-label={`Select ${item.speciesLabel}, ${assembly}`}
                  />
                </span>
                <div role="gridcell" className={cn("min-w-0 px-2 leading-tight", !species && "pl-6")}>
                  {species ? (
                    <>
                      <span className="block truncate text-sm italic">{item.speciesLabel}</span>
                      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                        <span className="truncate" title={assembly}>{assembly}</span>
                        {row.more > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onToggleSpecies(row.speciesId)
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-expanded={row.open}
                            tabIndex={inTab}
                            title={row.open ? "Hide the other annotations" : "Show the other annotations of this species"}
                            aria-label={row.open ? "Hide the other annotations" : `Show ${row.more.toLocaleString()} more annotation${row.more === 1 ? "" : "s"} of this species`}
                            className={cn(
                              HIT_AREA_CHIP,
                              "inline-flex shrink-0 items-center gap-0.5 rounded-full bg-primary/10 px-1.5 text-[11px] font-medium text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            )}
                          >
                            {row.open ? "Hide" : `+${row.more.toLocaleString()}`}
                            {row.open ? <ChevronRight className="h-3 w-3 rotate-90" aria-hidden /> : null}
                          </button>
                        ) : null}
                      </span>
                    </>
                  ) : (
                    <span className="block truncate text-sm" title={assembly}>{assembly}</span>
                  )}
                </div>
                {split ? (
                  <>
                    <span role="gridcell" className="flex min-w-0 items-center gap-1.5 px-2 text-muted-foreground">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden />
                      <span className="truncate">{sourceLabel(ann.source)}</span>
                    </span>
                    <span role="gridcell" className="min-w-0 truncate px-2 tabular-nums text-muted-foreground">{release}</span>
                  </>
                ) : showSource ? (
                  <span role="gridcell" className="min-w-0 px-2 leading-tight text-muted-foreground">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden />
                      <span className="truncate">{sourceLabel(ann.source)}</span>
                    </span>
                    <span className="block truncate pl-[14px] tabular-nums">{release}</span>
                  </span>
                ) : null}
                <span role="gridcell" className="min-w-0 px-2">
                  {oneGene ? (
                    point ? (
                      <span className="flex items-center gap-2">
                        <span className="w-14 shrink-0 tabular-nums">{formatBp(point.length)}</span>
                        <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${maxLength ? Math.min(100, Math.max(4, (point.length / maxLength) * 100)) : 0}%` }} />
                        </span>
                        <span className={cn("w-7 shrink-0 text-right tabular-nums", point.copies > 1 ? "font-medium text-foreground" : "text-muted-foreground")} title={`${point.copies} cop${point.copies === 1 ? "y" : "ies"}`}>
                          ×{point.copies}
                        </span>
                      </span>
                    ) : points == null ? (
                      <span className="block h-2.5 w-24 motion-safe:animate-pulse rounded bg-muted" aria-hidden />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )
                  ) : (
                    <GenesCell item={item} geneColumns={geneColumns} maxSquares={tight ? 5 : MAX_SQUARES} chips={showChips} />
                  )}
                </span>
                {tight ? null : (
                <span
                  role="gridcell"
                  className={cn(
                    "flex items-center justify-center",
                    // The buttons show on hover, on focus and on touch screens.
                    "opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100",
                  )}
                >
                  <RowFasta item={item} geneColumns={geneColumns} tabIndex={inTab} />
                  <RowDetails item={item} onDetails={onDetails} tabIndex={inTab} />
                </span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
