"use client"

import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import type { AxisMode } from "@/lib/genes/lengths"

const OPTIONS: { id: AxisMode; label: string }[] = [
  { id: "span", label: "Same span" },
  { id: "own", label: "Each gene" },
  { id: "common", label: "Shared" },
]

export const AXIS_MODE_HINT: Record<AxisMode, string> = {
  span: "Every gene's log scale is as wide as the widest one, so equal box widths mean equal spread. Positions still differ between genes: read each scale under the name.",
  own: "Each gene's log scale is fitted to its own lengths, so every box uses its full column.",
  common: "One log scale for all genes: lengths line up across columns, but genes with a narrow range look squeezed.",
}

interface GenesAxisModeProps {
  value: AxisMode
  onChange: (mode: AxisMode) => void
}

/** How the genes' length scales relate to each other (all are log scales). */
export function GenesAxisMode({ value, onChange }: GenesAxisModeProps) {
  return (
    <div className="flex items-center gap-1.5" title={AXIS_MODE_HINT[value]}>
      <span className="text-sm text-muted-foreground">Scale</span>
      <GenesSegmentedControl label="Gene length scale" size="sm" value={value} options={OPTIONS} onChange={onChange} />
    </div>
  )
}
