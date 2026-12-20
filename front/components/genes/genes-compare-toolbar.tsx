"use client"

import type { ReactNode } from "react"
import { Minus, Plus } from "lucide-react"

import type { CompareFeatureMode, CompareGrouping } from "@/components/genes/genes-compare-tracks"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { DisplaySetting, GenesDisplayButton } from "@/components/genes/genes-view-actions"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { Button } from "@/components/ui/button"
import type { StructureLayoutOptions } from "@/lib/genes/structure-layout"

const GROUP_OPTIONS: { id: CompareGrouping; label: string }[] = [
  { id: "gene", label: "By gene" },
  { id: "annotation", label: "By annotation" },
]

const FEATURE_OPTIONS: { id: CompareFeatureMode; label: string }[] = [
  { id: "all", label: "All" },
  { id: "exons", label: "Exons" },
  { id: "cds", label: "CDS" },
]

const INTRON_OPTIONS: { id: "true" | "compressed"; label: string }[] = [
  { id: "true", label: "True length" },
  { id: "compressed", label: "Compressed" },
]

const ORIENT_OPTIONS: { id: StructureLayoutOptions["orient"]; label: string }[] = [
  { id: "tx", label: "5′ → 3′" },
  { id: "genomic", label: "Genomic" },
]

interface GenesCompareToolbarProps {
  pinCount: number
  grouping: CompareGrouping
  onGroupingChange: (g: CompareGrouping) => void
  featureMode: CompareFeatureMode
  onFeatureModeChange: (mode: CompareFeatureMode) => void
  layout: StructureLayoutOptions
  onLayoutChange: (layout: StructureLayoutOptions) => void
  zoom: number
  zoomMin: number
  zoomMax: number
  onZoomOut: () => void
  onZoomIn: () => void
  /** Right-aligned: this tab's Download. */
  download?: ReactNode
  /** Replaces the "Gene structures" title, when this row is also the page's header. */
  leading?: ReactNode
  className?: string
}

/**
 * One row: the title on the left; Display (group, features, introns, orientation, zoom) and
 * Export on the right, like every tab.
 */
export function GenesCompareToolbar({
  pinCount,
  grouping,
  onGroupingChange,
  featureMode,
  onFeatureModeChange,
  layout,
  onLayoutChange,
  zoom,
  zoomMin,
  zoomMax,
  onZoomOut,
  onZoomIn,
  download,
  leading,
  className,
}: GenesCompareToolbarProps) {
  return (
    <GenesViewToolbar
      className={className}
      trailing={
        <>
          <GenesDisplayButton>
            <DisplaySetting title="Group models">
              <GenesSegmentedControl label="Group models" size="sm" stretch value={grouping} onChange={onGroupingChange} options={GROUP_OPTIONS} />
            </DisplaySetting>
            <DisplaySetting title="Features shown">
              <GenesSegmentedControl label="Features shown" size="sm" stretch value={featureMode} onChange={onFeatureModeChange} options={FEATURE_OPTIONS} />
            </DisplaySetting>
            <DisplaySetting
              title="Introns"
              hint="Compressed draws exons at true length and every intron at the same width, so exon layouts line up."
            >
              <GenesSegmentedControl
                label="Introns"
                size="sm"
                stretch
                value={layout.compressIntrons ? "compressed" : "true"}
                onChange={(v) => onLayoutChange({ ...layout, compressIntrons: v === "compressed" })}
                options={INTRON_OPTIONS}
              />
            </DisplaySetting>
            <DisplaySetting title="Orientation" hint="5′ → 3′ flips minus-strand models so every model reads from its start.">
              <GenesSegmentedControl
                label="Orientation"
                size="sm"
                stretch
                value={layout.orient}
                onChange={(orient) => onLayoutChange({ ...layout, orient })}
                options={ORIENT_OPTIONS}
              />
            </DisplaySetting>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium">Zoom</p>
              <div role="group" aria-label="Zoom" className="inline-flex items-center gap-0.5">
                <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label="Zoom out" disabled={zoom <= zoomMin} onClick={onZoomOut}>
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <span className="min-w-[2.75rem] text-center text-xs tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
                <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label="Zoom in" disabled={zoom >= zoomMax} onClick={onZoomIn}>
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </GenesDisplayButton>
          {download}
        </>
      }
    >
      {leading ?? (
        <p className="mr-1 text-sm">
          <span className="font-medium">Gene structures</span>
          <span className="tabular-nums text-muted-foreground"> · {pinCount.toLocaleString()} model{pinCount === 1 ? "" : "s"}</span>
        </p>
      )}
    </GenesViewToolbar>
  )
}
