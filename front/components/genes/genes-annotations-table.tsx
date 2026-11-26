"use client"

import { useCallback, useMemo, useRef, type KeyboardEvent, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from "lucide-react"

import { GeneGlyph } from "@/components/genes/genes-glyph"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsSort, AnnotationsSortDir } from "@/lib/genes/annotations-controls"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import { formatBp } from "@/lib/genes/lengths"
import { useVariableVirtualWindow, useVirtualColumns } from "@/lib/genes/virtual"
import type { OneGenePoint } from "@/lib/hooks/use-one-gene-columns"
import { cn } from "@/lib/utils"

const ROW_H = 44
const SPECIES_W = 280
const SPECIES_W_NARROW = 190
const SOURCE_W = 104
const RELEASE_W = 96
const GENE_W = 30
const LENGTH_W = 96
const COPIES_W = 72
const CHEVRON_W = 32

/** One line of the table: an annotation, or one of a species' other annotations ("+N more"). */
export interface DisplayRow {
  item: ScoredAnnotation
  /** Shown under its species' row after "+N more". */
  child?: boolean
  /** On a species' row: how many other annotations it has, and whether they are open. */
  more?: number
  moreOpen?: boolean
}

/** Widths the view needs to decide whether the detail panel docks beside the table. */
export function annotationsTableWidth(opts: { geneCount: number; oneGene: boolean; narrow: boolean }): number {
  const identity = opts.narrow ? SPECIES_W_NARROW : SPECIES_W + SOURCE_W + RELEASE_W
  const genes = opts.oneGene ? LENGTH_W + COPIES_W : opts.geneCount * GENE_W
  return identity + genes + CHEVRON_W
}

