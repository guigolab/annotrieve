"use client"

import type { ReactNode } from "react"
import { Minus, Plus, SlidersHorizontal } from "lucide-react"

import type { CompareFeatureMode, CompareGrouping } from "@/components/genes/genes-compare-tracks"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { StructureLayoutOptions } from "@/lib/genes/structure-layout"
import { usePhone } from "@/lib/hooks/use-media-query"

const GROUP_OPTIONS: { id: CompareGrouping; label: string }[] = [
  { id: "gene", label: "By gene" },
  { id: "annotation", label: "By annotation" },
]

const FEATURE_OPTIONS: { id: CompareFeatureMode; label: string }[] = [
  { id: "all", label: "All" },
  { id: "exons", label: "Exons" },
  { id: "cds", label: "CDS" },
]

const VIEW_OPTIONS: { id: "tracks" | "table"; label: string }[] = [
  { id: "tracks", label: "Tracks" },
  { id: "table", label: "Table" },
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
  view: "tracks" | "table"
  onViewChange: (v: "tracks" | "table") => void
  layout: StructureLayoutOptions
  onLayoutChange: (layout: StructureLayoutOptions) => void
  zoom: number
  zoomMin: number
  zoomMax: number
  onZoomOut: () => void
  onZoomIn: () => void
  onClear: () => void
  /** Right-aligned: this tab's Download. */
  download?: ReactNode
  className?: string
}

/**
 * One row: what is drawn (Group, Show, View), a Display popover for how (introns, orientation,
 * zoom), and Clear. The FASTA download is the header button, named for this level.
 */
export function GenesCompareToolbar({
  pinCount,
  grouping,
  onGroupingChange,
  featureMode,
  onFeatureModeChange,
  view,
  onViewChange,
  layout,
  onLayoutChange,
  zoom,
  zoomMin,
  zoomMax,
  onZoomOut,
  onZoomIn,
  onClear,
  download,
  className,
}: GenesCompareToolbarProps) {
  // On a phone, Group, Show and View fold into the Display popover.
  const phone = usePhone()
  const what = (
    <>
      <GenesSegmentedControl label="Group models" size="sm" value={grouping} onChange={onGroupingChange} options={GROUP_OPTIONS} />
      {view === "tracks" ? (
        <GenesSegmentedControl label="Features shown" size="sm" value={featureMode} onChange={onFeatureModeChange} options={FEATURE_OPTIONS} />
      ) : null}
      <GenesSegmentedControl label="View" size="sm" value={view} onChange={onViewChange} options={VIEW_OPTIONS} />
    </>
  )
  return (
    <GenesViewToolbar className={className} trailing={download}>
      <p className="mr-1 text-sm">
        <span className="font-medium">Gene structures</span>
        <span className="tabular-nums text-muted-foreground"> · {pinCount.toLocaleString()} model{pinCount === 1 ? "" : "s"}</span>
      </p>
      {phone ? null : what}
      {view === "tracks" || phone ? (
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-sm font-normal text-muted-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              Display
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] space-y-3 p-3">
            {phone ? <div className="flex flex-col items-start gap-2">{what}</div> : null}
            {view === "tracks" ? (
            <>
            <div className="space-y-1.5">
              <p className="text-xs font-medium">Introns</p>
              <GenesSegmentedControl
                label="Introns"
                size="sm"
                stretch
                value={layout.compressIntrons ? "compressed" : "true"}
                onChange={(v) => onLayoutChange({ ...layout, compressIntrons: v === "compressed" })}
                options={INTRON_OPTIONS}
              />
              <p className="text-xs leading-snug text-muted-foreground">
                Compressed draws exons at true length and every intron at the same width, so exon layouts line up.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium">Orientation</p>
              <GenesSegmentedControl
                label="Orientation"
                size="sm"
                stretch
                value={layout.orient}
                onChange={(orient) => onLayoutChange({ ...layout, orient })}
                options={ORIENT_OPTIONS}
              />
              <p className="text-xs leading-snug text-muted-foreground">
                5′ → 3′ flips minus-strand models so every model reads from its start.
              </p>
            </div>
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
            </>
            ) : null}
          </PopoverContent>
        </Popover>
      ) : null}
      <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground" onClick={onClear}>
        Clear selection
      </Button>
    </GenesViewToolbar>
  )
}
