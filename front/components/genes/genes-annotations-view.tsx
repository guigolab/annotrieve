"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { FileText, GitCompareArrows } from "lucide-react"

import { getAnnotation } from "@/lib/api/annotations"
import { toPortalAnnotation } from "@/lib/annotation-display"
import { useGenesNotice } from "@/lib/genes/notice"
import { buildSpeciesRows } from "@/lib/genes/species-rows"
import { useUIStore } from "@/lib/stores/ui"
import { GenesAnnotationBanner, useBannerPlacement } from "@/components/genes/genes-annotation-banner"
import { GenesAnnotationsTable, RowDetails, RowFasta } from "@/components/genes/genes-annotations-table"
import { GenesAnnotationsToolbar } from "@/components/genes/genes-annotations-toolbar"
import { Button } from "@/components/ui/button"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import type { FlatTreeNode } from "@/lib/api/taxons"
import { annotationOfRef } from "@/lib/genes/compare-set"
import { poolOf } from "@/lib/genes/dataset"
import { useDataset } from "@/lib/genes/dataset-store"
import {
  cycleAnnotationsSort,
  DEFAULT_KEEP,
  isDefaultAnnotationsSort,
  type AnnotationsSort,
  type AnnotationsSortDir,
  type KeepPolicy,
} from "@/lib/genes/annotations-controls"
import { ALL_SOURCE_CODES, SCOPE_CELL_TAXID } from "@/lib/genes/filters"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import type { GenesListFilters } from "@/lib/genes/list-filters"
import type { LengthFilter } from "@/lib/hooks/use-length-filter"
import { usePhone } from "@/lib/hooks/use-media-query"
import { useTextScale } from "@/lib/hooks/use-text-scale"
import { cn } from "@/lib/utils"

/** Stable empties so memo deps do not churn while the pipeline is null. */
const NO_ITEMS: ScoredAnnotation[] = []
const NO_OTHERS = new Map<number, ScoredAnnotation[]>()

/** Filters and view options shown in the toolbar. */
export interface GenesAnnotationsControls {
  listFilters: GenesListFilters
  onPatchListFilters: (patch: Partial<GenesListFilters>) => void
  sources: Set<number>
  sourceCounts: Map<number, number>
  onToggleSource: (code: number) => void
  /** Annotations the list leaves out because they have the genes only as aliases (the list says so). */
  aliasOnly?: number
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
  /** The one-gene length filter, from the page (`useLengthFilter`); it carries the list's rows. */
  length: LengthFilter
  /** Non-empty when URL/memory excludeTerms mask is active. */
  hasExcludedNames?: boolean
  taxonIndex: Map<string, FlatTreeNode>
  controls: GenesAnnotationsControls
  sorting: GenesAnnotationsSorting
  /** This tab's Download button (built by the page, which knows the scope). */
  download?: ReactNode
  /** Go to the Compare tab. */
  onCompare: () => void
  loading?: boolean
  /** Tells the page whether the gene panel is open (it folds the heatmap when there is no room for both). */
  onDetailOpenChange?: (open: boolean) => void
  /** Bump to close the gene panel from outside. */
  closeDetailSignal?: number
  className?: string
}

