"use client"

import { useCallback, useEffect, useMemo, useRef, type KeyboardEvent } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from "lucide-react"

import { GenesSequencesButton } from "@/components/genes/genes-sequences-drawer"
import { GeneGlyph } from "@/components/genes/genes-glyph"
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

const ROW_H = 48
const CHECK_W = 36
const SOURCE_W = 108
const RELEASE_W = 92
const GENES_W = 280
const LENGTH_W = 224
const FASTA_W = 40
/** Up to this many genes get one square each; more fall back to the "k of N" count and a bar. */
const MAX_SQUARES = 8
const MIN_W = 804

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
  /** The annotation the banner is open on. */
  activeId: string | null
  /** Room the banner takes over the bottom of the list. */
  bottomInset: number
  /** Show or hide a species' other annotations. */
  onToggleSpecies: (speciesId: number) => void
  /** Ticked annotation ids: the rows "Get sequences" can narrow to. */
  selected: ReadonlySet<string>
  /** Annotations with only some of their genes in Compare: their box is partly filled. */
  partial: ReadonlySet<string>
  onToggleRow: (annotationId: string) => void
  /** The header box: every listed annotation ticked, some, or none. */
  allChecked: boolean | "indeterminate"
  onToggleAll: () => void
  className?: string
}

function SortHeader({
  label,
  active,
  dir,
  width,
  onClick,
  className,
}: {
  label: string
  active: boolean
  dir: "asc" | "desc"
  width?: number
  onClick: () => void
  className?: string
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
      >
        <span className="truncate">{label}</span>
        <Icon className={cn("h-3 w-3 shrink-0", active ? "text-foreground" : "opacity-40")} aria-hidden />
      </button>
    </div>
  )
}

