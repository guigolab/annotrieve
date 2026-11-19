"use client"

import { useCallback, useEffect, useMemo, useRef } from "react"

import { GenesV2ListPane } from "@/components/genes-v2/genes-v2-list-pane"
import { GenesV2OverviewPane } from "@/components/genes-v2/genes-v2-overview-pane"
import { Pane, PaneHeader } from "@/components/genes-v2/genes-v2-pane"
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
 * The results screen: two panes with the same header. The taxonomy pane is as wide as its genes
 * need; the annotations of the selected taxon fill the rest. With 1 to 5 genes the list is
 * always there; with more it opens once a taxon is selected.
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
    listFilters.includeTaxids.length === 1
      ? listFilters.includeTaxids[0]!
      : null
  const showList = listAlwaysVisible(termCount) || selectedId != null
  const paneWidth = overviewPaneWidth(termCount)

  const onSelectRow = useCallback(
    (id: string) => {
      patchListFilters({ includeTaxids: selectedId === id ? [] : [id] })
    },
    [patchListFilters, selectedId],
  )

  // For a few genes, open on the biggest taxon so the list is never empty.
  const autoKey = useRef<string>("")
  const queryKey = useMemo(
    () => explorer.queryNames.join("|"),
    [explorer.queryNames],
  )
  const firstRoot = tree?.roots[0]?.id ?? null
  useEffect(() => {
    if (!listAlwaysVisible(termCount) || !firstRoot) return
    if (autoKey.current === queryKey) return
    autoKey.current = queryKey
    if (!listFilters.includeTaxids.length) {
      patchListFilters({ includeTaxids: [firstRoot] })
    }
  }, [
    termCount,
    firstRoot,
    queryKey,
    listFilters.includeTaxids.length,
    patchListFilters,
  ])

  return (
    <div
      data-layout={layout}
      className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row"
    >
      <GenesV2OverviewPane
        explorer={explorer}
        selectedId={selectedId}
        onSelectRow={onSelectRow}
        onReviewZeroHits={onReviewZeroHits}
        className={cn(
          "min-h-[16rem] max-lg:flex-1",
          paneWidth != null
            ? "lg:w-[var(--pane-w)] lg:max-w-[60%] lg:shrink-0"
            : "lg:flex-1",
        )}
        style={
          paneWidth != null
            ? ({ "--pane-w": `${paneWidth}px` } as React.CSSProperties)
            : undefined
        }
      />

      {showList ? (
        <GenesV2ListPane
          explorer={explorer}
          onGoToCompare={onGoToCompare}
          onCoverageChange={onCoverageChange}
          className={cn(
            "min-h-[20rem] flex-1",
            layout === "wide" && "lg:max-w-[46%]",
          )}
        />
      ) : (
        <Pane label="Annotations" className="hidden flex-1 lg:flex">
          <PaneHeader title="Annotations" subtitle="No taxon selected" />
          <p className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
            Select a taxon to see its annotations.
          </p>
        </Pane>
      )}
    </div>
  )
}