export function GenesAnnotationsView({
  length,
  hasExcludedNames,
  controls,
  sorting,
  download,
  onCompare,
  taxonIndex,
  loading,
  onDetailOpenChange,
  closeDetailSignal = 0,
  className,
}: GenesAnnotationsViewProps) {
  const {
    listFilters,
    onPatchListFilters,
    sources,
    sourceCounts,
    onToggleSource,
    aliasOnly = 0,
    keep,
    onKeepChange,
    search,
    onSearchChange,
    onReset,
  } = controls
  const { sort, sortDir, onSortChange } = sorting
  const narrow = usePhone()
  const textScale = useTextScale()
  const autoPlacement = useBannerPlacement()
  // The card docks by the room there really is: the heatmap may be open beside the list.
  const areaRef = useRef<HTMLDivElement>(null)
  const [areaW, setAreaW] = useState(0)
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setAreaW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // 740: the narrowest panel (384) beside the narrowest usable list (356).
  const placement = autoPlacement === "sheet" ? autoPlacement : areaW >= 740 * textScale ? "docked" : "overlay"
  const {
    activeTerms,
    geneColumns,
    oneGene,
    points,
    range: lengthRange,
    sort: lengthSort,
    setRange: setLengthRange,
    setSort: setLengthSort,
    clear: clearLength,
    blocked: lengthBlocked,
    retry: retryLengths,
  } = length
  const pipeline = length.pipeline
  const annotationItems = pipeline?.annotations ?? NO_ITEMS

  // Species rows start collapsed; opening one lists its annotations.
  const [openSpecies, setOpenSpecies] = useState<Set<number>>(() => new Set())
  const [allOthers, setAllOthers] = useState<Set<number>>(() => new Set())
  const onShowAllOthers = useCallback((speciesId: number) => setAllOthers((cur) => new Set(cur).add(speciesId)), [])
  const onToggleSpecies = useCallback((speciesId: number) => {
    // A species opens on its first few again, whatever was shown when it was closed.
    setAllOthers((cur) => new Set([...cur].filter((id) => id !== speciesId)))
    setOpenSpecies((cur) => {
      const next = new Set(cur)
      if (next.has(speciesId)) next.delete(speciesId)
      else next.add(speciesId)
      return next
    })
  }, [])
  // What the rows are sorted by, so a species shows its first annotation in that order. None in
  // the default order, nor by species name: there its best annotation leads.
  const sortValue = useMemo(() => {
    if (lengthSort && points) return (it: ScoredAnnotation) => points.get(it.row.annotationId)?.length
    if (sort === "release") return (it: ScoredAnnotation) => it.row.releaseDate
    if (sort === "source") return (it: ScoredAnnotation) => it.row.source
    if (sort === "coverage" && sortDir === "asc") return (it: ScoredAnnotation) => it.k
    return undefined
  }, [lengthSort, points, sort, sortDir])
  const displayRows = useMemo(
    () => buildSpeciesRows(annotationItems, pipeline?.othersBySpecies ?? NO_OTHERS, openSpecies, sortValue, allOthers),
    [annotationItems, pipeline?.othersBySpecies, openSpecies, sortValue, allOthers],
  )

  // --- Ticked rows: the dataset "Get sequences" can narrow to --------------------------------
  const selected = useDataset((st) => st.selected)
  const toggleRow = useDataset((st) => st.toggle)
  const pickedGenes = useDataset((st) => st.genes)
  const toggleGene = useDataset((st) => st.toggleGene)
  const setManySelected = useDataset((st) => st.setMany)
  // Clears every tick, rows the search or a filter hides now included.
  const clearSelected = useDataset((st) => st.clear)
  const pool = useMemo(() => poolOf(annotationItems, pipeline?.othersBySpecies ?? NO_OTHERS), [annotationItems, pipeline?.othersBySpecies])
  const listedIds = useMemo(() => annotationItems.map((it) => it.row.annotationId), [annotationItems])
  const listedTicked = useMemo(() => listedIds.filter((id) => selected.has(id)).length, [listedIds, selected])
  const allChecked: boolean | "indeterminate" =
    listedTicked === 0 ? false : listedTicked === listedIds.length ? true : "indeterminate"
  const onToggleAll = useCallback(() => setManySelected(listedIds, allChecked !== true), [setManySelected, listedIds, allChecked])

  // --- Annotation banner ---------------------------------------------------------------------
  // A row opens the banner: your genes in that annotation, each with a compare tick.
  const [activeId, setActiveId] = useState<string | null>(null)
  const [bannerH, setBannerH] = useState(0)
  const active = useMemo(() => (activeId ? pool.find((it) => it.row.annotationId === activeId) ?? null : null), [pool, activeId])
  const onOpenRow = useCallback((item: ScoredAnnotation) => {
    setActiveId((cur) => (cur === item.row.annotationId ? null : item.row.annotationId))
  }, [])
  useEffect(() => {
    // The panel is drawn only while its annotation is in the list: a search can hide it.
    onDetailOpenChange?.(active != null)
  }, [active, onDetailOpenChange])
  useEffect(() => {
    if (closeDetailSignal) setActiveId(null)
  }, [closeDetailSignal])
  const closeBanner = useCallback(() => {
    setActiveId(null)
    // Keyboard focus goes back to the row the panel was opened from.
    if (activeId) areaRef.current?.querySelector<HTMLElement>(`[data-ann-id="${CSS.escape(activeId)}"]`)?.focus({ preventScroll: true })
  }, [activeId])

  // The annotation's overview sheet, the same one the Annotations page uses.
  const openRightSidebar = useUIStore((st) => st.openRightSidebar)
  const openDetails = useCallback(
    async (item: ScoredAnnotation) => {
      useGenesNotice.getState().dismiss()
      try {
        const annotation = toPortalAnnotation(await getAnnotation(item.row.annotationId))
        if (!annotation) throw new Error("annotation not readable")
        openRightSidebar("file-overview", { annotation })
      } catch {
        useGenesNotice.getState().notify("Could not open the annotation details. Try again.")
      }
    },
    [openRightSidebar],
  )

  // Annotations with some of their genes (not all) in Compare: their box is partly filled.
  const partial = useMemo(() => {
    const out = new Set<string>()
    for (const ref of pickedGenes) out.add(annotationOfRef(ref))
    return out
  }, [pickedGenes])
  const compareSet = useMemo(() => ({ ticked: selected, genes: pickedGenes }), [selected, pickedGenes])
  const compareAnnotations = useMemo(() => new Set([...selected, ...partial]).size, [selected, partial])
  // --- Filters --------------------------------------------------------------------------
  const showReset = useMemo(() => {
    if (hasExcludedNames) return true
    if (listFilters.includeTaxids.length) return true
    if (listFilters.includeNames.length) return true
    if (listFilters.includeCells.length) return true
    if (sources.size < ALL_SOURCE_CODES.length) return true
    if (keep !== DEFAULT_KEEP) return true
    if (!isDefaultAnnotationsSort(sort, sortDir)) return true
    if (search.trim()) return true
    if (lengthRange || lengthSort) return true
    return false
  }, [hasExcludedNames, listFilters, sources, keep, sort, sortDir, search, lengthRange, lengthSort])

  const onResetAll = useCallback(() => {
    clearLength()
    onReset()
  }, [clearLength, onReset])

  const onSortColumnClick = useCallback(
    (key: AnnotationsSort) => {
      setLengthSort(null)
      const next = cycleAnnotationsSort({ sort, sortDir }, key)
      onSortChange(next.sort, next.sortDir)
    },
    [sort, sortDir, onSortChange, setLengthSort],
  )

  const onLengthSortClick = useCallback(
    () => setLengthSort(lengthSort === "desc" ? "asc" : lengthSort === "asc" ? null : "desc"),
    [lengthSort, setLengthSort],
  )

  const taxonLabel = useCallback(
    (id: string) => (id === SCOPE_CELL_TAXID ? "All clades" : (taxonIndex.get(id)?.scientific_name ?? id)),
    [taxonIndex],
  )

  const lengthValues = useMemo(() => (points ? [...points.values()].map((p) => p.length) : null), [points])

  const toolbar = (
    <GenesAnnotationsToolbar
      download={download}
      compare={
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9 gap-1.5 px-2.5 text-[13px]"
            disabled={!compareAnnotations}
            onClick={onCompare}
            title={compareAnnotations ? "Draw the selected annotations and genes in the Compare tab" : "Tick annotations to compare them"}
          >
            <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
            Compare{compareAnnotations ? ` · ${compareAnnotations.toLocaleString()}` : ""}
          </Button>
          {selected.size || pickedGenes.size ? (
            <Button type="button" size="sm" variant="ghost" className="h-9 px-2.5 text-[13px] text-muted-foreground" onClick={clearSelected} title="Untick every annotation and gene, including those the search hides">
              Clear
            </Button>
          ) : null}
        </>
      }
      search={search}
      onSearchChange={onSearchChange}
      keep={keep}
      onKeepChange={onKeepChange}
      shownCount={annotationItems.length}
      candidateCount={Math.max(annotationItems.length, pipeline?.candidateTotal ?? 0)}
      sources={sources}
      sourceCounts={sourceCounts}
      onToggleSource={onToggleSource}
      listFilters={listFilters}
      taxonLabel={taxonLabel}
      onPatchListFilters={onPatchListFilters}
      showReset={showReset}
      onReset={onResetAll}
      lengthValues={oneGene ? lengthValues : null}
      lengthRange={lengthRange}
      onLengthRangeChange={setLengthRange}
      narrow={narrow}
      className="px-3 lg:px-4"
      loading={!pipeline}
    />
  )
  const list = (
    <div id="genes-annotations-list" tabIndex={-1} className="relative flex min-w-0 flex-1 overflow-hidden outline-none">
    {(loading && !pipeline) || lengthBlocked === "loading" ? (
      <GenesTableSkeleton />
    ) : lengthBlocked === "failed" ? (
      <GenesStateCard
        icon={<FileText />}
        title="Could not load gene lengths"
        hint="Your length filter can't be applied until they load."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" size="sm" onClick={() => void retryLengths()}>
              Retry
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setLengthRange(null)}>
              Remove length filter
            </Button>
          </div>
        }
      />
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
        onDetails={openDetails}
        activeId={active?.row.annotationId ?? null}
        bottomInset={active && placement === "sheet" ? bannerH : 0}
        onToggleSpecies={onToggleSpecies}
        onShowAllOthers={onShowAllOthers}
        selected={selected}
        partial={partial}
        onToggleRow={toggleRow}
        allChecked={allChecked}
        onToggleAll={onToggleAll}
        compact={Boolean(active) && placement === "docked"}
      />
    )}
    </div>
  )
  const bannerEl = active ? (
      <GenesAnnotationBanner
        key={active.row.annotationId}
        placement={placement}
        item={active}
        terms={activeTerms}
        compareSet={compareSet}
        onToggleGene={(localId, siblings) => toggleGene(active.row.annotationId, localId, siblings)}
        onClose={closeBanner}
        onHeight={placement === "sheet" ? setBannerH : undefined}
        card={{
          allInCompare: selected.has(active.row.annotationId),
          onToggleAll: () => toggleRow(active.row.annotationId),
          actions: (
            <>
              <RowFasta item={active} geneColumns={activeTerms} />
              <RowDetails item={active} onDetails={openDetails} />
            </>
          ),
        }}
      />
  ) : null

  // The panel is a column of the page, as tall as the toolbar and the list together.
  return (
    <div ref={areaRef} className={cn("relative flex min-h-0 flex-1 overflow-hidden", className)}>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {toolbar}
        {aliasOnly > 0 ? (
          <p className="px-3 pb-1.5 text-xs text-muted-foreground lg:px-4" role="note">
            {aliasOnly.toLocaleString()} more annotation{aliasOnly === 1 ? " has" : "s have"} your genes only as aliases, so {aliasOnly === 1 ? "it is" : "they are"} not listed.
          </p>
        ) : null}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">{list}</div>
      </div>
      {bannerEl}
    </div>
  )
}
