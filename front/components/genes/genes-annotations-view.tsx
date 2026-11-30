"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { FileText } from "lucide-react"
import { toast } from "sonner"

import { getAnnotation } from "@/lib/api/annotations"
import { toPortalAnnotation } from "@/lib/annotation-display"
import { buildSpeciesRows } from "@/lib/genes/species-rows"
import { useUIStore } from "@/lib/stores/ui"
import { GenesAnnotationsTable } from "@/components/genes/genes-annotations-table"
import { GenesAnnotationsToolbar, type LengthRange } from "@/components/genes/genes-annotations-toolbar"
import { GenesSelectionMenu, type GeneSelectionState } from "@/components/genes/genes-selection-menu"
import { Button } from "@/components/ui/button"
import { GenesSelectionBar } from "@/components/genes/genes-selection-bar"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import type { FlatTreeNode } from "@/lib/api/taxons"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import { MAX_PINS, useCompareStore } from "@/lib/genes/compare-store"
import { bestChangesList, bestIds, countSequences, poolOf } from "@/lib/genes/dataset"
import { useDataset } from "@/lib/genes/dataset-store"
import {
  pinKey,
  pinnedKeys as pinnedKeysFn,
  resolveAndPinMany,
  type PinTarget,
} from "@/lib/genes/pin-gene"
import {
  cycleAnnotationsSort,
  DEFAULT_KEEP,
  isDefaultAnnotationsSort,
  type AnnotationsSort,
  type AnnotationsSortDir,
  type KeepPolicy,
} from "@/lib/genes/annotations-controls"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import type { CoverageRange } from "@/lib/genes/coverage"
import { isDefaultCoverageRange } from "@/lib/genes/coverage"
import { ALL_SOURCE_CODES, SCOPE_CELL_TAXID } from "@/lib/genes/filters"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import type { GenesListFilters } from "@/lib/genes/list-filters"
import type { ReleaseYears } from "@/lib/genes/release"
import { useListIntent } from "@/lib/genes/list-intent"
import { orderTermsAsTyped } from "@/lib/genes/typed-order"
import { usePhone } from "@/lib/hooks/use-media-query"
import { useOneGenePoints } from "@/lib/hooks/use-one-gene-columns"
import { cn } from "@/lib/utils"

