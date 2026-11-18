"use client"

import {
  GenesRankSelect,
  type GenesRankOption,
} from "@/components/genes/genes-rank-select"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

interface GenesDistributionToolbarProps {
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank?: boolean
  rankSelectDisabled?: boolean
  rankSelectDisabledReason?: string | null
  onViewRankChange: (rank: string | null) => void
  unit: CountUnit
  onUnitChange: (unit: CountUnit) => void
  zeroHitCount?: number
  onReviewZeroHits?: () => void
  className?: string
}

export function GenesDistributionToolbar({
  viewRank,
  rankOptions,
  hideAutoRank,
  rankSelectDisabled,
  rankSelectDisabledReason,
  onViewRankChange,
  unit,
  onUnitChange,
  zeroHitCount = 0,
  onReviewZeroHits,
  className,
}: GenesDistributionToolbarProps) {
  return (
    <GenesViewToolbar className={cn(className)}>
      <GenesRankSelect
        viewRank={viewRank}
        options={rankOptions}
        hideAuto={hideAutoRank}
        disabled={rankSelectDisabled}
        disabledReason={rankSelectDisabledReason}
        onViewRankChange={onViewRankChange}
        className="w-[11rem]"
        triggerClassName="h-9 rounded-md border-border bg-background px-2 text-xs font-normal shadow-none"
      />

      <GenesSegmentedControl
        label="Count unit"
        value={unit}
        onChange={onUnitChange}
        options={[
          { id: "annotations", label: "Annotations" },
          { id: "species", label: "Species" },
        ]}
      />

      {zeroHitCount > 0 ? (
        <span className="text-xs text-muted-foreground sm:text-sm">
          {zeroHitCount.toLocaleString()} gene
          {zeroHitCount === 1 ? "" : "s"} had no hits
          {onReviewZeroHits ? (
            <>
              {" · "}
              <button
                type="button"
                className="font-medium text-foreground underline-offset-2 hover:underline"
                onClick={onReviewZeroHits}
              >
                Review
              </button>
            </>
          ) : null}
        </span>
      ) : null}

    </GenesViewToolbar>
  )
}
