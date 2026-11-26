"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { FileText } from "lucide-react"
import { toast } from "sonner"

import { GenesAnnotationPanel, type PanelTarget } from "@/components/genes/genes-annotation-panel"
import {
  annotationsTableLayout,
  geneColumnsMode,
  GenesAnnotationsTable,
  type GeneColumnSelection,
  type RowSelection,
} from "@/components/genes/genes-annotations-table"
import { GenesAnnotationsToolbar, type LengthRange } from "@/components/genes/genes-annotations-toolbar"
import { Button } from "@/components/ui/button"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import type { FlatTreeNode } from "@/lib/api/taxons"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import { MAX_PINS, useCompareStore } from "@/lib/genes/compare-store"
import {
  pinKey,
  pinnedKeys as pinnedKeysFn,
  resolveAndPinMany,
  type PinTarget,
} from "@/lib/genes/pin-gene"
import {
  cycleAnnotationsSort,
  isDefaultAnnotationsSort,
  type AnnotationsSort,
  type AnnotationsSortDir,
  type KeepPolicy,
} from "@/lib/genes/annotations-controls"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import type { CoverageRange } from "@/lib/genes/coverage"
import { isDefaultCoverageRange } from "@/lib/genes/coverage"
import { ALL_SOURCE_CODES, SCOPE_CELL_TAXID } from "@/lib/genes/filters"
import type { PipelineRow, ScoredAnnotation } from "@/lib/genes/keep"
import type { GenesListFilters } from "@/lib/genes/list-filters"
import type { ReleaseYears } from "@/lib/genes/release"
import { useListIntent } from "@/lib/genes/list-intent"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { usePhone } from "@/lib/hooks/use-media-query"
import { useOneGeneLoci, useOneGenePoints } from "@/lib/hooks/use-one-gene-columns"
import { cn } from "@/lib/utils"

/** Stable empty list so memo deps on `rows` do not churn while the pipeline is null. */
const NO_ROWS: AnnotationsPipelineResult["rows"] = []
const NO_BINS: AnnotationsPipelineResult["releaseBins"] = []

/** Side panel width limits; below the minimum free width it opens as a sheet over the list. */
const PANEL_MIN_W = 360
const PANEL_MAX_W = 480

type AnnotationRow = Extract<PipelineRow, { kind: "annotation" }>

/** Filters and view options shown in the toolbar. */
export interface GenesAnnotationsControls {
  listFilters: GenesListFilters
  onPatchListFilters: (patch: Partial<GenesListFilters>) => void
  sources: Set<number>
  sourceCounts: Map<number, number>
  onToggleSource: (code: number) => void
  coverage: CoverageRange | null
  onCoverageChange: (range: CoverageRange | null) => void
  matchedCounts: number[]
  release: ReleaseYears | null
  onReleaseChange: (range: ReleaseYears | null) => void
  keep: KeepPolicy
  onKeepChange: (k: KeepPolicy) => void
  search: string
  onSearchChange: (q: string) => void
  onReset: () => void
}

export interface GenesAnnotationsSorting {
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  onSortChange: (sort: AnnotationsSort | null, dir?: AnnotationsSortDir) => void
}

interface GenesAnnotationsViewProps {
  adapter: GenesHitsAdapter | null
  /** Non-empty when URL/memory excludeTerms mask is active. */
  hasExcludedNames?: boolean
  taxonIndex: Map<string, FlatTreeNode>
  pipeline: AnnotationsPipelineResult | null
  activeTerms: ResolvedTerm[]
  activeNames: string[]
  termCount: number
  includeTaxids: number[]
  controls: GenesAnnotationsControls
  sorting: GenesAnnotationsSorting
  onOpenSelection: () => void
  /** This tab's Download button (built by the page, which knows the scope). */
  download?: ReactNode
  loading?: boolean
  className?: string
}

/** Names a clade × gene chip or a gene chip narrows the list to. */
function scopedGeneNames(f: GenesListFilters): string[] {
  const out = new Set<string>()
  for (const c of f.includeCells) out.add(c.gene.toLowerCase())
  for (const n of f.includeNames) out.add(n.toLowerCase())
  return [...out]
}