/** Stable empties so memo deps do not churn while the pipeline is null. */
const NO_ITEMS: ScoredAnnotation[] = []
const NO_BINS: AnnotationsPipelineResult["releaseBins"] = []
const NO_OTHERS = new Map<number, ScoredAnnotation[]>()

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
  /** The names as typed: the gene columns follow this order, as in Presence and Length. */
  queryNames: string[]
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
  activeTerms: serverTerms,
  queryNames,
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
  const activeTerms = useMemo(
    () => orderTermsAsTyped(serverTerms, queryNames, adapter?.terms),
    [serverTerms, queryNames, adapter],
  )
  const listed = pipeline?.annotations ?? NO_ITEMS
  const releaseBins = pipeline?.releaseBins ?? NO_BINS

  // A one-gene chip (Metazoa × EGFR) shows that gene's length and copies.
  const scoped = useMemo(() => scopedGeneNames(listFilters), [listFilters])
  const scopedTerms = useMemo(
    () => (scoped.length ? activeTerms.filter((t) => scoped.includes(t.id) || scoped.includes(t.name.toLowerCase())) : activeTerms),
    [activeTerms, scoped],
  )
  const geneColumns = scopedTerms.length === 1 ? scopedTerms : activeTerms
  const oneGene = geneColumns.length === 1 ? geneColumns[0]! : null

  // --- One gene: every row's length ---------------------------------------------------------
  const { points } = useOneGenePoints({
    enabled: Boolean(oneGene),
    gene: oneGene?.name ?? null,
    includeTaxids,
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

  const annotationItems = useMemo(() => {
    if (!oneGene || !points || (!lengthRange && !lengthSort)) return listed
    let list = listed
    if (lengthRange) {
      list = list.filter((it) => {
        const p = points.get(it.row.annotationId)
        return p != null && p.length >= lengthRange.min && p.length <= lengthRange.max
      })
    }
    if (lengthSort) {
      const sign = lengthSort === "asc" ? 1 : -1
      const len = (it: ScoredAnnotation) => points.get(it.row.annotationId)?.length ?? Infinity
      list = [...list].sort((a, b) => sign * (len(a) - len(b)))
    }
    return list
  }, [listed, oneGene, points, lengthRange, lengthSort])

  // Species rows start collapsed; opening one lists its annotations.
  const [openSpecies, setOpenSpecies] = useState<Set<number>>(() => new Set())
  const onToggleSpecies = useCallback((speciesId: number) => {
    setOpenSpecies((cur) => {
      const next = new Set(cur)
      if (next.has(speciesId)) next.delete(speciesId)
      else next.add(speciesId)
      return next
    })
  }, [])
  const displayRows = useMemo(
    () => buildSpeciesRows(annotationItems, pipeline?.othersBySpecies ?? NO_OTHERS, openSpecies),
    [annotationItems, pipeline?.othersBySpecies, openSpecies],
  )

  // --- Ticked rows: the dataset "Get sequences" can narrow to --------------------------------
  const selected = useDataset((st) => st.selected)
  const toggleRow = useDataset((st) => st.toggle)
  const setManySelected = useDataset((st) => st.setMany)
  const replaceSelected = useDataset((st) => st.replace)
  const clearSelected = useDataset((st) => st.clear)
  const openDrawer = useDataset((st) => st.openDrawer)
  const pool = useMemo(() => poolOf(annotationItems, pipeline?.othersBySpecies ?? NO_OTHERS), [annotationItems, pipeline?.othersBySpecies])
  const ticked = useMemo(() => pool.filter((it) => selected.has(it.row.annotationId)), [pool, selected])
  const tickedSequences = useMemo(() => countSequences(ticked), [ticked])
  const listedIds = useMemo(() => annotationItems.map((it) => it.row.annotationId), [annotationItems])
  const listedTicked = useMemo(() => listedIds.filter((id) => selected.has(id)).length, [listedIds, selected])
  const allChecked: boolean | "indeterminate" =
    listedTicked === 0 ? false : listedTicked === listedIds.length ? true : "indeterminate"
  const onToggleAll = useCallback(() => setManySelected(listedIds, allChecked !== true), [setManySelected, listedIds, allChecked])
  const canBest = useMemo(() => bestChangesList(annotationItems), [annotationItems])

  // --- Annotation sheet ----------------------------------------------------------------
  // A row opens the shared annotation sheet on its Genes tab, with this row's genes of the query.
  const openRightSidebar = useUIStore((st) => st.openRightSidebar)
  const onOpenRow = useCallback(
    async (item: ScoredAnnotation) => {
      const matched = new Set(item.row.matchedTerms)
      const alias = new Set((item.row.aliasTerms ?? []).filter((t) => !matched.has(t)))
      const has = geneColumns.filter((c) => matched.has(c.termIndex) || alias.has(c.termIndex))
      try {
        const annotation = toPortalAnnotation(await getAnnotation(item.row.annotationId))
        if (!annotation) throw new Error("annotation not readable")
        openRightSidebar("file-overview", {
          annotation,
          geneContext: {
            names: has.map((c) => c.name),
            aliasNames: has.filter((c) => alias.has(c.termIndex)).map((c) => c.name),
            focus: null,
          },
        })
      } catch {
        toast.error("Could not open this annotation")
      }
    },
    [geneColumns, openRightSidebar],
  )

  // --- Selection ------------------------------------------------------------------------
  const selectTerms = scopedTerms.length ? scopedTerms : activeTerms

  const runPin = useCallback(
    async (targets: PinTarget[]) => {
      const room = Math.max(0, MAX_PINS - useCompareStore.getState().pins.length)
      if (!room) {
        toast.error(`The comparison is full (${MAX_PINS} gene models)`)
        return
      }
      if (!targets.length) return
      const before = [...useCompareStore.getState().pins]
      {
        const result = await resolveAndPinMany(targets, room)
        if (!result.pinned) {
          toast.message(result.missing.length ? `Nothing added · ${result.missing.length} not readable` : "Nothing new to add")
          return
        }
        const leftOut = targets.reduce((n, t) => n + t.geneNames.length, 0) - result.pinned
        toast.message(
          `Added ${result.pinned} gene model${result.pinned === 1 ? "" : "s"}${leftOut > 0 && result.truncated ? ` · ${leftOut} left out, the comparison holds ${MAX_PINS}` : ""}`,
          {
            action: { label: "Open compare", onClick: onOpenSelection },
            cancel: { label: "Undo", onClick: () => useCompareStore.getState().setPins(before) },
          },
        )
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

  const rowsWithTerm = useCallback(
    (term: ResolvedTerm) =>
      annotationItems.filter(
        (it) => it.row.matchedTerms.includes(term.termIndex) || (it.row.aliasTerms ?? []).includes(term.termIndex),
      ),
    [annotationItems],
  )

  const geneSelection = useCallback(
    (term: ResolvedTerm): GeneSelectionState => {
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
    if (keep !== DEFAULT_KEEP) return true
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
        selectionMenu={
          selectTerms.length ? (
            <GenesSelectionMenu genes={selectTerms} selectionOf={geneSelection} onToggle={onToggleGene} pinCount={pins.length} />
          ) : null
        }
        download={download}
        search={search}
        onSearchChange={onSearchChange}
        keep={keep}
        onKeepChange={onKeepChange}
        shownCount={annotationItems.length}
        candidateCount={Math.max(annotationItems.length, pipeline?.candidateTotal ?? 0)}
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

      {ticked.length ? (
        <GenesSelectionBar
          annotations={ticked.length}
          sequences={tickedSequences}
          canSelectBest={canBest}
          onSelectBest={() => replaceSelected(bestIds(annotationItems))}
          onClear={clearSelected}
          onGet={() => openDrawer("selected")}
        />
      ) : null}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {loading && !pipeline ? (
          <GenesTableSkeleton />
        ) : !annotationItems.length ? (
          <GenesStateCard
            icon={<FileText />}
            title="No annotations match"
            hint="Try clearing the filters, or show all annotations instead of the best per species."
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
            rows={displayRows}
            geneColumns={geneColumns}
            oneGene={Boolean(oneGene)}
            points={oneGene ? points : null}
            sort={sort}
            sortDir={sortDir}
            onSortColumnClick={onSortColumnClick}
            lengthSort={lengthSort}
            onLengthSortClick={onLengthSortClick}
            onOpenRow={onOpenRow}
            onToggleSpecies={onToggleSpecies}
            selected={selected}
            onToggleRow={toggleRow}
            allChecked={allChecked}
            onToggleAll={onToggleAll}
          />
        )}
      </div>
    </div>
  )
}
