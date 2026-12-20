"use client"

import { GenesRankSelect, type GenesRankOption } from "@/components/genes/genes-rank-select"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { DisplaySetting } from "@/components/genes/genes-view-actions"
import type { CountUnit } from "@/lib/genes/view"
import { usePhone } from "@/lib/hooks/use-media-query"

/** Everything the Group by control needs. */
export interface GroupByProps {
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank?: boolean
  disabled?: boolean
  disabledReason?: string | null
  onViewRankChange: (rank: string | null) => void
  /** The rank Auto resolved to, shown beside "Auto". */
  autoRank?: string | null
  /** Just the select: no "Group by" word (a panel header). */
  bare?: boolean
}

export function GenesGroupBy(p: GroupByProps) {
  const phone = usePhone()
  return (
    <div className="flex items-center gap-1.5">
      {p.bare ? null : <span className="text-sm text-muted-foreground">Group by</span>}
      <GenesRankSelect
        viewRank={p.viewRank}
        options={p.rankOptions}
        hideAuto={p.hideAutoRank}
        disabled={p.disabled}
        disabledReason={p.disabledReason}
        onViewRankChange={p.onViewRankChange}
        triggerClassName={p.bare ? "h-8 w-auto gap-1 border-transparent bg-transparent px-2 text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground" : "h-8 w-auto gap-1.5 border-transparent bg-transparent px-2 text-sm font-medium hover:bg-muted/60"}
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

/** Presence, inside Display: count annotations (each GFF once) or species (once, whatever their GFFs). */
export function GenesCountControl({ unit, onChange }: { unit: CountUnit; onChange: (unit: CountUnit) => void }) {
  return (
    <DisplaySetting title="Count" hint="Annotations counts each GFF once; Species counts each species once, whatever its GFFs.">
      <GenesSegmentedControl label="Count" size="sm" stretch value={unit} options={UNIT_OPTIONS} onChange={onChange} />
    </DisplaySetting>
  )
}
