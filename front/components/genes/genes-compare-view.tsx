"use client"

import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Pin } from "lucide-react"

import {
  GenesCompareTracks,
  type CompareFeatureMode,
  type CompareGrouping,
} from "@/components/genes/genes-compare-tracks"
import { GenesCompareToolbar } from "@/components/genes/genes-compare-toolbar"
import { Button } from "@/components/ui/button"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { useCompareStore } from "@/lib/genes/compare-store"
import type { StructureLayoutOptions } from "@/lib/genes/structure-layout"
import { toastUndo } from "@/lib/genes/toast-undo"
import { cn } from "@/lib/utils"

const ZOOM_MIN = 1
const ZOOM_MAX = 8
const ZOOM_STEP = 1.5

interface GenesCompareViewProps {
  onGoToAnnotations: () => void
  /** This tab's Download button. */
  download?: ReactNode
  className?: string
}

/** Selection: the gene models ticked in Annotations, drawn side by side ("Gene structures"). */
export function GenesCompareView({ onGoToAnnotations, download, className }: GenesCompareViewProps) {
  const pins = useCompareStore((s) => s.pins)
  const unpin = useCompareStore((s) => s.unpin)
  const clearPins = useCompareStore((s) => s.clearPins)
  const setPins = useCompareStore((s) => s.setPins)
  const setPinTranscript = useCompareStore((s) => s.setPinTranscript)
  const setResolved = useCompareStore((s) => s.setResolved)

  const [zoom, setZoom] = useState(1)
  const [featureMode, setFeatureMode] = useState<CompareFeatureMode>("all")
  const [grouping, setGrouping] = useState<CompareGrouping>("gene")
  const [view, setView] = useState<"tracks" | "table">("tracks")
  const [layout, setLayout] = useState<StructureLayoutOptions>({ orient: "tx", compressIntrons: false })

  // Keep the user's zoom while pins are added or removed; reset only when the set empties.
  const hasPins = pins.length > 0
  useEffect(() => {
    if (!hasPins) setZoom(1)
  }, [hasPins])

  const onClear = useCallback(() => {
    const snapshot = [...useCompareStore.getState().pins]
    if (!snapshot.length) return
    clearPins()
    toastUndo(`Cleared ${snapshot.length} gene model${snapshot.length === 1 ? "" : "s"} · Undo`, () => setPins(snapshot))
  }, [clearPins, setPins])

  const onRemovePin = useCallback(
    (pinId: string) => {
      const snapshot = [...useCompareStore.getState().pins]
      const pin = snapshot.find((p) => p.id === pinId)
      if (!pin) return
      unpin(pinId)
      toastUndo(`Removed ${pin.geneName} · Undo`, () => setPins(snapshot))
    },
    [unpin, setPins],
  )

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(ZOOM_MIN, Math.round((z / ZOOM_STEP) * 100) / 100))
  }, [])
  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(ZOOM_MAX, Math.round(z * ZOOM_STEP * 100) / 100))
  }, [])

  if (!pins.length) {
    return (
      <GenesStateCard
        className={className}
        icon={<Pin />}
        title="Nothing selected yet"
        hint="In Annotations, tick a row, or tick a gene's header to take it from every listed annotation. The models show here side by side."
        action={
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={onGoToAnnotations}>
            Go to Annotations
          </Button>
        }
      />
    )
  }

  return (
    <section className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", className)} aria-label="Gene structures">
      <GenesCompareToolbar
        pinCount={pins.length}
        grouping={grouping}
        onGroupingChange={setGrouping}
        featureMode={featureMode}
        onFeatureModeChange={setFeatureMode}
        view={view}
        onViewChange={setView}
        layout={layout}
        onLayoutChange={setLayout}
        zoom={zoom}
        zoomMin={ZOOM_MIN}
        zoomMax={ZOOM_MAX}
        onZoomOut={zoomOut}
        onZoomIn={zoomIn}
        onClear={onClear}
        download={download}
      />

      <GenesCompareTracks
        pins={pins}
        onSetTranscript={setPinTranscript}
        onRemovePin={onRemovePin}
        onResolvedTranscripts={setResolved}
        zoom={zoom}
        featureMode={featureMode}
        grouping={grouping}
        layout={layout}
        view={view}
      />
    </section>
  )
}
