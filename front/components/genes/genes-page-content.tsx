"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Maximize2, PanelLeftClose, PanelLeftOpen, SearchX, X } from "lucide-react"

import { GenesAboutButton } from "@/components/genes/genes-about-dialog"
import { GenesAnnotationsDownload } from "@/components/genes/genes-annotations-download"
import { GenesAnnotationsView } from "@/components/genes/genes-annotations-view"
import { GenesCompareView } from "@/components/genes/genes-compare-view"
import { GenesEmptyState } from "@/components/genes/genes-empty-state"
import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { GenesGroupBy } from "@/components/genes/genes-matrix-controls"
import { GenesCopyLink } from "@/components/genes/genes-copy-link"
import { GenesGetSequences } from "@/components/genes/genes-get-sequences"
import { GenesJobsButton } from "@/components/genes/genes-jobs-list"
import { GenesPrefixSheet } from "@/components/genes/genes-prefix-sheet"
import { GenesQueryBarConnected } from "@/components/genes/genes-query-bar"
import { GenesSelectionDownload } from "@/components/genes/genes-selection-download"
import { GenesTaxonomyView } from "@/components/genes/genes-taxonomy-view"
import { GenesZeroHitsBanner } from "@/components/genes/genes-zero-hits-banner"
import { RightSidebar } from "@/components/sidebar/right-sidebar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { GenesTableSkeleton } from "@/components/genes/genes-table-skeleton"
import { useDownloadJob } from "@/lib/genes/download-job"
import { SCOPE_CELL_TAXID } from "@/lib/genes/filters"
import { useListIntent } from "@/lib/genes/list-intent"
import { useGenesStore } from "@/lib/genes/store"
import { useGenesNotice } from "@/lib/genes/notice"
import { cn } from "@/lib/utils"
import { useLengthFilter } from "@/lib/hooks/use-length-filter"
import { GenesBetaBanner } from "@/components/genes/genes-beta-banner"
import { useGeneSetActions } from "@/lib/hooks/use-gene-set-input"
import { useGenesExplorer } from "@/lib/hooks/use-genes-explorer"
import { useMediaQuery } from "@/lib/hooks/use-media-query"

type ListOpts = { lengthRange?: { min: number; max: number } | null }

const SIDEBAR_KEY = "annotrieve.genes.heatmap-open"
function readSidebarOpen(): boolean | null {
  try {
    const v = window.localStorage.getItem(SIDEBAR_KEY)
    return v === "1" ? true : v === "0" ? false : null
  } catch {
    return null // storage blocked: the default for the screen
  }
}
function writeSidebarOpen(open: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_KEY, open ? "1" : "0")
  } catch {
    /* storage blocked: the choice lasts this visit */
  }
}

/**
 * The Annotations list is the page. The presence heatmap is the filter sidebar on its
 * left (and expands to the full matrix), Compare is a view one level deeper.
 */
