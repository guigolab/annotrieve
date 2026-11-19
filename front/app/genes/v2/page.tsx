"use client"

import { Suspense, useCallback, useState } from "react"

import { GenesCompareView } from "@/components/genes/genes-compare-view"
import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { GenesPrefixSheet } from "@/components/genes/genes-prefix-sheet"
import { GenesQueryBar } from "@/components/genes/genes-query-bar"
import { GenesV2Download } from "@/components/genes-v2/genes-v2-download"
import { GenesV2Results } from "@/components/genes-v2/genes-v2-results"
import {
  GenesV2Hero,
  GenesV2Examples,
} from "@/components/genes-v2/genes-v2-hero"
import { useGeneSetInput } from "@/lib/hooks/use-gene-set-input"
import { cn } from "@/lib/utils"
import { useGenesExplorer } from "@/lib/hooks/use-genes-explorer"

/**
 * Genes, v2: one search box, then a single results screen that adapts to the number of genes.
 * The overview and the annotation list share one screen; Download is always one click away;
 * Compare is a separate screen reached from the list.
 */
function GenesV2Content() {
  const explorer = useGenesExplorer({ alwaysAnnotations: true })
  const geneSet = useGeneSetInput()
  const [editorOpenSignal, setEditorOpenSignal] = useState(0)

  const setCoverage = explorer.setCoverage
  const termCount = explorer.termCount
  const setView = explorer.setView
  const commitNames = geneSet.commitNames

  const onApplyText = useCallback(
    (names: string[]) => commitNames(names, { replace: true }),
    [commitNames],
  )
  const onCoverageChange = useCallback(
    (range: Parameters<typeof setCoverage>[0]) => setCoverage(range, termCount),
    [setCoverage, termCount],
  )
  const onReviewZeroHits = useCallback(
    () => setEditorOpenSignal((n) => n + 1),
    [],
  )
  const onGoToCompare = useCallback(() => setView("compare"), [setView])
  const onBackToResults = useCallback(() => setView("distribution"), [setView])

  const hero = !explorer.showResults
  const comparing = explorer.view === "compare"

  return (
    <div className="relative flex h-[calc(100vh-4rem)] flex-col">
      {explorer.isFetching ? (
        <div
          className="absolute left-0 right-0 top-0 z-20 h-0.5 overflow-hidden"
          aria-hidden
        >
          <div className="h-full w-1/3 animate-pulse rounded-full bg-primary/70" />
        </div>
      ) : null}

      {/* One header for both states. On the first screen it is centred and large; after a
          search the same search bar docks to the top. The children keep their positions, so the
          input keeps focus across the change. */}
      <header
        className={cn(
          hero
            ? "flex flex-1 flex-col items-center justify-center gap-6 px-4 pb-16"
            : "z-10 shrink-0 border-b border-border/60 bg-background/95 px-3 py-2.5 backdrop-blur-sm sm:px-4 lg:px-6",
        )}
      >
        {hero ? <GenesV2Hero /> : null}
        <div className={cn("w-full", hero && "max-w-2xl")}>
          <GenesQueryBar
            variant={hero ? "hero" : "docked"}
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
            trailing={
              hero ? null : (
                <GenesV2Download
                  adapter={explorer.adapter}
                  getPipeline={explorer.getAnnotationsPipeline}
                  activeTerms={explorer.adapterTerms}
                  includeTaxids={explorer.includeTaxids}
                  excludeTaxids={explorer.excludeTaxids}
                  scopeTotal={explorer.overviewAnnotationTotal}
                />
              )
            }
          />
        </div>
        {hero ? <GenesV2Examples onExample={geneSet.applyExample} /> : null}
      </header>

      {hero ? null : explorer.errorMessage ? (
        <GenesErrorAlert
          message={explorer.errorMessage}
          onRetry={explorer.refetch}
        />
      ) : null}

      {hero ? null : (
        <main className="flex min-h-0 flex-1 flex-col px-3 py-3 sm:px-4 lg:px-6 sm:py-4">
          {comparing ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card">
              <GenesCompareView
                className="h-full min-h-0"
                onGoToAnnotations={onBackToResults}
              />
            </div>
          ) : (
            <GenesV2Results
              explorer={explorer}
              onReviewZeroHits={onReviewZeroHits}
              onGoToCompare={onGoToCompare}
              onCoverageChange={onCoverageChange}
            />
          )}
        </main>
      )}

      <PrefixSheet geneSet={geneSet} explorer={explorer} />
    </div>
  )
}

function PrefixSheet({
  geneSet,
  explorer,
}: {
  geneSet: ReturnType<typeof useGeneSetInput>
  explorer: ReturnType<typeof useGenesExplorer>
}) {
  return (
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
  )
}

export default function GenesV2Page() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-muted border-t-primary" />
        </div>
      }
    >
      <GenesV2Content />
    </Suspense>
  )
}