/** Which of the set an annotation has: ■ found, ▢ alias only, · not found. */
function GenesCell({ item, geneColumns }: { item: ScoredAnnotation; geneColumns: ResolvedTerm[] }) {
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
      {total <= MAX_SQUARES ? (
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

/** FASTA of the genes of the set that this annotation has (symbol or alias). */
function RowFasta({ item, geneColumns }: { item: ScoredAnnotation; geneColumns: ResolvedTerm[] }) {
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
      label={`Get sequences of ${have.length} gene${have.length === 1 ? "" : "s"} in ${item.speciesLabel}`}
      idPrefix={`row-${id.slice(0, 8)}`}
      disabled={!have.length}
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
  activeId,
  bottomInset,
  onToggleSpecies,
  selected,
  partial,
  onToggleRow,
  allChecked,
  onToggleAll,
  className,
}: GenesAnnotationsTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const headerH = 40
  const getHeight = useCallback(() => ROW_H, [])
  const win = useVariableVirtualWindow(scrollRef, rows.length, getHeight, 8)
  const sortActive = (key: AnnotationsSort) => sort === key && !lengthSort
  const lastCol = oneGene ? LENGTH_W : GENES_W
  const grid = `${CHECK_W}px minmax(200px,1fr) ${SOURCE_W}px ${RELEASE_W}px ${lastCol}px ${FASTA_W}px`
  // Opening a row under the banner brings it into the free part of the list.
  const activeIndex = activeId ? rows.findIndex((r) => r.item.row.annotationId === activeId) : -1
  useEffect(() => {
    const el = scrollRef.current
    if (!el || activeIndex < 0) return
    const top = win.offsetForIndex(activeIndex) + headerH
    const free = el.clientHeight - bottomInset
    if (top + ROW_H > el.scrollTop + free) el.scrollTop = top + ROW_H - free
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, bottomInset])
  const maxLength = useMemo(() => {
    if (!oneGene || !points) return 0
    // The 95th percentile, so one huge outlier does not flatten every other bar.
    const lengths = [...points.values()].map((p) => p.length).sort((a, b) => a - b)
    return lengths.length ? lengths[Math.min(lengths.length - 1, Math.floor(lengths.length * 0.95))]! : 0
  }, [oneGene, points])

  return (
    <div className={cn("relative min-h-0 flex-1", className)} role="treegrid" aria-label="Annotations by species" aria-rowcount={rows.length}>
      <div ref={scrollRef} className="h-full overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
        <div className="relative" style={{ height: win.totalHeight + headerH + bottomInset, minWidth: MIN_W }}>
          <div
            role="row"
            className="sticky top-0 z-20 grid items-stretch border-b border-border bg-background text-xs font-medium text-muted-foreground"
            style={{ height: headerH, gridTemplateColumns: grid }}
          >
            <div role="columnheader" className="flex items-center justify-center">
              <Checkbox
                checked={allChecked}
                onCheckedChange={onToggleAll}
                aria-label="Select every listed annotation"
              />
            </div>
            <SortHeader label="Species · assembly" active={sortActive("species")} dir={sortDir} onClick={() => onSortColumnClick("species")} />
            <SortHeader label="Source" active={sortActive("source")} dir={sortDir} onClick={() => onSortColumnClick("source")} />
            <SortHeader label="Released" active={sortActive("release")} dir={sortDir} onClick={() => onSortColumnClick("release")} />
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
                  className="flex shrink-0 items-center gap-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  onClick={() => onSortColumnClick("coverage")}
                  aria-sort={sortActive("coverage") ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                >
                  Your genes
                  {sortActive("coverage") ? (
                    sortDir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />
                  ) : (
                    <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden />
                  )}
                </button>
                <span className="flex items-center gap-2 truncate text-[11px] font-normal" aria-hidden>
                  <span className="inline-flex items-center gap-1"><GeneGlyph kind="found" />found</span>
                  <span className="inline-flex items-center gap-1"><GeneGlyph kind="alias" />alias</span>
                  <span className="inline-flex items-center gap-1"><GeneGlyph kind="none" />none</span>
                </span>
              </div>
            )}
            <span role="columnheader" aria-hidden />
          </div>

          <div style={{ height: win.offsetY }} />

          {win.visibleIndexes.map((index) => {
            const row = rows[index]!
            const { item } = row
            const ann = item.row
            const species = row.kind === "species"
            const release = formatReleaseDate(ann.releaseDate) ?? "—"
            const assembly = ann.assemblyName ?? ann.assemblyAccession ?? ann.annotationId
            const point = oneGene ? points?.get(ann.annotationId) ?? null : null
            const openRow = () => onOpenRow(item)
            return (
              <div
                key={species ? `sp-${row.speciesId}` : ann.annotationId}
                role="row"
                tabIndex={0}
                aria-rowindex={index + 1}
                aria-level={species ? 1 : 2}
                aria-expanded={species && row.more > 0 ? row.open : undefined}
                aria-selected={ann.annotationId === activeId}
                aria-label={`${item.speciesLabel}, ${assembly}, ${sourceLabel(ann.source)}, ${release}. Show its genes`}
                data-ann-id={ann.annotationId}
                onClick={openRow}
                onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
                  if (e.target !== e.currentTarget) return
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    openRow()
                  }
                }}
                className={cn(
                  "group/row absolute left-0 grid w-full cursor-pointer items-center border-b border-border/40 text-xs outline-none",
                  "hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  species ? "bg-background" : "bg-muted/30",
                  ann.annotationId === activeId && "bg-primary/10 hover:bg-primary/10",
                )}
                style={{ top: win.offsetForIndex(index) + headerH, height: ROW_H, gridTemplateColumns: grid }}
              >
                <span
                  role="gridcell"
                  className="flex h-full items-center justify-center"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <Checkbox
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
                            title={row.open ? "Hide the other annotations" : "Show the other annotations of this species"}
                            className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border px-1.5 text-[11px] font-medium text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {row.open ? "Hide" : `+${row.more.toLocaleString()} more`}
                            <ChevronRight className={cn("h-3 w-3 transition-transform", row.open && "rotate-90")} aria-hidden />
                          </button>
                        ) : null}
                      </span>
                    </>
                  ) : (
                    <span className="block truncate text-sm" title={assembly}>{assembly}</span>
                  )}
                </div>
                <span role="gridcell" className="flex min-w-0 items-center gap-1.5 px-2 text-muted-foreground">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden />
                  <span className="truncate">{sourceLabel(ann.source)}</span>
                </span>
                <span role="gridcell" className="truncate px-2 tabular-nums text-muted-foreground">{release}</span>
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
                      <span className="block h-2.5 w-24 animate-pulse rounded bg-muted" aria-hidden />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )
                  ) : (
                    <GenesCell item={item} geneColumns={geneColumns} />
                  )}
                </span>
                <span role="gridcell" className="flex items-center justify-center">
                  <RowFasta item={item} geneColumns={geneColumns} />
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
