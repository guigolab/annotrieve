"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { GenesAnnotationsDownload } from "@/components/genes/genes-annotations-download"
import { GenesCompareView } from "@/components/genes/genes-compare-view"
import { GenesSelectionDownload } from "@/components/genes/genes-selection-download"
import { GenesCaveatPill } from "@/components/genes/genes-caveat"
import { GenesCopyLink } from "@/components/genes/genes-copy-link"
import { GenesEmptyState } from "@/components/genes/genes-empty-state"
import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { GenesAnnotationsView } from "@/components/genes/genes-annotations-view"
import { GenesTaxonomyView } from "@/components/genes/genes-taxonomy-view"
import { GenesPrefixSheet } from "@/components/genes/genes-prefix-sheet"
import { RightSidebar } from "@/components/sidebar/right-sidebar"
import { GenesQueryBarConnected } from "@/components/genes/genes-query-bar"
import { GenesGetSequences } from "@/components/genes/genes-get-sequences"
import { GenesTabs } from "@/components/genes/genes-tabs"
import { GenesZeroHitsBanner } from "@/components/genes/genes-zero-hits-banner"
import { SCOPE_CELL_TAXID } from "@/lib/genes/filters"
import { selectCompare } from "@/lib/genes/compare"
import { poolOf } from "@/lib/genes/dataset"
import { useDataset } from "@/lib/genes/dataset-store"
import { useListIntent } from "@/lib/genes/list-intent"
import { useGeneSetActions } from "@/lib/hooks/use-gene-set-input"
import { isMatrixView } from "@/lib/genes/view"
import { useGenesExplorer } from "@/lib/hooks/use-genes-explorer"
import { cn } from "@/lib/utils"

/** What the points card adds when it opens the list. */
type ListOpts = { lengthRange?: { min: number; max: number } | null }

const DESCRIPTION =
  "Explore and download genome annotations that contain a gene set across the eukaryotic taxonomy."

/**
 * Client entry of the Genes page. It reads the URL (`useSearchParams`), so the route's
 * `page.tsx` renders it inside a Suspense boundary.
 *
 * Three tabs under one query: Presence and Length (clades × genes) and Annotations (the GFFs).
 * Each tab has its own toolbar, help and download. Pinned genes are compared on `/genes/compare`.
 */
