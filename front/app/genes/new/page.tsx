"use client"

import { ArrowRight } from "lucide-react"
import { Suspense, useCallback, useState } from "react"

import { FlowClades } from "@/components/genes-flow/flow-clades"
import { FlowMatrix } from "@/components/genes-flow/flow-matrix"
import { FlowCompare } from "@/components/genes-flow/flow-compare"
import { FlowDownload } from "@/components/genes-flow/flow-download"
import { FlowRefine, FlowRefineSheet, refineActiveCount } from "@/components/genes-flow/flow-refine"
import { FlowHero } from "@/components/genes-flow/flow-hero"
import { FlowStepNav } from "@/components/genes-flow/flow-step-nav"
import { FlowSummary } from "@/components/genes-flow/flow-summary"
import { Button } from "@/components/ui/button"
import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { GenesPrefixSheet } from "@/components/genes/genes-prefix-sheet"
import { FlowQueryBar } from "@/components/genes-flow/flow-query-bar"
import { GenesZeroHitsBanner } from "@/components/genes/genes-zero-hits-banner"
import { ALL_SOURCE_CODES } from "@/lib/genes/filters"
import { useGeneSetInput } from "@/lib/hooks/use-gene-set-input"
import { useFlowExplorer } from "@/lib/hooks/use-flow-explorer"
import { useGenesFlow } from "@/lib/hooks/use-genes-flow"

