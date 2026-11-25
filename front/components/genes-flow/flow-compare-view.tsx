"use client"

import { useCallback, useEffect, useState } from "react"
import { Pin } from "lucide-react"
import { toast } from "sonner"

import {
  FlowCompareTracks,
  type CompareFeatureMode,
} from "@/components/genes-flow/flow-compare-tracks"
import { FlowCompareToolbar } from "@/components/genes-flow/flow-compare-toolbar"
import { Button } from "@/components/ui/button"
import { GenesStateCard as FlowStateCard } from "@/components/genes/genes-state-card"
import { requestDownload } from "@/lib/api/xrefs"
import type { TranscriptPin } from "@/lib/genes/compare-store"
import {
  buildSequencesBody,
  downloadErrorMessage,
  downloadProgressText,
  sequencesDownloadReady,
  triggerBlobDownload,
  type SequencesDownloadParams,
} from "@/lib/genes/sequences-download"
import { toastUndo } from "@/lib/genes/toast-undo"
import { cn } from "@/lib/utils"

const ZOOM_MIN = 1
const ZOOM_MAX = 8
const ZOOM_STEP = 1.5

interface FlowCompareViewProps {
  pins: TranscriptPin[]
  onPinsChange: (pins: TranscriptPin[]) => void
  className?: string
}

export function FlowCompareView({
  pins,
  onPinsChange,
  className,
}: FlowCompareViewProps) {
  const setPins = onPinsChange
  const clearPins = useCallback(() => onPinsChange([]), [onPinsChange])
  const unpin = useCallback(
    (id: string) => onPinsChange(pins.filter((p) => p.id !== id)),
    [pins, onPinsChange],
  )
  const setPinTranscript = useCallback(
    (id: string, transcriptId: string | null) =>
      onPinsChange(pins.map((p) => (p.id === id ? { ...p, transcriptId } : p))),
    [pins, onPinsChange],
  )

  const [zoom, setZoom] = useState(1)
  const [featureMode, setFeatureMode] =
    useState<CompareFeatureMode>("all")
  const [resolvedMap, setResolvedMap] = useState<
    Record<string, string | null>
  >({})
  const [downloading, setDownloading] = useState(false)

  // Keep the user's zoom while pins are added or removed; reset only when the set empties.
  const hasPins = pins.length > 0
  useEffect(() => {
    if (!hasPins) setZoom(1)
  }, [hasPins])

  const onResolvedTranscripts = useCallback(
    (map: Record<string, string | null>) => {
      setResolvedMap((prev) => {
        const keys = Object.keys(map)
        if (
          keys.length === Object.keys(prev).length &&
          keys.every((k) => prev[k] === map[k])
        ) {
          return prev
        }
        return map
      })
    },
    [],
  )

  const downloadReady = sequencesDownloadReady(pins, resolvedMap)

  const onClear = useCallback(() => {
    const snapshot = [...pins]
    if (!snapshot.length) return
    clearPins()
    toastUndo(
      `Cleared ${snapshot.length} pin${snapshot.length === 1 ? "" : "s"} · Undo`,
      () => setPins(snapshot),
    )
  }, [pins, clearPins, setPins])

  const onRemovePin = useCallback(
    (pinId: string) => {
      const snapshot = [...pins]
      const pin = snapshot.find((p) => p.id === pinId)
      if (!pin) return
      unpin(pinId)
      toastUndo(`Removed ${pin.geneName} · Undo`, () => setPins(snapshot))
    },
    [pins, unpin, setPins],
  )

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(ZOOM_MIN, Math.round((z / ZOOM_STEP) * 100) / 100))
  }, [])

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(ZOOM_MAX, Math.round(z * ZOOM_STEP * 100) / 100))
  }, [])

  const onDownload = useCallback(
    async (params: SequencesDownloadParams) => {
      const body = buildSequencesBody(pins, resolvedMap, params)
      if (!body) {
        toast.error("Waiting for transcript models…")
        return
      }
      setDownloading(true)
      try {
        const toastId = "sequences-export"
        const result = await requestDownload(body, {
          onProgress: (status) => {
            toast.loading(downloadProgressText(status), { id: toastId })
          },
        })
        toast.dismiss(toastId)
        triggerBlobDownload(result.blob, result.filename)
        const skipped = result.skippedCount
        toast.success(
          `Downloaded ${result.sequenceCount} sequence${
            result.sequenceCount === 1 ? "" : "s"
          }${skipped ? ` (${skipped} gene${skipped === 1 ? "" : "s"} skipped)` : ""}`,
        )
      } catch (err) {
        toast.dismiss("sequences-export")
        toast.error(downloadErrorMessage(err))
      } finally {
        setDownloading(false)
      }
    },
    [pins, resolvedMap],
  )

  if (!pins.length) {
    return (
      <FlowStateCard
        className={className}
        icon={<Pin />}
        title="Nothing to compare"
        hint="None of the included annotations has a located copy of this gene."
      />
    )
  }

  return (
    <section
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-hidden",
        className,
      )}
    >
      <FlowCompareToolbar
        pinCount={pins.length}
        featureMode={featureMode}
        onFeatureModeChange={setFeatureMode}
        zoom={zoom}
        zoomMin={ZOOM_MIN}
        zoomMax={ZOOM_MAX}
        onZoomOut={zoomOut}
        onZoomIn={zoomIn}
        onClear={onClear}
        downloadDisabled={!downloadReady}
        downloading={downloading}
        onDownload={onDownload}
      />

      <FlowCompareTracks
        pins={pins}
        onSetTranscript={setPinTranscript}
        onRemovePin={onRemovePin}
        onResolvedTranscripts={onResolvedTranscripts}
        zoom={zoom}
        featureMode={featureMode}
      />
    </section>
  )
}