export function GenesPageContent() {
  const explorer = useGenesExplorer()
  const geneSet = useGeneSetActions()
  const [editorOpenSignal, setEditorOpenSignal] = useState(0)

  const { setCoverage, termCount, setView, patchListFilters, setKeep } = explorer
  const { commitNames, openPrefix } = geneSet

  // `openPrefix` takes an optional seed; never let a click event leak into it.
  const onOpenPrefix = useCallback(() => openPrefix(), [openPrefix])

  const onAddNames = useCallback(
    (names: string[]) => {
      commitNames(names)
    },
    [commitNames],
  )

  const onApplyText = useCallback(
    (names: string[]) => commitNames(names, { replace: true }),
    [commitNames],
  )

  const onReviewZeroHits = useCallback(() => {
    setEditorOpenSignal((n) => n + 1)
  }, [])

  const onCoverageChange = useCallback(
    (range: Parameters<typeof setCoverage>[0]) => {
      setCoverage(range, termCount)
    },
    [setCoverage, termCount],
  )

  /** "List these" in the points card: the annotations of that clade that have that name. */
  const onOpenCell = useCallback(
    (nodeId: string, gene: string, opts?: ListOpts) => {
      useListIntent.getState().request({ lengthSort: "desc", lengthRange: opts?.lengthRange ?? null })
      patchListFilters({
        includeCells: [{ taxid: nodeId, gene }],
        includeTaxids: [],
        includeNames: [],
      })
      // These open a count ("List these 2,416", "8,956"): show every annotation, not one per species.
      setKeep("all")
      setView("annotations")
    },
    [patchListFilters, setKeep, setView],
  )

  /** The number under a clade's name: every annotation of the clade. */
  const onOpenClade = useCallback(
    (nodeId: string) => {
      patchListFilters({ includeTaxids: [nodeId], includeCells: [], includeNames: [] })
      // These open a count ("List these 2,416", "8,956"): show every annotation, not one per species.
      setKeep("all")
      setView("annotations")
    },
    [patchListFilters, setKeep, setView],
  )

  /** "List these" in the "All clades" card: the annotations with that name, over the whole scope. */
  const onOpenName = useCallback(
    (gene: string, opts?: ListOpts) => {
      useListIntent.getState().request({ lengthSort: "desc", lengthRange: opts?.lengthRange ?? null })
      patchListFilters({
        includeCells: [{ taxid: SCOPE_CELL_TAXID, gene }],
        includeTaxids: [],
        includeNames: [],
      })
      // These open a count ("List these 2,416", "8,956"): show every annotation, not one per species.
      setKeep("all")
      setView("annotations")
    },
    [patchListFilters, setKeep, setView],
  )

  /** The number under "All clades": every annotation of the scope. */
  const onOpenAll = useCallback(() => {
    patchListFilters({ includeTaxids: [], includeCells: [], includeNames: [] })
    // These open a count ("List these 2,416", "8,956"): show every annotation, not one per species.
      setKeep("all")
      setView("annotations")
  }, [patchListFilters, setKeep, setView])

  /** The Annotations tab's "Compare": the searched genes across these annotations. */
  const { setCompare, comparePicks } = explorer
  const onCompare = useCallback(
    (annotationIds: string[]) => {
      setCompare(annotationIds)
      setView("compare")
    },
    [setCompare, setView],
  )

  // The Compare tab's count: gene tracks of the annotations it would draw.
  const ticked = useDataset((s) => s.selected)
  const compareCount = useMemo(() => {
    const pipeline = explorer.annotationsPipeline
    if (!pipeline) return null
    const listed = pipeline.annotations
    const sel = selectCompare({
      pool: poolOf(listed, pipeline.othersBySpecies),
      listed,
      picks: comparePicks,
      ticked,
      termIndexes: explorer.adapterTerms.map((t) => t.termIndex),
    })
    return sel.totalTracks ? { shown: sel.tracks, total: sel.totalTracks } : null
  }, [explorer.annotationsPipeline, explorer.adapterTerms, comparePicks, ticked])

  // A link carries the compared annotations; ticks start empty on a reload. Seed them once, so
  // ticking one more row in Annotations adds to the comparison instead of replacing it.
  const [seeded, setSeeded] = useState(false)
  useEffect(() => {
    if (seeded || !comparePicks.length) return
    setSeeded(true)
    const { selected, replace } = useDataset.getState()
    if (!selected.size) replace(comparePicks)
  }, [seeded, comparePicks])

  const updating = explorer.isFetching && explorer.showResults

  const listPipeline = explorer.annotationsPipeline

  return (
    <div className="relative flex h-[calc(100dvh-4rem)] flex-col">
      {updating && (
        <div
          className="absolute left-0 right-0 top-0 z-20 h-0.5 overflow-hidden"
          aria-hidden
        >
          <div className="h-full w-1/3 animate-pulse rounded-full bg-primary/70" />
        </div>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {updating ? "Updating results…" : ""}
      </p>

      <div
        className={cn(
          "mx-auto flex min-h-0 w-full max-w-[1400px] flex-1 flex-col gap-3 px-3 py-3 sm:px-4 lg:px-6",
          !explorer.showResults && "overflow-y-auto",
        )}
      >
        <div className="shrink-0">
          <h1 className="text-xl font-semibold leading-tight">Genes</h1>
          {explorer.showResults ? null : <p className="text-sm text-muted-foreground">{DESCRIPTION}</p>}
        </div>

        <section
          aria-label="Gene search"
          className="z-10 shrink-0 space-y-2 rounded-xl border border-border bg-card p-3"
        >
          <GenesQueryBarConnected
            onQueryTextChange={geneSet.setQueryText}
            onCommitDraft={geneSet.commitDraft}
            onOpenPrefix={onOpenPrefix}
            onPasteCommit={geneSet.commitPaste}
            queryNames={geneSet.queryNames}
            hitTerms={explorer.hitsTerms}
            activeTerms={explorer.adapterTerms}
            onApplyText={onApplyText}
            onPreparePrefixDraft={geneSet.setQueryText}
            onRemoveName={geneSet.removeName}
            onAddNames={onAddNames}
            onRemoveZeroHits={geneSet.removeZeroHitNames}
            onClearAll={geneSet.clearAll}
            includeTaxa={explorer.includeTaxa}
            excludeTaxa={explorer.excludeTaxa}
            onApplyTaxa={explorer.setTaxa}
            includeTaxids={explorer.includeTaxids}
            excludeTaxids={explorer.excludeTaxids}
            editorOpenSignal={editorOpenSignal}
          />

          {explorer.showResults && explorer.matchedNothingNames.length > 0 ? (
            <GenesZeroHitsBanner
              names={explorer.matchedNothingNames}
              onReview={onReviewZeroHits}
              onRemove={geneSet.removeZeroHitNames}
            />
          ) : null}
        </section>

        {explorer.treeError && (
          <GenesErrorAlert
            className="mx-0 mt-0"
            title="Could not load the taxonomy"
            message={explorer.treeError}
            onRetry={explorer.refetchTree}
          />
        )}
        {explorer.errorMessage && (
          <GenesErrorAlert
            className="mx-0 mt-0"
            message={explorer.errorMessage}
            onRetry={explorer.refetch}
          />
        )}

        {explorer.showResults ? (
          <section
            aria-label="Results"
            className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background"
          >
            <div className="shrink-0 border-b border-border px-3 pt-1 sm:px-4">
              <GenesTabs
                view={explorer.view}
                onViewChange={setView}
                counts={{
                  annotations: listPipeline
                    ? { shown: listPipeline.visibleTotal, total: explorer.overviewAnnotationTotal }
                    : { shown: explorer.overviewAnnotationTotal, total: explorer.overviewAnnotationTotal },
                  compare: compareCount,
                }}
                trailing={
                  <>
                    <GenesCaveatPill />
                    <GenesCopyLink />
                    <GenesGetSequences terms={explorer.adapterTerms} pipeline={explorer.annotationsPipeline} />
                  </>
                }
              />
            </div>
            <div
              role="tabpanel"
              id={`genes-panel-${explorer.view}`}
              aria-labelledby={`genes-tab-${explorer.view}`}
              className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 sm:px-4"
            >
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {isMatrixView(explorer.view) ? (
                <GenesTaxonomyView
                  view={explorer.view}
                  className="h-full min-h-0"
                  adapter={explorer.adapter}
                  filter={explorer.filter}
                  tree={explorer.tree}
                  expanded={explorer.expanded}
                  setExpanded={explorer.setExpanded}
                  loading={explorer.isLoading}
                  onToggleExpand={explorer.toggleExpanded}
                  unit={explorer.unit}
                  onUnitChange={explorer.setUnit}
                  includeTaxids={explorer.includeTaxids}
                  excludeTaxids={explorer.excludeTaxids}
                  taxonIndex={explorer.taxonIndex}
                  viewRank={explorer.effectiveViewRank}
                  rankOptions={explorer.rankOptions}
                  hideAutoRank={explorer.hideAutoRank}
                  rankSelectDisabled={explorer.rankSelectDisabled}
                  rankSelectDisabledReason={explorer.rankSelectDisabledReason}
                  onViewRankChange={explorer.setViewRank}
                  onOpenCell={onOpenCell}
                  onOpenClade={onOpenClade}
                  onOpenName={onOpenName}
                  onOpenAll={onOpenAll}
                  queryNames={explorer.queryNames}
                />
              ) : null}

              {explorer.view === "annotations" ? (
                <GenesAnnotationsView
                  className="h-full min-h-0"
                  adapter={explorer.adapter}
                  hasExcludedNames={explorer.excluded.size > 0}
                  taxonIndex={explorer.taxonIndex}
                  pipeline={explorer.annotationsPipeline}
                  activeTerms={explorer.adapterTerms}
                  queryNames={explorer.queryNames}
                  activeNames={explorer.active}
                  termCount={explorer.termCount}
                  loading={explorer.isLoading}
                  includeTaxids={explorer.includeTaxids}
                  onCompare={onCompare}
                  controls={{
                    listFilters: explorer.listFilters,
                    onPatchListFilters: explorer.patchListFilters,
                    sources: explorer.sources,
                    sourceCounts: explorer.sourceCounts,
                    onToggleSource: explorer.toggleSource,
                    coverage: explorer.coverage,
                    onCoverageChange,
                    matchedCounts: explorer.coverageData.matchedCounts,
                    keep: explorer.keep,
                    onKeepChange: explorer.setKeep,
                    search: explorer.search,
                    onSearchChange: explorer.setSearch,
                    release: explorer.release,
                    onReleaseChange: explorer.setRelease,
                    onReset: explorer.resetViewFilters,
                  }}
                  sorting={{
                    sort: explorer.sort,
                    sortDir: explorer.sortDir,
                    onSortChange: explorer.setSort,
                  }}
                  download={
                    <GenesAnnotationsDownload
                      adapter={explorer.adapter}
                      pipeline={explorer.annotationsPipeline}
                      activeTerms={explorer.adapterTerms}
                      includeTaxids={explorer.includeTaxids}
                      excludeTaxids={explorer.excludeTaxids}
                      scopeTotal={explorer.overviewAnnotationTotal}
                    />
                  }
                />
              ) : null}

              {explorer.view === "compare" ? (
                <GenesCompareView
                  className="h-full min-h-0"
                  pipeline={explorer.annotationsPipeline}
                  terms={explorer.adapterTerms}
                  queryNames={explorer.queryNames}
                  picks={explorer.comparePicks}
                  onChange={explorer.setCompare}
                  onOpenAnnotations={() => setView("annotations")}
                  download={<GenesSelectionDownload />}
                />
              ) : null}
              </div>
            </div>
          </section>
        ) : (
          <GenesEmptyState onExample={geneSet.applyExample} />
        )}
      </div>

      <RightSidebar />
      <GenesPrefixSheet
        open={geneSet.prefixSheet.open}
        onClose={geneSet.cancelPrefix}
        onApply={geneSet.applyPrefix}
        names={geneSet.prefixSheet.names}
        committedNames={geneSet.queryNames}
        includeTaxids={explorer.includeTaxids}
        excludeTaxids={explorer.excludeTaxids}
        onToggle={geneSet.prefixSheet.onToggle}
        onIncludeShown={geneSet.prefixSheet.onIncludeShown}
        onExcludeShown={geneSet.prefixSheet.onExcludeShown}
        initialPrefix={geneSet.prefixSheet.seed}
      />
    </div>
  )
}