function GenesFlowContent() {
  const explorer = useFlowExplorer()
  const geneSet = useGeneSetInput()
  const flow = useGenesFlow(explorer)
  const [editorOpenSignal, setEditorOpenSignal] = useState(0)

  const hasGenes = explorer.showResults
  const selection = flow.selection
  const lens = explorer.termCount > 1 ? flow.lens : "bars"
  const picked = Boolean(selection && selection.species > 0)

  const onApplyText = useCallback(
    (names: string[]) => geneSet.commitNames(names, { replace: true }),
    [geneSet],
  )

  const onReviewZeroHits = useCallback(() => {
    setEditorOpenSignal((n) => n + 1)
  }, [])

  const nextLabel = flow.step === "explore" ? "Review download" : null
  const onNext = () => flow.setStep("download")

  // The first step shows the query bar in the middle of the page; later steps keep it on top.
  const inHero = flow.step === "ask" || !hasGenes

  const queryBar = (
    <>
      <FlowQueryBar
        queryText={geneSet.queryText}
        onQueryTextChange={geneSet.setQueryText}
        onCommitDraft={geneSet.commitDraft}
        onKeepPrefix={geneSet.applyPrefixTerm}
        onOpenPrefix={() => geneSet.openPrefix()}
        onPasteCommit={geneSet.commitPaste}
        queryNames={geneSet.queryNames}
        nameCount={geneSet.nameCount}
        hitTerms={explorer.hitsTerms}
        activeTerms={explorer.adapterTerms}
        onApplyText={onApplyText}
        onPreparePrefixDraft={geneSet.setQueryText}
        onRemoveName={geneSet.removeName}
        onRemoveZeroHits={geneSet.removeZeroHitNames}
        onClearAll={geneSet.clearAll}
        includeTaxa={explorer.includeTaxa}
        excludeTaxa={explorer.excludeTaxa}
        onApplyTaxa={explorer.setTaxa}
        includeTaxids={explorer.includeTaxids}
        excludeTaxids={explorer.excludeTaxids}
        editorOpenSignal={editorOpenSignal}
      />
      {hasGenes && explorer.matchedNothing.length > 0 ? (
        <GenesZeroHitsBanner
          names={explorer.matchedNothing.map((t) => t.name)}
          onReview={onReviewZeroHits}
          onRemove={geneSet.removeZeroHitNames}
        />
      ) : null}
    </>
  )

  const onResetRefine = () => {
    flow.setMinBand(0)
    flow.setOneBest(true)
    flow.setThinRank(null)
    for (const code of ALL_SOURCE_CODES) {
      if (!explorer.sources.has(code)) explorer.toggleSource(code)
    }
  }
  const refineProps = {
    scheme: flow.scheme,
    termCount: explorer.termCount,
    histogram: flow.histogram,
    scopeLabel: flow.selected.size
      ? `${flow.selected.size} clade${flow.selected.size === 1 ? "" : "s"} selected`
      : "All clades",
    minBand: flow.minBand,
    onMinBandChange: flow.setMinBand,
    oneBest: flow.oneBest,
    onOneBestChange: flow.setOneBest,
    thinRank: flow.thinRank,
    onThinRankChange: flow.setThinRank,
    sources: explorer.sources,
    sourceCounts: explorer.sourceCounts,
    onToggleSource: explorer.toggleSource,
    onReset: onResetRefine,
  }

  const summary = (
    <FlowSummary
      species={selection?.species ?? 0}
      sequences={flow.sequences}
      seconds={flow.cost.seconds}
      level={flow.cost.level}
      overallSpecies={explorer.overviewSpeciesTotal}
    />
  )
  const nextButton = nextLabel ? (
    <Button
      type="button"
      size="sm"
      className="h-9 gap-1.5"
      disabled={!picked}
      onClick={onNext}
    >
      {nextLabel}
      <ArrowRight className="h-4 w-4" />
    </Button>
  ) : null

  return (
    <div className="relative flex h-[calc(100dvh-4rem)] flex-col">
      {explorer.isFetching && hasGenes ? (
        <div
          className="absolute left-0 right-0 top-0 z-20 h-0.5 overflow-hidden"
          aria-hidden
        >
          <div className="h-full w-1/3 animate-pulse rounded-full bg-primary/70" />
        </div>
      ) : null}

      {hasGenes ? (
        <header className="z-10 shrink-0 border-b border-border/60 bg-background/95 backdrop-blur-sm supports-[backdrop-filter]:bg-background/75">
          <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-2 px-3 py-2.5 sm:px-4 lg:px-6">
            {!inHero ? (
              <>
                <h1 className="sr-only">Genes</h1>
                {queryBar}
              </>
            ) : null}
            <FlowStepNav
              step={flow.step}
              enabled={{ ask: true, explore: hasGenes, download: picked }}
              onStepChange={flow.setStep}
              trailing={
                flow.step === "ask" ? null : (
                  <>
                    {summary}
                    {nextButton}
                  </>
                )
              }
            />
          </div>
        </header>
      ) : null}

      {explorer.treeError ? (
        <GenesErrorAlert
          title="Could not load the taxonomy"
          message={explorer.treeError}
          onRetry={explorer.refetchTree}
        />
      ) : null}
      {explorer.errorMessage ? (
        <GenesErrorAlert
          message={explorer.errorMessage}
          onRetry={explorer.refetch}
        />
      ) : null}

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1400px] px-3 py-6 sm:px-4 lg:px-6">
          {inHero ? (
            <FlowHero
              queryBar={queryBar}
              hasGenes={hasGenes}
              onExample={geneSet.applyExample}
              onContinue={() => flow.setStep("explore")}
            />
          ) : null}

          {flow.step === "explore" && hasGenes && !(explorer.errorMessage && !explorer.adapter) ? (
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <FlowClades
                rows={flow.cladeRows}
                scheme={flow.scheme}
                termCount={explorer.termCount}
                selected={flow.selected}
                expanded={explorer.expanded}
                minBand={flow.minBand}
                sort={flow.sort}
                onSortChange={flow.setSort}
                onToggleSelect={flow.toggleSelected}
                onToggleExpand={explorer.toggleExpanded}
                onSelectAll={flow.selectAllRoots}
                onClear={flow.clearSelection}
                viewRank={explorer.effectiveViewRank}
                rankOptions={explorer.rankOptions}
                hideAutoRank={explorer.hideAutoRank}
                rankSelectDisabled={explorer.rankSelectDisabled}
                rankSelectDisabledReason={explorer.rankSelectDisabledReason}
                onViewRankChange={explorer.setViewRank}
                loading={explorer.isLoading}
                lens={lens}
                onLensChange={flow.setLens}
                matrix={
                  <FlowMatrix
                    adapter={explorer.adapter}
                    filter={explorer.filter}
                    tree={explorer.tree}
                    expanded={explorer.expanded}
                    onToggleExpand={explorer.toggleExpanded}
                    viewRank={explorer.effectiveViewRank}
                    selected={flow.selected}
                    onToggleSelect={flow.toggleSelected}
                    refined={refineActiveCount(refineProps) > 0}
                  />
                }
                toolbarEnd={<FlowRefineSheet {...refineProps} className="lg:hidden" />}
              />
              <div className="hidden lg:sticky lg:top-0 lg:block lg:self-start">
                <FlowRefine {...refineProps} />
              </div>
            </div>
          ) : null}

          {flow.step === "download" && selection && flow.baseSelection ? (
            <FlowDownload
              baseItems={flow.baseSelection.items}
              annotationIds={selection.annotationIds}
              excluded={flow.excluded}
              onToggleExclude={flow.toggleExcluded}
              onRestoreAll={flow.restoreExcluded}
              terms={explorer.adapterTerms}
              speciesLabel={flow.speciesLabel}
              names={explorer.active}
              includeTaxids={explorer.includeTaxids}
              excludeTaxids={explorer.excludeTaxids}
              rule={flow.rule}
              onRuleChange={flow.setRule}
              sequences={flow.sequences}
              seconds={flow.cost.seconds}
              level={flow.cost.level}
              onBack={() => flow.setStep("explore")}
              compare={
                <FlowCompare
                  names={explorer.active}
                  items={[...selection.items]
                    .sort((x, y) => y.k - x.k)
                    .map(({ row }) => ({
                      annotationId: row.annotationId,
                      species: flow.speciesLabel(row.taxid),
                      source: row.source,
                    }))}
                />
              }
            />
          ) : null}
        </div>
      </main>

      {hasGenes && !inHero && nextButton ? (
        <footer className="shrink-0 border-t border-border/60 bg-background sm:hidden">
          <div className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="min-w-0">{summary}</div>
            {nextButton}
          </div>
        </footer>
      ) : null}

      <GenesPrefixSheet
        open={geneSet.prefixSheet.open}
        onClose={geneSet.cancelPrefix}
        onApply={geneSet.applyPrefix}
        onApplyTerm={geneSet.applyPrefixTerm}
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

export default function GenesFlowPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100dvh-4rem)] items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-muted border-t-primary" />
        </div>
      }
    >
      <GenesFlowContent />
    </Suspense>
  )
}