export function GenesPageContent() {
  const explorer = useGenesExplorer()
  // A shared link: its genes are in the URL but not in the page yet, so show the results' skeleton, not the empty page.
  const urlReady = useGenesStore((s) => s.urlReady)
  const linkHasGenes = Boolean(useSearchParams().get("names"))
  const notice = useGenesNotice((s) => s.message)
  const dismissNotice = useGenesNotice((s) => s.dismiss)
  // A failure from a previous visit (one that landed after the page was left) is not news on a fresh one.
  useEffect(() => {
    dismissNotice()
    return dismissNotice
  }, [dismissNotice])
  const geneSet = useGeneSetActions()
  // Below this the sidebar lies over the list instead of beside it.
  const wide = useMediaQuery("(min-width: 64rem)")
  const [editorOpenSignal, setEditorOpenSignal] = useState(0)
  // null: the default for the screen (open beside the list, closed when it would cover it).
  const [sidebarChoice, setChoice] = useState<boolean | null>(null)
  // Remembered across reloads only beside the list; over it, every visit starts closed.
  useEffect(() => {
    if (!wide) return
    const saved = readSidebarOpen()
    if (saved != null) setChoice(saved)
  }, [wide])
  // A choice made beside the list must not pop the dialog open when the window gets narrower.
  useEffect(() => {
    if (!wide) setChoice(null)
  }, [wide])
  const setSidebarChoice = useCallback(
    (open: boolean) => {
      setChoice(open)
      if (wide) writeSidebarOpen(open)
    },
    [wide],
  )
  const sidebarChoiceOpen = sidebarChoice ?? wide
  // The annotation's gene panel is a third column: on a window with room for the list and the panel
  // but not for the heatmap too, the heatmap folds to its rail while a panel is open.
  const roomForAll = useMediaQuery("(min-width: 75rem)")
  const [detailOpen, setDetailOpen] = useState(false)
  const [closeDetail, setCloseDetail] = useState(0)
  const sidebarOpen = sidebarChoiceOpen && !(wide && detailOpen && !roomForAll)
  const [expandedMap, setExpandedMap] = useState(false)
  const railRef = useRef<HTMLButtonElement>(null)
  // The list reads a length range from the points card when it mounts, so that action remounts it.
  const [listKey, setListKey] = useState(0)

  const resumeJobs = useDownloadJob((s) => s.resume)
  useEffect(() => {
    resumeJobs()
  }, [resumeJobs])

  const { setView, patchListFilters, resetViewFilters, setKeep, listFilters } = explorer
  const { commitNames, openPrefix } = geneSet

  const onOpenPrefix = useCallback(() => openPrefix(), [openPrefix])
  const onAddNames = useCallback((names: string[]) => commitNames(names), [commitNames])
  const onReviewZeroHits = useCallback(() => setEditorOpenSignal((n) => n + 1), [])

  const selectedClade = listFilters.includeTaxids[0] ?? listFilters.includeCells[0]?.taxid ?? null

  // Sidebar: a clade or a tile narrows the list in place, whatever "Show" is set to.
  const closeOverlay = useCallback(() => {
    if (!wide) setSidebarChoice(false)
  }, [wide, setSidebarChoice])
  const filterClade = useCallback(
    (nodeId: string) => {
      const again = listFilters.includeTaxids.length === 1 && listFilters.includeTaxids[0] === nodeId
      patchListFilters({ includeTaxids: again ? [] : [nodeId], includeCells: [], includeNames: [] })
      closeOverlay()
    },
    [listFilters.includeTaxids, patchListFilters, closeOverlay],
  )
  const selectedCell = listFilters.includeCells[0] ?? null
  const filterCell = useCallback(
    (nodeId: string, gene: string) => {
      const again = selectedCell?.taxid === nodeId && selectedCell.gene.toLowerCase() === gene.toLowerCase()
      patchListFilters({ includeCells: again ? [] : [{ taxid: nodeId, gene }], includeTaxids: [], includeNames: [] })
      closeOverlay()
    },
    [selectedCell, patchListFilters, closeOverlay],
  )
  const filterName = useCallback(
    (gene: string) => filterCell(SCOPE_CELL_TAXID, gene),
    [filterCell],
  )
  const clearClade = useCallback(() => {
    patchListFilters({ includeTaxids: [], includeCells: [], includeNames: [] })
    closeOverlay()
  }, [patchListFilters, closeOverlay])

  // Expanded heatmap: its links promise a count ("List these 2,416"), so they show every annotation.
  const listFromMap = useCallback(
    (patch: Parameters<typeof patchListFilters>[0], gene?: string, opts?: ListOpts) => {
      if (gene) {
        useListIntent.getState().request({ gene, sort: "desc", range: opts?.lengthRange ?? null })
        setListKey((k) => k + 1)
      }
      // The button names a count: an earlier search or filter of the list must not cut it.
      resetViewFilters()
      patchListFilters({ includeTaxids: [], includeCells: [], includeNames: [], ...patch })
      setKeep("all")
      setExpandedMap(false)
    },
    [resetViewFilters, patchListFilters, setKeep],
  )
  const mapCell = useCallback(
    (nodeId: string, gene: string, opts?: ListOpts) => listFromMap({ includeCells: [{ taxid: nodeId, gene }] }, gene, opts),
    [listFromMap],
  )
  const mapClade = useCallback((nodeId: string) => listFromMap({ includeTaxids: [nodeId] }), [listFromMap])
  const mapName = useCallback(
    (gene: string, opts?: ListOpts) => listFromMap({ includeCells: [{ taxid: SCOPE_CELL_TAXID, gene }] }, gene, opts),
    [listFromMap],
  )
  const mapAll = useCallback(() => listFromMap({}), [listFromMap])

  const openCompare = useCallback(() => setView("compare"), [setView])
  // Get sequences and Export take the rows the list shows, length filter included.
  const length = useLengthFilter({
    listVisible: explorer.showResults && explorer.view !== "compare",
    pipeline: explorer.annotationsPipeline,
    adapter: explorer.adapter,
    activeTerms: explorer.adapterTerms,
    queryNames: explorer.queryNames,
    listFilters,
    includeTaxids: explorer.includeTaxids,
  })
  const backToList = useCallback(() => setView("annotations"), [setView])

  const results = explorer.showResults
  const comparing = results && explorer.view === "compare"
  // Nothing to filter, list or draw: one message instead of one per panel.
  const unknown = explorer.notFoundNames
  const allUnknown = results && unknown.length > 0 && unknown.length === geneSet.queryNames.length
  const onlyUnknown = allUnknown && unknown.length === 1 ? unknown[0]! : null
  const updating = explorer.isFetching && results

  const heatmapProps = {
    className: "h-full min-h-0",
    adapter: explorer.adapter,
    filter: explorer.filter,
    tree: explorer.tree,
    expanded: explorer.expanded,
    setExpanded: explorer.setExpanded,
    loading: explorer.isLoading,
    onToggleExpand: explorer.toggleExpanded,
    unit: explorer.unit,
    onUnitChange: explorer.setUnit,
    includeTaxids: explorer.includeTaxids,
    excludeTaxids: explorer.excludeTaxids,
    taxonIndex: explorer.taxonIndex,
    viewRank: explorer.effectiveViewRank,
    rankOptions: explorer.rankOptions,
    hideAutoRank: explorer.hideAutoRank,
    rankSelectDisabled: explorer.rankSelectDisabled,
    rankSelectDisabledReason: explorer.rankSelectDisabledReason,
    onViewRankChange: explorer.setViewRank,
    queryNames: explorer.queryNames,
  }

  const heatmapTools = (
    <>
      <GenesGroupBy
        bare
        viewRank={explorer.effectiveViewRank}
        rankOptions={explorer.rankOptions}
        hideAutoRank={explorer.hideAutoRank}
        disabled={explorer.rankSelectDisabled}
        disabledReason={explorer.rankSelectDisabledReason}
        onViewRankChange={explorer.setViewRank}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 text-muted-foreground"
        aria-label="Expand to the full matrix"
        title="Expand to the full matrix"
        onClick={() => {
          // Over the list the heatmap is a dialog: it gives way to the full matrix.
          if (!wide) setSidebarChoice(false)
          setExpandedMap(true)
        }}
      >
        <Maximize2 className="h-4 w-4" aria-hidden />
      </Button>
    </>
  )
  const heatmapView = (
    <GenesTaxonomyView
      {...heatmapProps}
      hideGroupBy
      selectedId={selectedClade}
      selectedCell={selectedCell}
      onOpenCell={filterCell}
      onOpenClade={filterClade}
      onOpenName={filterName}
      onOpenAll={clearClade}
    />
  )

  return (
    <div className="genes-root relative flex h-[calc(100dvh-4rem)] flex-col overflow-hidden">
      {results && !comparing ? (
        <a
          href="#genes-annotations-list"
          onClick={(e) => {
            e.preventDefault()
            // While the list is a skeleton, a failure or empty, there is no row yet: land on the list itself.
            const list = document.getElementById("genes-annotations-list")
            ;(list?.querySelector<HTMLElement>('[role="row"][tabindex="0"]') ?? list)?.focus()
          }}
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-2 focus:z-50 focus:rounded-md focus:border focus:border-border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Skip to annotations list
        </a>
      ) : null}
      {updating && (
        <div className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden" aria-hidden>
          <div className="h-full w-1/3 animate-pulse rounded-full bg-primary/70" />
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {updating ? "Updating results…" : ""}
      </p>

      {comparing ? (
        <>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 lg:px-4">
            <GenesCompareView
              className="h-full min-h-0"
              pipeline={explorer.annotationsPipeline}
              terms={explorer.adapterTerms}
              queryNames={explorer.queryNames}
              onGoToAnnotations={backToList}
              onBack={backToList}
              download={<GenesSelectionDownload />}
            />
          </div>
        </>
      ) : (
        <>
          <header className="shrink-0 border-b border-border/60 px-3 py-2.5 lg:px-4">
            <div className="flex flex-wrap items-start gap-2">
              <div className="flex h-10 items-center gap-1">
                <h1 className="text-lg font-semibold tracking-tight lg:text-2xl">Genes</h1>
                <GenesAboutButton />
              </div>
              <GenesQueryBarConnected
                className="min-w-0 flex-1 basis-[22rem] max-xl:order-last max-xl:basis-full"
                results={results}
                onQueryTextChange={geneSet.setQueryText}
                onCommitDraft={geneSet.commitDraft}
                onOpenPrefix={onOpenPrefix}
                onPasteCommit={geneSet.commitPaste}
                queryNames={geneSet.queryNames}
                hitTerms={explorer.hitsTerms}
                activeTerms={explorer.adapterTerms}
                onApplyText={geneSet.applyText}
                onPreparePrefixDraft={geneSet.prepareEditorPrefix}
                onRemoveName={geneSet.removeName}
                onAddNames={onAddNames}
                onRemoveZeroHits={geneSet.removeZeroHitNames}
                notFoundNames={explorer.notFoundNames}
                scopeWhere={explorer.scopeWhere}
                onClearAll={geneSet.clearAll}
                includeTaxa={explorer.includeTaxa}
                excludeTaxa={explorer.excludeTaxa}
                onApplyTaxa={explorer.setTaxa}
                includeTaxids={explorer.includeTaxids}
                excludeTaxids={explorer.excludeTaxids}
                editorOpenSignal={editorOpenSignal}
              />
              <div className="ml-auto flex items-center gap-2">
                {results ? <GenesCopyLink /> : null}
                {results ? (
                  <GenesGetSequences terms={explorer.adapterTerms} pipeline={length.downloadPipeline} blocked={length.blockedReason} />
                ) : (
                  <GenesJobsButton />
                )}
              </div>
            </div>
            {[
              { text: explorer.linkNote, dismiss: explorer.dismissLinkNote, alert: false },
              {
                text: explorer.selectionOmitted
                  ? `Too many ticked rows (${explorer.selectionOmitted.toLocaleString()}) for a link: a shared link will not carry them.`
                  : null,
                dismiss: null,
                alert: false,
              },
              { text: notice, dismiss: dismissNotice, alert: true },
            ].map((n) => n.text ? (
              <p key={n.text} className={cn("mt-2 flex items-center gap-2 text-xs", n.alert ? "text-destructive" : "text-muted-foreground")} role={n.alert ? "alert" : "note"}>
                <span className="min-w-0">{n.text}</span>
                {n.dismiss ? (
                  <button
                    type="button"
                    onClick={n.dismiss}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Dismiss"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                ) : null}
              </p>
            ) : null)}
            {results && !allUnknown && (explorer.notFoundNames.length > 0 || explorer.outOfScopeNames.length > 0) ? (
              <div className="mt-2">
                <GenesZeroHitsBanner
                  notFound={explorer.notFoundNames}
                  outOfScope={explorer.outOfScopeNames}
                  where={explorer.scopeWhere}
                  hint={explorer.scopeHint}
                  onReview={onReviewZeroHits}
                  onRemove={geneSet.removeZeroHitNames}
                  onSearchAll={() => explorer.setTaxa([], [])}
                />
              </div>
            ) : null}
          </header>

          {explorer.treeError && (
            <GenesErrorAlert title="Could not load the taxonomy" message={explorer.treeError} onRetry={explorer.refetchTree} />
          )}
          {explorer.errorMessage && <GenesErrorAlert message={explorer.errorMessage} onRetry={explorer.refetch} />}

          {allUnknown ? (
            <GenesStateCard
              icon={<SearchX />}
              title={onlyUnknown ? `No annotation has a gene named ${onlyUnknown}` : "No annotation has a gene with any of these names"}
              hint={onlyUnknown ? "Check the spelling. The gene may also be under another name." : "Check the spelling. The genes may also be under other names."}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {onlyUnknown && onlyUnknown.length > 3 ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => openPrefix(onlyUnknown.slice(0, 3))}>
                      Names starting with {onlyUnknown.slice(0, 3)}
                    </Button>
                  ) : null}
                  <Button type="button" size="sm" variant="outline" onClick={onReviewZeroHits}>
                    Edit genes
                  </Button>
                </div>
              }
            />
          ) : results ? (
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              {wide && sidebarOpen ? (
                <aside
                  id="genes-heatmap"
                  aria-labelledby="genes-heatmap-title"
                  className="flex min-h-0 w-[400px] shrink-0 flex-col border-r border-border bg-background"
                >
                  <div className="flex h-11 shrink-0 items-center gap-0.5 pl-4 pr-2">
                    <h2 id="genes-heatmap-title" className="min-w-0 flex-1 truncate text-sm font-semibold">Genes by clade</h2>
                    {heatmapTools}
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Hide the heatmap" title="Hide the heatmap" onClick={() => setSidebarChoice(false)}>
                      <PanelLeftClose className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                  {heatmapView}
                </aside>
              ) : (
                <button
                  ref={railRef}
                  type="button"
                  className="flex w-11 shrink-0 flex-col items-center gap-3 border-r border-border bg-background pt-3 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  aria-expanded={false}
                  aria-controls="genes-heatmap"
                  aria-haspopup={wide ? undefined : "dialog"}
                  aria-label="Show the heatmap: genes by clade"
                  title="Show the heatmap: genes by clade"
                  // Folded for lack of room while a panel is open: the panel closes to give the heatmap its place back.
                  onClick={() => (wide && sidebarChoiceOpen ? setCloseDetail((n) => n + 1) : setSidebarChoice(true))}
                >
                  <PanelLeftOpen className="h-4 w-4" aria-hidden />
                  <span className="text-xs [writing-mode:vertical-rl] rotate-180">Genes by clade</span>
                </button>
              )}
              {/* No side padding: the list runs to the panel's edge, and the toolbar pads itself. */}
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <GenesAnnotationsView
                  key={listKey}
                  className="h-full min-h-0"
                  hasExcludedNames={explorer.excluded.size > 0}
                  taxonIndex={explorer.taxonIndex}
                  length={length}
                  loading={explorer.isLoading}
                  onCompare={openCompare}
                  onDetailOpenChange={setDetailOpen}
                  closeDetailSignal={closeDetail}
                  controls={{
                    listFilters,
                    onPatchListFilters: patchListFilters,
                    sources: explorer.sources,
                    sourceCounts: explorer.sourceCounts,
                    onToggleSource: explorer.toggleSource,
                    aliasOnly: explorer.aliasOnlyCount,
                    keep: explorer.keep,
                    onKeepChange: setKeep,
                    search: explorer.search,
                    onSearchChange: explorer.setSearch,
                    onReset: explorer.resetViewFilters,
                  }}
                  sorting={{ sort: explorer.sort, sortDir: explorer.sortDir, onSortChange: explorer.setSort }}
                  download={
                    <GenesAnnotationsDownload
                      adapter={explorer.adapter}
                      pipeline={length.downloadPipeline}
                      activeTerms={explorer.adapterTerms}
                      queryNames={explorer.queryNames}
                      includeTaxids={explorer.includeTaxids}
                      excludeTaxids={explorer.excludeTaxids}
                      scopeTotal={explorer.overviewAnnotationTotal}
                    />
                  }
                />
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {!urlReady && linkHasGenes ? <GenesTableSkeleton /> : <GenesEmptyState onExample={geneSet.applyExample} />}
            </div>
          )}
        </>
      )}

      {/* Below lg the heatmap is a dialog over the list: focus moves in, Escape closes it, focus returns to its rail button. */}
      <Sheet open={results && !wide && sidebarChoiceOpen} onOpenChange={setSidebarChoice}>
        <SheetContent
          side="left"
          className="flex w-[min(400px,100%)] flex-col gap-0 p-0 sm:max-w-[400px]"
          // The dialog has no trigger element, so focus is handed back to the rail button by hand.
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            railRef.current?.focus()
          }}
        >
          <SheetHeader className="flex shrink-0 flex-row items-center gap-0.5 space-y-0 pl-4 pr-12 pt-2">
            <SheetTitle className="min-w-0 flex-1 truncate text-sm">Genes by clade</SheetTitle>
            <SheetDescription className="sr-only">Click a clade or a cell to narrow the list to it.</SheetDescription>
            {heatmapTools}
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{heatmapView}</div>
        </SheetContent>
      </Sheet>

      <Sheet open={expandedMap} onOpenChange={setExpandedMap}>
        <SheetContent side="left" className="flex w-full flex-col gap-0 p-0 sm:max-w-[min(1200px,92vw)]">
          <SheetHeader className="space-y-1 px-4 pb-1 pt-4 pr-12 text-left">
            <SheetTitle>Genes by clade</SheetTitle>
            <SheetDescription className="text-xs">
              Click a cell for its gene lengths, or a clade&apos;s count to list it.
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4">
            <GenesTaxonomyView
              {...heatmapProps}
              onOpenCell={mapCell}
              onOpenClade={mapClade}
              onOpenName={mapName}
              onOpenAll={mapAll}
            />
          </div>
        </SheetContent>
      </Sheet>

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
      <GenesBetaBanner />
    </div>
  )
}