export function GenesAnnotationsView({
  adapter,
  hasExcludedNames,
  pipeline,
  activeTerms,
  activeNames,
  termCount,
  includeTaxids,
  controls,
  sorting,
  onOpenSelection,
  download,
  taxonIndex,
  loading,
  className,
}: GenesAnnotationsViewProps) {
  const {
    listFilters,
    onPatchListFilters,
    sources,
    sourceCounts,
    onToggleSource,
    coverage,
    onCoverageChange,
    matchedCounts,
    release,
    onReleaseChange,
    keep,
    onKeepChange,
    search,
    onSearchChange,
    onReset,
  } = controls
  const { sort, sortDir, onSortChange } = sorting
  const narrow = usePhone()
  const pins = useCompareStore((s) => s.pins)
  const pinnedKeySet = useMemo(() => pinnedKeysFn(pins), [pins])
  const rows = pipeline?.rows ?? NO_ROWS
  const releaseBins = pipeline?.releaseBins ?? NO_BINS

  // A one-gene chip (Metazoa × EGFR) shows that gene's locus columns, and the row
  // checkbox selects only that gene.
  const scoped = useMemo(() => scopedGeneNames(listFilters), [listFilters])
  const scopedTerms = useMemo(
    () => (scoped.length ? activeTerms.filter((t) => scoped.includes(t.id) || scoped.includes(t.name.toLowerCase())) : activeTerms),
    [activeTerms, scoped],
  )
  const geneColumns = scopedTerms.length === 1 ? scopedTerms : activeTerms
  const mode = geneColumnsMode(geneColumns.length)
  const oneGene = mode === "one" ? geneColumns[0] ?? null : null

  // --- One gene: lengths for every row, loci for the rows on screen ---------------------
  const { points } = useOneGenePoints({
    enabled: Boolean(oneGene),
    gene: oneGene?.name ?? null,
    includeTaxids,
  })
  const [visibleIds, setVisibleIds] = useState<string[]>([])
  // Fetch loci once scrolling settles, not for every frame in between.
  const settledIds = useDebouncedValue(visibleIds, 200)
  const { loci, fetching: lociFetching, error: lociError, refetch: refetchLoci } = useOneGeneLoci({
    enabled: Boolean(oneGene),
    gene: oneGene?.name ?? null,
    annotationIds: settledIds,
  })
  // The points card opens the list sorted by length, optionally on a picked length range: read
  // the request when the view mounts (no side effect in render), and clear it once applied.
  const [lengthSort, setLengthSort] = useState<"asc" | "desc" | null>(() => useListIntent.getState().lengthSort)
  useEffect(() => {
    useListIntent.getState().clear()
  }, [])
  const [lengthRange, setLengthRange] = useState<LengthRange | null>(() => useListIntent.getState().lengthRange)
  useEffect(() => {
    if (!oneGene) {
      setLengthSort(null)
      setLengthRange(null)
    }
  }, [oneGene])

  const shownRows = useMemo(() => {
    if (!oneGene || !points || (!lengthRange && !lengthSort)) return rows
    let list = rows.filter((r): r is AnnotationRow => r.kind === "annotation")
    if (lengthRange) {
      list = list.filter((r) => {
        const p = points.get(r.item.row.annotationId)
        return p != null && p.length >= lengthRange.min && p.length <= lengthRange.max
      })
    }
    if (lengthSort) {
      const sign = lengthSort === "asc" ? 1 : -1
      list = [...list].sort(
        (a, b) =>
          sign * ((points.get(a.item.row.annotationId)?.length ?? Infinity) - (points.get(b.item.row.annotationId)?.length ?? Infinity)),
      )
    }
    return list
  }, [rows, oneGene, points, lengthRange, lengthSort])

  const annotationItems = useMemo(
    () => shownRows.filter((r): r is AnnotationRow => r.kind === "annotation").map((r) => r.item),
    [shownRows],
  )

  // --- Side panel -----------------------------------------------------------------------
  const [panel, setPanel] = useState<PanelTarget | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [rootW, setRootW] = useState(0)
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setRootW(el.clientWidth))
    ro.observe(el)
    setRootW(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const targetFor = useCallback(
    (item: ScoredAnnotation, gene: string | null): PanelTarget => {
      const matched = new Set(item.row.matchedTerms)
      const alias = new Set((item.row.aliasTerms ?? []).filter((t) => !matched.has(t)))
      const has = geneColumns.filter((c) => matched.has(c.termIndex) || alias.has(c.termIndex))
      return {
        annotationId: item.row.annotationId,
        species: item.speciesLabel,
        source: item.row.source,
        taxid: item.row.taxid,
        assemblyName: item.row.assemblyName,
        assemblyAccession: item.row.assemblyAccession ?? null,
        releaseDate: item.row.releaseDate,
        names: has.map((c) => c.name),
        aliasNames: has.filter((c) => alias.has(c.termIndex)).map((c) => c.name),
        focus: gene,
      }
    },
    [geneColumns],
  )

  const onOpenRow = useCallback(
    (item: ScoredAnnotation, gene: string | null) => setPanel(targetFor(item, gene)),
    [targetFor],
  )

  // ↑ ↓ move the panel along the list; Esc closes it.
  useEffect(() => {
    if (!panel) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return
      if (e.key === "Escape") {
        setPanel(null)
        return
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
      if (t?.closest("[role=application],[role=tablist]")) return
      const at = annotationItems.findIndex((it) => it.row.annotationId === panel.annotationId)
      const next = annotationItems[at + (e.key === "ArrowDown" ? 1 : -1)]
      if (!next) return
      e.preventDefault()
      setPanel(targetFor(next, panel.focus))
      requestAnimationFrame(() =>
        document.querySelector(`[data-ann-id="${next.row.annotationId}"]`)?.scrollIntoView({ block: "nearest" }),
      )
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [panel, annotationItems, targetFor])

  // Close the panel when its annotation leaves the list.
  useEffect(() => {
    if (panel && !annotationItems.some((it) => it.row.annotationId === panel.annotationId)) setPanel(null)
  }, [annotationItems, panel])

  // The panel docks in the width the table leaves free, dropping the columns it repeats first
  // if it must (same widths as the table: `annotationsTableLayout`); else it floats as a sheet.
  const tableFull = annotationsTableLayout({ geneCount: geneColumns.length, narrow, lean: false }).width
  const tableLean = annotationsTableLayout({ geneCount: geneColumns.length, narrow, lean: true }).width
  const fitsFull = rootW - tableFull >= PANEL_MIN_W
  const fitsLean = rootW - tableLean >= PANEL_MIN_W
  const panelDocked = !narrow && (fitsFull || fitsLean)
  const panelLean = Boolean(panel) && panelDocked && !fitsFull
  const panelW = panelDocked
    ? Math.min(PANEL_MAX_W, rootW - (fitsFull ? tableFull : tableLean))
    : Math.min(PANEL_MAX_W, Math.max(PANEL_MIN_W, rootW - 24))

  // --- Selection ------------------------------------------------------------------------
  const [busyRows, setBusyRows] = useState<Set<string>>(() => new Set())
  const selectTerms = scopedTerms.length ? scopedTerms : activeTerms

  const rowNames = useCallback(
    (item: ScoredAnnotation) => {
      const matched = new Set(item.row.matchedTerms)
      const alias = new Set(item.row.aliasTerms ?? [])
      return selectTerms.filter((t) => matched.has(t.termIndex) || alias.has(t.termIndex)).map((t) => t.name)
    },
    [selectTerms],
  )

  const rowSelection = useCallback(
    (item: ScoredAnnotation): RowSelection => {
      const names = rowNames(item)
      const have = names.filter((n) => pinnedKeySet.has(pinKey(item.row.annotationId, n))).length
      if (!names.length) return { state: "none", count: 0 }
      if (have === names.length) return { state: "all", count: names.length }
      return { state: have ? "some" : "none", count: names.length - have }
    },
    [rowNames, pinnedKeySet],
  )

  const runPin = useCallback(
    async (targets: PinTarget[], busyIds: string[]) => {
      const room = Math.max(0, MAX_PINS - useCompareStore.getState().pins.length)
      if (!room) {
        toast.error(`Selection is full (${MAX_PINS} gene models)`)
        return
      }
      if (!targets.length) return
      const before = [...useCompareStore.getState().pins]
      setBusyRows((s) => new Set([...s, ...busyIds]))
      try {
        const result = await resolveAndPinMany(targets, room)
        if (!result.pinned) {
          toast.message(result.missing.length ? `Nothing added · ${result.missing.length} not readable` : "Nothing new to add")
          return
        }
        const leftOut = targets.reduce((n, t) => n + t.geneNames.length, 0) - result.pinned
        toast.message(
          `Added ${result.pinned} gene model${result.pinned === 1 ? "" : "s"}${leftOut > 0 && result.truncated ? ` · ${leftOut} left out, the selection holds ${MAX_PINS}` : ""}`,
          {
            action: { label: "Open Selection", onClick: onOpenSelection },
            cancel: { label: "Undo", onClick: () => useCompareStore.getState().setPins(before) },
          },
        )
      } finally {
        setBusyRows((s) => {
          const next = new Set(s)
          for (const id of busyIds) next.delete(id)
          return next
        })
      }
    },
    [onOpenSelection],
  )

  const unpinNames = useCallback((pairs: { annotationId: string; name: string }[]) => {
    const before = [...useCompareStore.getState().pins]
    let removed = 0
    for (const p of pairs) removed += useCompareStore.getState().unpinMatching(p.annotationId, p.name)
    if (removed) {
      toast.message(`Removed ${removed} gene model${removed === 1 ? "" : "s"}`, {
        cancel: { label: "Undo", onClick: () => useCompareStore.getState().setPins(before) },
      })
    }
  }, [])

  const onToggleRow = useCallback(
    (item: ScoredAnnotation) => {
      const names = rowNames(item)
      const sel = rowSelection(item)
      if (sel.state === "all") {
        unpinNames(names.map((name) => ({ annotationId: item.row.annotationId, name })))
        return
      }
      const missing = names.filter((n) => !pinnedKeySet.has(pinKey(item.row.annotationId, n)))
      void runPin(
        [{ annotationId: item.row.annotationId, species: item.speciesLabel, source: item.row.source, geneNames: missing }],
        [item.row.annotationId],
      )
    },
    [rowNames, rowSelection, pinnedKeySet, runPin, unpinNames],
  )

  const rowsWithTerm = useCallback(
    (term: ResolvedTerm) =>
      annotationItems.filter(
        (it) => it.row.matchedTerms.includes(term.termIndex) || (it.row.aliasTerms ?? []).includes(term.termIndex),
      ),
    [annotationItems],
  )

  const geneSelection = useCallback(
    (term: ResolvedTerm): GeneColumnSelection => {
      const list = rowsWithTerm(term)
      const have = list.filter((it) => pinnedKeySet.has(pinKey(it.row.annotationId, term.name))).length
      const room = Math.max(0, MAX_PINS - pins.length)
      return {
        state: list.length && have === list.length ? "all" : have ? "some" : "none",
        rows: list.length,
        adds: Math.min(room, list.length - have),
      }
    },
    [rowsWithTerm, pinnedKeySet, pins.length],
  )

  const onToggleGene = useCallback(
    (term: ResolvedTerm) => {
      const list = rowsWithTerm(term)
      const sel = geneSelection(term)
      if (sel.state === "all") {
        unpinNames(list.map((it) => ({ annotationId: it.row.annotationId, name: term.name })))
        return
      }
      const todo = list.filter((it) => !pinnedKeySet.has(pinKey(it.row.annotationId, term.name)))
      void runPin(
        todo.map((it) => ({ annotationId: it.row.annotationId, species: it.speciesLabel, source: it.row.source, geneNames: [term.name] })),
        todo.slice(0, sel.adds).map((it) => it.row.annotationId),
      )
    },
    [rowsWithTerm, geneSelection, pinnedKeySet, runPin, unpinNames],
  )

  // --- Filters --------------------------------------------------------------------------
  const showReset = useMemo(() => {
    if (hasExcludedNames) return true
    if (listFilters.includeTaxids.length) return true
    if (listFilters.includeNames.length) return true
    if (listFilters.includeCells.length) return true
    if (sources.size < ALL_SOURCE_CODES.length) return true
    if (coverage != null && !isDefaultCoverageRange(coverage, termCount)) return true
    if (release != null) return true
    if (keep !== "all") return true
    if (!isDefaultAnnotationsSort(sort, sortDir)) return true
    if (search.trim()) return true
    if (lengthRange || lengthSort) return true
    return false
  }, [hasExcludedNames, listFilters, sources, coverage, release, termCount, keep, sort, sortDir, search, lengthRange, lengthSort])

  const onResetAll = useCallback(() => {
    setLengthRange(null)
    setLengthSort(null)
    onReset()
  }, [onReset])

  const onSortColumnClick = useCallback(
    (key: AnnotationsSort) => {
      setLengthSort(null)
      const next = cycleAnnotationsSort({ sort, sortDir }, key)
      onSortChange(next.sort, next.sortDir)
    },
    [sort, sortDir, onSortChange],
  )

  const onLengthSortClick = useCallback(
    () => setLengthSort((s) => (s === "desc" ? "asc" : s === "asc" ? null : "desc")),
    [],
  )

  const taxonLabel = useCallback(
    (id: string) => (id === SCOPE_CELL_TAXID ? "All clades" : (taxonIndex.get(id)?.scientific_name ?? id)),
    [taxonIndex],
  )

  const lengthValues = useMemo(() => (points ? [...points.values()].map((p) => p.length) : null), [points])

  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}>
      <GenesAnnotationsToolbar
        download={download}
        search={search}
        onSearchChange={onSearchChange}
        keep={keep}
        onKeepChange={onKeepChange}
        sources={sources}
        sourceCounts={sourceCounts}
        onToggleSource={onToggleSource}
        termCount={termCount}
        coverage={coverage}
        onCoverageChange={onCoverageChange}
        matchedCounts={matchedCounts}
        release={release}
        onReleaseChange={onReleaseChange}
        releaseBins={releaseBins}
        listFilters={listFilters}
        taxonLabel={taxonLabel}
        onPatchListFilters={onPatchListFilters}
        showReset={showReset}
        onReset={onResetAll}
        lengthValues={oneGene ? lengthValues : null}
        lengthRange={lengthRange}
        onLengthRangeChange={setLengthRange}
        narrow={narrow}
      />

      <div ref={rootRef} className="relative flex min-h-0 flex-1 overflow-hidden">
        {loading && !pipeline ? (
          <GenesTableSkeleton />
        ) : !annotationItems.length ? (
          <GenesStateCard
            icon={<FileText />}
            title="No annotations match"
            hint="Try clearing the source, found, release, length, keep or search filters."
            action={
              showReset ? (
                <Button type="button" variant="outline" size="sm" onClick={onResetAll}>
                  Reset filters
                </Button>
              ) : null
            }
          />
        ) : (
          <GenesAnnotationsTable
            className="min-w-0"
            rows={shownRows}
            geneColumns={geneColumns}
            termCount={termCount}
            pinnedKeys={pinnedKeySet}
            sort={sort}
            sortDir={sortDir}
            onSortColumnClick={onSortColumnClick}
            lengthSort={lengthSort}
            onLengthSortClick={onLengthSortClick}
            onOpenRow={onOpenRow}
            openId={panel?.annotationId ?? null}
            rowSelection={rowSelection}
            onToggleRow={onToggleRow}
            geneSelection={geneSelection}
            onToggleGene={onToggleGene}
            busyRows={busyRows}
            points={oneGene ? points : null}
            loci={oneGene ? loci : null}
            lociFetching={lociFetching}
            onRetryLoci={lociError ? () => void refetchLoci() : null}
            onVisibleIdsChange={setVisibleIds}
            panelOpen={panelLean}
            narrow={narrow}
          />
        )}

        {panel ? (
          <GenesAnnotationPanel
            target={panel}
            adapter={adapter}
            activeNames={activeNames}
            termCount={termCount}
            onClose={() => setPanel(null)}
            className={cn(
              panelDocked
                ? "shrink-0"
                : "absolute inset-y-0 right-0 z-30 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.25)]",
            )}
            style={{ width: panelW }}
          />
        ) : null}
      </div>
    </div>
  )
}
