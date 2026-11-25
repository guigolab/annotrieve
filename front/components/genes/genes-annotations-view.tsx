"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { FileText } from "lucide-react"
import { toast } from "sonner"

import { GenesAnnotationsTable } from "@/components/genes/genes-annotations-table"
import { GenesAnnotationsToolbar } from "@/components/genes/genes-annotations-toolbar"
import {
  GenesGenePeekPopover,
  type GenePeekState,
} from "@/components/genes/genes-gene-peek-popover"
import { Button } from "@/components/ui/button"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import type { FlatTreeNode } from "@/lib/api/taxons"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import { useCompareStore } from "@/lib/genes/compare-store"
import {
  pinKey,
  pinnedKeys as pinnedKeysFn,
  resolveAndTogglePin,
  resolveGenesByName,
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
import { ALL_SOURCE_CODES } from "@/lib/genes/filters"
import type { GenesListFilters } from "@/lib/genes/list-filters"
import type { ReleaseYears } from "@/lib/genes/release"
import { cn } from "@/lib/utils"

/** Stable empty list so memo deps on `rows` do not churn while the pipeline is null. */
const NO_ROWS: AnnotationsPipelineResult["rows"] = []
const NO_BINS: AnnotationsPipelineResult["releaseBins"] = []

/** Pointer must rest on a tile this long before the preview opens. */
const PEEK_OPEN_DELAY_MS = 250
/** Moving between neighbouring tiles while a preview is open switches faster. */
const PEEK_SWITCH_DELAY_MS = 80
/** Grace period to cross from the tile onto the card. */
const PEEK_CLOSE_DELAY_MS = 200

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
  /** The view's Download menu, shown at the end of the toolbar. */
  toolbarTrailing?: ReactNode
  adapter: GenesHitsAdapter | null
  /** Non-empty when URL/memory excludeTerms mask is active. */
  hasExcludedNames?: boolean
  taxonIndex: Map<string, FlatTreeNode>
  pipeline: AnnotationsPipelineResult | null
  activeTerms: ResolvedTerm[]
  activeNames: string[]
  termCount: number
  controls: GenesAnnotationsControls
  sorting: GenesAnnotationsSorting
  loading?: boolean
  className?: string
}

