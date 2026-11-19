"use client"

import { useCallback, useEffect, useMemo, useRef } from "react"

import { GenesAnnotationsView } from "@/components/genes/genes-annotations-view"
import { GenesOverviewSection } from "@/components/genes/genes-overview"
import { formatGenesStat } from "@/components/genes/genes-stat"
import type { GenesExplorer } from "@/lib/hooks/use-genes-explorer"
import {
  listAlwaysVisible,
  overviewPaneWidth,
  resultsLayout,
} from "@/lib/genes/v2/layout"
import { cn } from "@/lib/utils"

interface GenesV2ResultsProps {
  explorer: GenesExplorer
  onReviewZeroHits: () => void
  onGoToCompare: () => void
  onCoverageChange: (range: Parameters<GenesExplorer["setCoverage"]>[0]) => void
}

/**
 * The results screen. The overview (taxonomy and genes) is as wide as its genes need, and the
 * annotations of the clicked clade fill the rest. With 1 to 5 genes the list is always shown;
 * with more it opens once a clade is selected.
 */
export function GenesV2Results({
  explorer,
  onReviewZeroHits,
  onGoToCompare,
  onCoverageChange,
}: GenesV2ResultsProps) {
  const { termCount, listFilters, patchListFilters, tree } = explorer
  const layout = resultsLayout(termCount)
  const selectedId =
    listFilters.includeTaxids.length === 1 ? listFilters.includeTaxids[0]! : null
  const showList = listAlwaysVisible(termCount) || selectedId != null
  const paneWidth = overviewPaneWidth(termCount)

  const onSelectRow = useCallback(
    (id: string) => {
      patchListFilters({ includeTaxids: selectedId === id ? [] : [id] })
    },
    [patchListFilters, selectedId],
  )

  // For a few genes, open on the biggest clade so the list is never empty.
  const autoKey = useRef<string>("")
  const queryKey = useMemo(() => explorer.queryNames.join("|"), [explorer.queryNames])
  const firstRoot = tree?.roots[0]?.id ?? null
  useEffect(() => {
    if (!listAlwaysVisible(termCount) || !firstRoot) return
    if (autoKey.current === queryKey) return
    autoKey.current = queryKey
    if (!listFilters.includeTaxids.length) {
      patchListFilters({ includeTaxids: [firstRoot] })
    }
  }, [termCount, firstRoot, queryKey, listFilters.includeTaxids.length, patchListFilters])

  const zero = explorer.matchedNothing
  const answer = explorer.isLoading
    ? "Searching…"
    : formatGenesStat(
        explorer.overviewAnnotationTotal,
        explorer.overviewSpeciesTotal,
      )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <p className="font-medium text-foreground" aria-live="polite">
          {answer}
        </p>
        {zero.length ? (
          <p className="text-muted-foreground">
            No match for{" "}
            <span className="font-mono text-foreground">
              {zero
                .slice(0, 3)
                .map((t) => t.name)
                .join(", ")}
              {zero.length > 3 ? ` +${zero.length - 3}` : ""}
            </span>
            {" · "}
            <button
              type="button"
              className="font-medium text-foreground underline-offset-2 hover:underline"
              onClick={onReviewZeroHits}
            >
              Review
            </button>
          </p>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        <section
          aria-label="Overview by clade"
          data-layout={layout}
          className={cn(
            "flex min-h-[16rem] min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card max-lg:flex-1",
            paneWidth != null
              ? "lg:w-[var(--pane-w)] lg:max-w-[60%] lg:shrink-0"
              : showList
                ? "lg:flex-1"
                : "flex-1",
          )}
          style={
            paneWidth != null
              ? ({ "--pane-w": `${paneWidth}px` } as React.CSSProperties)
              : undefined
          }
        >
          <GenesOverviewSection
            className="h-full min-h-0"
            adapter={explorer.adapter}
            filter={explorer.filter}
            tree={explorer.tree}
            expanded={explorer.expanded}
            loading={explorer.isLoading}
            onToggleExpand={explorer.toggleExpanded}
            unit={explorer.unit}
            onUnitChange={explorer.setUnit}
            zeroHitCount={0}
            viewRank={explorer.effectiveViewRank}
            rankOptions={explorer.rankOptions}
            hideAutoRank={explorer.hideAutoRank}
            rankSelectDisabled={explorer.rankSelectDisabled}
            rankSelectDisabledReason={explorer.rankSelectDisabledReason}
            onViewRankChange={explorer.setViewRank}
            selectedId={selectedId}
            onSelectRow={onSelectRow}
          />
        </section>

        {showList ? (
          <section
            aria-label="Annotations"
            className={cn(
              "flex min-h-[20rem] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card",
              layout === "wide" && "lg:max-w-[46%]",
            )}
          >
            <GenesAnnotationsView
              className="h-full min-h-0"
              adapter={explorer.adapter}
              filter={explorer.filter}
              hasExcludedNames={explorer.excluded.size > 0}
              taxonIndex={explorer.taxonIndex}
              listFilters={explorer.listFilters}
              onPatchListFilters={explorer.patchListFilters}
              pipeline={explorer.annotationsPipeline}
              overviewTotal={explorer.overviewAnnotationTotal}
              activeTerms={explorer.adapterTerms}
              activeNames={explorer.active}
              sources={explorer.sources}
              sourceCounts={explorer.sourceCounts}
              onToggleSource={explorer.toggleSource}
              coverage={explorer.coverage}
              onCoverageChange={onCoverageChange}
              matchedCounts={explorer.coverageData.matchedCounts}
              termCount={explorer.termCount}
              keep={explorer.keep}
              onKeepChange={explorer.setKeep}
              sort={explorer.sort}
              sortDir={explorer.sortDir}
              onSortChange={explorer.setSort}
              search={explorer.search}
              onSearchChange={explorer.setSearch}
              onReset={explorer.resetViewFilters}
              drawer={explorer.drawer}
              onOpenDrawer={explorer.openDrawer}
              onSetDrawerGene={explorer.setDrawerGene}
              onCloseDrawer={explorer.closeDrawer}
              onGoToCompare={onGoToCompare}
              loading={explorer.isLoading}
            />
          </section>
        ) : (
          <p className="hidden flex-1 items-center justify-center rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground lg:flex">
            Select a clade to see its annotations.
          </p>
        )}
      </div>
    </div>
  )
}
