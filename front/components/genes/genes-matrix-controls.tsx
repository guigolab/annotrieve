"use client"

import { GenesRankSelect, type GenesRankOption } from "@/components/genes/genes-rank-select"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { AXIS_MODE_HINT, type AxisMode } from "@/lib/genes/lengths"
import type { CountUnit } from "@/lib/genes/view"
import { usePhone } from "@/lib/hooks/use-media-query"

/** Everything the Group by control needs; Presence and Length share it (and its value). */
export interface GroupByProps {
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank?: boolean
  disabled?: boolean
  disabledReason?: string | null
  onViewRankChange: (rank: string | null) => void
  /** The rank Auto resolved to, shown beside "Auto". */
  autoRank?: string | null
}

export function GenesGroupBy(p: GroupByProps) {
  const phone = usePhone()
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground">Group by</span>
      <GenesRankSelect
        viewRank={p.viewRank}
        options={p.rankOptions}
        hideAuto={p.hideAutoRank}
        disabled={p.disabled}
        disabledReason={p.disabledReason}
        onViewRankChange={p.onViewRankChange}
        triggerClassName="h-8 w-auto gap-1.5 border-transparent bg-transparent px-2 text-sm font-medium hover:bg-muted/60"
      />
      {!p.viewRank && !p.hideAutoRank && p.autoRank && !phone ? (
        <span className="text-xs text-muted-foreground">Auto: {p.autoRank}</span>
      ) : null}
    </div>
  )
}

const UNIT_OPTIONS: { id: CountUnit; label: string }[] = [
  { id: "annotations", label: "Annotations" },
  { id: "species", label: "Species" },
]

/** Presence: count annotations (each GFF once) or species (once, whatever their GFFs). */
export function GenesCountControl({ unit, onChange }: { unit: CountUnit; onChange: (unit: CountUnit) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground">Count</span>
      <GenesSegmentedControl label="Count" size="sm" value={unit} options={UNIT_OPTIONS} onChange={onChange} />
    </div>
  )
}

const AXIS_OPTIONS: { id: AxisMode; label: string }[] = [
  { id: "span", label: "Same span" },
  { id: "own", label: "Each gene" },
  { id: "common", label: "Shared" },
]

/** Length: how wide each gene's axis is. Its hint sits right under the toolbar. */
export function GenesScaleControl({ mode, onChange }: { mode: AxisMode; onChange: (mode: AxisMode) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground">Scale</span>
      <GenesSegmentedControl label="Scale" size="sm" value={mode} options={AXIS_OPTIONS} onChange={onChange} />
    </div>
  )
}

export function GenesScaleHint({ mode }: { mode: AxisMode }) {
  return <p className="-mt-1 pb-1.5 text-xs text-muted-foreground">{AXIS_MODE_HINT[mode]}</p>
}
