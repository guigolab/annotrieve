"use client"

import { GenesViewMenu } from "@/components/genes/genes-distribution-toolbar"
import { GenesOverviewSection } from "@/components/genes/genes-overview"
import { formatGenesStat } from "@/components/genes/genes-stat"
import { Pane, PaneHeader } from "@/components/genes-v2/genes-v2-pane"
import type { GenesExplorer } from "@/lib/hooks/use-genes-explorer"
import { cn } from "@/lib/utils"

interface GenesV2OverviewPaneProps {
  explorer: GenesExplorer
  selectedId: string | null
  onSelectRow: (id: string) => void
  /** Opens the gene-set editor on the names that matched nothing. */
  onReviewZeroHits: () => void
  className?: string
  style?: React.CSSProperties
}

/** Left pane: genes by taxon. Clicking a taxon selects it for the list. */
export function GenesV2OverviewPane({
  explorer,
  selectedId,
  onSelectRow,
  onReviewZeroHits,
  className,
  style,
}: GenesV2OverviewPaneProps) {
  const notFound = explorer.matchedNothing.length
  return (
    <Pane label="Taxonomy" className={cn(className)} style={style}>
      <PaneHeader
        title="Taxonomy"
        subtitle={
          explorer.isLoading
            ? "Searching…"
            : formatGenesStat(
                explorer.overviewAnnotationTotal,
                explorer.overviewSpeciesTotal,
              )
        }
        controls={
          <>
            <GenesViewMenu
              viewRank={explorer.effectiveViewRank}
              rankOptions={explorer.rankOptions}
              hideAutoRank={explorer.hideAutoRank}
              rankSelectDisabled={explorer.rankSelectDisabled}
              rankSelectDisabledReason={explorer.rankSelectDisabledReason}
              onViewRankChange={explorer.setViewRank}
              unit={explorer.unit}
              onUnitChange={explorer.setUnit}
            />
            {notFound > 0 ? (
              <button
                type="button"
                onClick={onReviewZeroHits}
                className="text-xs text-amber-700 underline-offset-2 hover:underline dark:text-amber-300"
              >
                {notFound.toLocaleString()} not found · Review
              </button>
            ) : null}
          </>
        }
      />
      <GenesOverviewSection
        toolbar={false}
        className="min-h-0 flex-1"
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
    </Pane>
  )
}