interface GenesAnnotationsTableProps {
  rows: DisplayRow[]
  geneColumns: ResolvedTerm[]
  /** One gene: Length and Copies instead of the match glyphs. */
  oneGene: boolean
  points: Map<string, OneGenePoint> | null
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  onSortColumnClick: (key: AnnotationsSort) => void
  lengthSort: "asc" | "desc" | null
  onLengthSortClick: () => void
  /** Open the detail panel on this annotation. */
  onOpenRow: (item: ScoredAnnotation) => void
  /** The annotation whose detail is open. */
  openId: string | null
  /** "+N more" under a species: show or hide its other annotations. */
  onToggleMore: (speciesId: number) => void
  narrow: boolean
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

/**
 * The annotation list: species and assembly, source, release, then one small glyph per gene of
 * the set (■ found · ▢ alias only · · not found) or, for one gene, its length and copies. The
 * whole row opens the annotation's detail.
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
  openId,
  onToggleMore,
  narrow,
  className,
}: GenesAnnotationsTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const speciesW = narrow ? SPECIES_W_NARROW : SPECIES_W
  const identityW = narrow ? speciesW : speciesW + SOURCE_W + RELEASE_W
  const geneAreaW = oneGene ? LENGTH_W + COPIES_W : geneColumns.length * GENE_W
  const rotate = !oneGene && geneColumns.some((c) => c.name.length * 6.5 > GENE_W - 2)
  const headerH = rotate ? Math.min(96, Math.max(56, Math.max(...geneColumns.map((c) => c.name.length)) * 6.5 + 24)) : 48

  const getHeight = useCallback(() => ROW_H, [])
  const win = useVariableVirtualWindow(scrollRef, rows.length, getHeight, 8)
  const colWin = useVirtualColumns(scrollRef, oneGene ? 0 : geneColumns.length, GENE_W, identityW, 6)
  const sortActive = (key: AnnotationsSort) => sort === key && !lengthSort
  const totalW = identityW + geneAreaW + CHEVRON_W

  const geneHeader: ReactNode = oneGene ? (
    <>
      <SortHeader
        label="Length"
        width={LENGTH_W}
        active={lengthSort != null}
        dir={lengthSort ?? "desc"}
        onClick={onLengthSortClick}
      />
      <div role="columnheader" className="flex shrink-0 items-center px-2" style={{ width: COPIES_W }}>
        Copies
      </div>
    </>
  ) : (
    <div className="flex h-full flex-col" style={{ width: geneAreaW }}>
      <SortHeader
        label={geneAreaW < 120 ? "Found" : "Genes found"}
        active={sortActive("coverage")}
        dir={sortDir}
        onClick={() => onSortColumnClick("coverage")}
        className="h-6"
      />
      <div className="relative flex min-h-0 flex-1" style={{ width: colWin.totalWidth, paddingLeft: colWin.offsetX }}>
        {colWin.visibleIndexes.map((ci) => {
          const col = geneColumns[ci]!
          return (
            <div
              key={col.id}
              role="columnheader"
              title={col.name}
              className="flex shrink-0 items-end justify-center pb-1.5 font-mono text-[10px] font-semibold uppercase text-foreground"
              style={{ width: GENE_W }}
            >
              <span className={cn("max-h-full overflow-hidden leading-none", rotate && "[writing-mode:vertical-rl] rotate-180")}>
                {col.name}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )

  return (
    <div className={cn("relative min-h-0 flex-1", className)} role="grid" aria-label="Annotations" aria-rowcount={rows.length}>
      <div ref={scrollRef} className="h-full overflow-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
        <div className="relative" style={{ height: win.totalHeight + headerH, width: totalW, minWidth: "100%" }}>
          <div
            role="row"
            className="sticky top-0 z-20 flex border-b border-border bg-background text-xs font-medium text-muted-foreground"
            style={{ height: headerH }}
          >
            <div className="sticky left-0 z-30 flex shrink-0 items-end bg-background" style={{ width: identityW, height: headerH }}>
              <div className="flex h-10 w-full">
                <SortHeader
                  label="Species · assembly"
                  width={speciesW}
                  active={sortActive("species")}
                  dir={sortDir}
                  onClick={() => onSortColumnClick("species")}
                />
                {!narrow ? (
                  <>
                    <SortHeader
                      label="Source"
                      width={SOURCE_W}
                      active={sortActive("source")}
                      dir={sortDir}
                      onClick={() => onSortColumnClick("source")}
                    />
                    <SortHeader
                      label="Released"
                      width={RELEASE_W}
                      active={sortActive("release")}
                      dir={sortDir}
                      onClick={() => onSortColumnClick("release")}
                    />
                  </>
                ) : null}
              </div>
            </div>
            <div className={cn("flex", oneGene ? "h-10 items-center self-end" : "h-full")}>{geneHeader}</div>
          </div>

          <div style={{ height: win.offsetY }} />

          {win.visibleIndexes.map((index) => {
            const { item, child, more, moreOpen } = rows[index]!
            const ann = item.row
            const matched = new Set(ann.matchedTerms)
            const aliasOnly = new Set((ann.aliasTerms ?? []).filter((t) => !matched.has(t)))
            const open = openId === ann.annotationId
            const release = formatReleaseDate(ann.releaseDate) ?? "—"
            const assembly = ann.assemblyName ?? ann.assemblyAccession ?? ann.annotationId
            const point = oneGene ? points?.get(ann.annotationId) ?? null : null
            const openRow = () => onOpenRow(item)
            const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                openRow()
              }
            }
            const rowBg = open ? "bg-primary/10" : child ? "bg-muted/30" : "bg-background"

            return (
              <div
                key={ann.annotationId}
                role="row"
                tabIndex={0}
                aria-rowindex={index + 1}
                aria-selected={open}
                aria-label={`${item.speciesLabel}, ${assembly}, ${sourceLabel(ann.source)}, ${release}. Open details`}
                data-ann-id={ann.annotationId}
                onClick={openRow}
                onKeyDown={onKey}
                className={cn(
                  "group/row absolute left-0 flex w-full cursor-pointer border-b border-border/40 text-xs outline-none",
                  "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  rowBg,
                  !open && "hover:bg-muted/60",
                )}
                style={{ top: win.offsetForIndex(index) + headerH, height: ROW_H }}
              >
                {open ? <span className="absolute inset-y-0 left-0 z-10 w-0.5 bg-primary" aria-hidden /> : null}
                <div className={cn("sticky left-0 z-[5] flex shrink-0 items-center", rowBg, !open && "group-hover/row:bg-muted")} style={{ width: identityW }}>
                  <div role="gridcell" className="flex min-w-0 items-center gap-2 px-2" style={{ width: speciesW, paddingLeft: child ? 24 : 8 }}>
                    {narrow ? <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden /> : null}
                    <span className="min-w-0 leading-tight">
                      <span className={cn("block truncate text-sm italic", child && "text-muted-foreground")}>{item.speciesLabel}</span>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="truncate">{narrow ? `${sourceLabel(ann.source)} · ${release}` : assembly}</span>
                        {more ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onToggleMore(item.speciesId)
                            }}
                            className="shrink-0 rounded-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-expanded={moreOpen}
                          >
                            {moreOpen ? "Hide" : `+${more.toLocaleString()} more`}
                          </button>
                        ) : null}
                      </span>
                    </span>
                  </div>
                  {!narrow ? (
                    <>
                      <span role="gridcell" className="flex items-center gap-1.5 truncate px-2 text-muted-foreground" style={{ width: SOURCE_W }}>
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden />
                        {sourceLabel(ann.source)}
                      </span>
                      <span role="gridcell" className="truncate px-2 tabular-nums text-muted-foreground" style={{ width: RELEASE_W }}>
                        {release}
                      </span>
                    </>
                  ) : null}
                </div>

                {oneGene ? (
                  <>
                    <span role="gridcell" className="flex items-center px-2 tabular-nums" style={{ width: LENGTH_W }}>
                      {point ? formatBp(point.length) : points == null ? <span className="block h-2.5 w-12 animate-pulse rounded bg-muted" aria-hidden /> : "—"}
                    </span>
                    <span role="gridcell" className={cn("flex items-center px-2 tabular-nums text-muted-foreground", point && point.copies > 1 && "font-medium text-foreground")} style={{ width: COPIES_W }}>
                      {point ? point.copies : points == null ? "" : "—"}
                    </span>
                  </>
                ) : (
                  <div className="relative flex" style={{ width: colWin.totalWidth, paddingLeft: colWin.offsetX }}>
                    {colWin.visibleIndexes.map((ci) => {
                      const col = geneColumns[ci]!
                      const found = matched.has(col.termIndex)
                      const alias = !found && aliasOnly.has(col.termIndex)
                      const state = found ? "found as a gene symbol" : alias ? "only as an alias" : "not found"
                      return (
                        <span
                          key={col.id}
                          role="gridcell"
                          title={`${col.name}: ${state}`}
                          aria-label={`${col.name}: ${state}`}
                          className="flex shrink-0 items-center justify-center"
                          style={{ width: GENE_W }}
                        >
                          <GeneGlyph kind={found ? "found" : alias ? "alias" : "none"} />
                        </span>
                      )
                    })}
                  </div>
                )}
                <span className="ml-auto flex shrink-0 items-center justify-center text-muted-foreground group-hover/row:text-foreground" style={{ width: CHEVRON_W }} aria-hidden>
                  <ChevronRight className="h-4 w-4" />
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** The table's rows: each listed annotation, and a species' other ones under it when opened. */
export function useAnnotationRows(
  annotations: ScoredAnnotation[],
  othersBySpecies: Map<number, ScoredAnnotation[]>,
  openSpecies: Set<number>,
): DisplayRow[] {
  return useMemo(() => {
    const out: DisplayRow[] = []
    const seenSpecies = new Set<number>()
    for (const item of annotations) {
      const others = seenSpecies.has(item.speciesId) ? undefined : othersBySpecies.get(item.speciesId)
      seenSpecies.add(item.speciesId)
      const moreOpen = Boolean(others?.length) && openSpecies.has(item.speciesId)
      out.push({ item, more: others?.length, moreOpen })
      if (moreOpen) for (const o of others!) out.push({ item: o, child: true })
    }
    return out
  }, [annotations, othersBySpecies, openSpecies])
}