export function GenesAnnotationsView({
  adapter,
  hasExcludedNames,
  pipeline,
  activeTerms,
  activeNames,
  termCount,
  controls,
  toolbarTrailing,
  sorting,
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
  const [genePeek, setGenePeek] = useState<GenePeekState | null>(null)
  const [pendingPinKeys, setPendingPinKeys] = useState<Set<string>>(
    () => new Set(),
  )
  // The ref is the source of truth (readable synchronously); the state mirrors it for render.
  const pendingRef = useRef<Set<string>>(new Set())
  const beginPending = useCallback((key: string) => {
    if (pendingRef.current.has(key)) return false
    pendingRef.current.add(key)
    setPendingPinKeys(new Set(pendingRef.current))
    return true
  }, [])
  const endPending = useCallback((key: string) => {
    if (!pendingRef.current.delete(key)) return
    setPendingPinKeys(new Set(pendingRef.current))
  }, [])
  const pins = useCompareStore((s) => s.pins)
  const rows = pipeline?.rows ?? NO_ROWS
  const releaseBins = pipeline?.releaseBins ?? NO_BINS

  const pinnedKeySet = useMemo(() => pinnedKeysFn(pins), [pins])

  const showReset = useMemo(() => {
    if (hasExcludedNames) return true
    if (listFilters.includeTaxids.length) return true
    if (listFilters.includeNames.length) return true
    if (listFilters.includeCells.length) return true
    if (sources.size < ALL_SOURCE_CODES.length) return true
    if (coverage != null && !isDefaultCoverageRange(coverage, termCount))
      return true
    if (release != null) return true
    if (keep !== "all") return true
    if (!isDefaultAnnotationsSort(sort, sortDir)) return true
    if (search.trim()) return true
    return false
  }, [
    hasExcludedNames,
    listFilters,
    sources,
    coverage,
    release,
    termCount,
    keep,
    sort,
    sortDir,
    search,
  ])

  const onSortColumnClick = useCallback(
    (key: AnnotationsSort) => {
      const next = cycleAnnotationsSort({ sort, sortDir }, key)
      onSortChange(next.sort, next.sortDir)
    },
    [sort, sortDir, onSortChange],
  )

  const taxonLabel = useCallback(
    (id: string) => taxonIndex.get(id)?.scientific_name ?? id,
    [taxonIndex],
  )

  // --- Hover preview -------------------------------------------------------
  // Pointer (or focus) resting on a tile opens the gene card; it stays open while the
  // pointer is on the tile or on the card, and closes shortly after it leaves both.
  const openTimer = useRef<number | null>(null)
  const closeTimer = useRef<number | null>(null)
  /** Bumped on every enter/leave so a slow gene lookup cannot open a stale card. */
  const hoverToken = useRef(0)
  const peekKeyRef = useRef<string | null>(null)
  const geneCache = useRef(new Map<string, Promise<AnnotationGeneRow[]>>())

  const clearTimers = useCallback(() => {
    if (openTimer.current != null) window.clearTimeout(openTimer.current)
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current)
    openTimer.current = null
    closeTimer.current = null
  }, [])

  const closeGenePeek = useCallback(() => {
    clearTimers()
    hoverToken.current += 1
    peekKeyRef.current = null
    setGenePeek(null)
  }, [clearTimers])

  const scheduleClose = useCallback(() => {
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(closeGenePeek, PEEK_CLOSE_DELAY_MS)
  }, [closeGenePeek])

  const cancelClose = useCallback(() => {
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current)
    closeTimer.current = null
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  // The card is anchored to a rect captured when it opened, so it is stale after a resize.
  useEffect(() => {
    if (!genePeek) return
    window.addEventListener("resize", closeGenePeek)
    return () => window.removeEventListener("resize", closeGenePeek)
  }, [genePeek, closeGenePeek])

  // Filters or the gene set changed under an open card.
  useEffect(() => {
    closeGenePeek()
  }, [rows, closeGenePeek])

  const resolveGenes = useCallback((annotationId: string, geneName: string) => {
    const key = pinKey(annotationId, geneName)
    let p = geneCache.current.get(key)
    if (!p) {
      p = resolveGenesByName(annotationId, geneName)
      geneCache.current.set(key, p)
      // A failed lookup (resolveGenesByName returns []) must be retried next time.
      void p.then((genes) => {
        if (!genes.length) geneCache.current.delete(key)
      })
    }
    return p
  }, [])

  const onTileEnter = useCallback(
    (
      annotationId: string,
      species: string,
      source: number,
      geneName: string,
      anchorEl: HTMLElement,
    ) => {
      cancelClose()
      const key = `${annotationId}\0${geneName.toLowerCase()}`
      if (peekKeyRef.current === key) return
      if (openTimer.current != null) window.clearTimeout(openTimer.current)
      const token = ++hoverToken.current
      const delay = peekKeyRef.current ? PEEK_SWITCH_DELAY_MS : PEEK_OPEN_DELAY_MS
      openTimer.current = window.setTimeout(async () => {
        openTimer.current = null
        const genes = await resolveGenes(annotationId, geneName)
        if (token !== hoverToken.current) return
        if (!genes.length) return
        const rect = anchorEl.getBoundingClientRect()
        peekKeyRef.current = key
        setGenePeek({
          annotationId,
          species,
          source,
          localId: genes[0]?.local_id ?? null,
          geneName,
          anchorRect: {
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          },
        })
      }, delay)
    },
    [cancelClose, resolveGenes],
  )

  const onTileLeave = useCallback(() => {
    if (openTimer.current != null) window.clearTimeout(openTimer.current)
    openTimer.current = null
    // Invalidate a lookup still in flight; an open card closes after the grace period.
    hoverToken.current += 1
    scheduleClose()
  }, [scheduleClose])

  // --- Pinning -------------------------------------------------------------
  const onPinGeneCell = useCallback(
    async (
      annotationId: string,
      species: string,
      source: number,
      geneName: string,
    ) => {
      const key = pinKey(annotationId, geneName)
      // Synchronous guard: a double click must not start two pins for the same cell.
      if (!beginPending(key)) return
      try {
        const result = await resolveAndTogglePin({
          annotationId,
          species,
          source,
          geneName,
        })
        if (result.status === "error") {
          toast.error(result.message)
        } else if (result.status === "pinned" && result.ambiguous > 0) {
          const n = result.ambiguous
          toast.message(
            `${n} gene${n === 1 ? "" : "s"} share this name; pinned the first.`,
          )
        }
      } finally {
        endPending(key)
      }
    },
    [beginPending, endPending],
  )

  const onSetPeekGene = useCallback((localId: number | null) => {
    setGenePeek((prev) => (prev ? { ...prev, localId } : null))
  }, [])

  return (
    <div
      className={cn(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden",
        className,
      )}
    >
      <GenesAnnotationsToolbar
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
        onReset={onReset}
        trailing={toolbarTrailing}
      />

      {loading && !pipeline ? (
        <GenesTableSkeleton />
      ) : !rows.length ? (
        <GenesStateCard
          icon={<FileText />}
          title="No annotations match"
          hint="Try clearing the source, coverage, release, keep or search filters."
          action={
            showReset ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onReset}
              >
                Reset filters
              </Button>
            ) : null
          }
        />
      ) : (
        <GenesAnnotationsTable
          rows={rows}
          geneColumns={activeTerms}
          termCount={termCount}
          pinnedKeys={pinnedKeySet}
          pendingPinKeys={pendingPinKeys}
          sort={sort}
          sortDir={sortDir}
          onSortColumnClick={onSortColumnClick}
          onPinGeneCell={onPinGeneCell}
          onTileEnter={onTileEnter}
          onTileLeave={onTileLeave}
          peekKey={
            genePeek
              ? `${genePeek.annotationId}\0${genePeek.geneName.toLowerCase()}`
              : null
          }
          onScrollClosePeek={genePeek ? closeGenePeek : undefined}
        />
      )}

      <GenesGenePeekPopover
        peek={genePeek}
        adapter={adapter}
        activeNames={activeNames}
        termCount={termCount}
        onClose={closeGenePeek}
        onSetGene={onSetPeekGene}
        onPointerEnter={cancelClose}
        onPointerLeave={scheduleClose}
      />
    </div>
  )
}
