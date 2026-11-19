"use client"

import { SlidersHorizontal } from "lucide-react"

import {
  GenesRankSelect,
  type GenesRankOption,
} from "@/components/genes/genes-rank-select"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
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

interface GenesViewMenuProps {
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank?: boolean
  rankSelectDisabled?: boolean
  rankSelectDisabledReason?: string | null
  onViewRankChange: (rank: string | null) => void
  unit: CountUnit
  onUnitChange: (unit: CountUnit) => void
}

/** "View" button and popover: group by rank, count annotations or species. */
export function GenesViewMenu({
  viewRank,
  rankOptions,
  hideAutoRank,
  rankSelectDisabled,
  rankSelectDisabledReason,
  onViewRankChange,
  unit,
  onUnitChange,
}: GenesViewMenuProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 text-xs"
          aria-label="View options"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          View
          <span className="text-muted-foreground">
            {unit === "species" ? "Species" : "Annotations"}
            {viewRank ? ` · ${viewRank}` : ""}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-3">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Group by</p>
          <GenesRankSelect
            viewRank={viewRank}
            options={rankOptions}
            hideAuto={hideAutoRank}
            disabled={rankSelectDisabled}
            disabledReason={rankSelectDisabledReason}
            onViewRankChange={onViewRankChange}
            className="w-full"
            triggerClassName="h-9 rounded-md border-border bg-background px-2 text-xs font-normal shadow-none"
          />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Count</p>
          <GenesSegmentedControl
            label="Count unit"
            value={unit}
            stretch
            onChange={onUnitChange}
            options={[
              { id: "annotations", label: "Annotations" },
              { id: "species", label: "Species" },
            ]}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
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
      <GenesViewMenu
        viewRank={viewRank}
        rankOptions={rankOptions}
        hideAutoRank={hideAutoRank}
        rankSelectDisabled={rankSelectDisabled}
        rankSelectDisabledReason={rankSelectDisabledReason}
        onViewRankChange={onViewRankChange}
        unit={unit}
        onUnitChange={onUnitChange}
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
