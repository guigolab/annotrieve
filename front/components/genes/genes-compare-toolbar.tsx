"use client"

import { useEffect, useMemo, useState } from "react"
import { AlertCircle, Check, Download, Loader2, Minus, Pin, Plus } from "lucide-react"

import type { CompareFeatureMode } from "@/components/genes/genes-compare-tracks"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { SequenceAction } from "@/lib/api/xrefs-types"
import { describeJob, type DownloadJob } from "@/lib/genes/download-job"
import {
  clampBufferBp,
  MAX_SEQUENCES_BUFFER_BP,
  type SequencesDownloadParams,
} from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

interface GenesCompareToolbarProps {
  pinCount: number
  featureMode: CompareFeatureMode
  onFeatureModeChange: (mode: CompareFeatureMode) => void
  zoom: number
  zoomMin: number
  zoomMax: number
  onZoomOut: () => void
  onZoomIn: () => void
  onClear: () => void
  onAddGenes: () => void
  downloadDisabled?: boolean
  /** The FASTA download in flight or just finished; the Download button shows it. */
  job: DownloadJob
  onDownload: (params: SequencesDownloadParams) => void
  onCancelDownload: () => void
  onDismissDownload: () => void
  className?: string
}

/** A finished download stays on the button this long (ms) before it goes back to "Download". */
const DONE_SHOWN_MS = 8000

const FEATURE_OPTIONS: { id: CompareFeatureMode; label: string }[] = [
  { id: "all", label: "All" },
  { id: "exons", label: "Exons" },
  { id: "cds", label: "CDS" },
]

const SEQUENCE_OPTIONS: { id: SequenceAction; label: string }[] = [
  { id: "cds", label: "CDS" },
  { id: "transcript", label: "Transcript" },
  { id: "protein", label: "Protein" },
]

const SEQUENCE_HELP: Record<SequenceAction, string> = {
  cds: "Coding sequence only (spliced CDS).",
  transcript: "Full transcript sequence, with optional flank.",
  protein: "Translated protein sequence from the CDS.",
}

export function GenesCompareToolbar({
  pinCount,
  featureMode,
  onFeatureModeChange,
  zoom,
  zoomMin,
  zoomMax,
  onZoomOut,
  onZoomIn,
  onClear,
  onAddGenes,
  downloadDisabled = false,
  job,
  onDownload,
  onCancelDownload,
  onDismissDownload,
  className,
}: GenesCompareToolbarProps) {
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [action, setAction] = useState<SequenceAction>("cds")
  const [bufferBp, setBufferBp] = useState("0")
  const [includeExonCoords, setIncludeExonCoords] = useState(false)

  const bufferValue = useMemo(() => clampBufferBp(bufferBp), [bufferBp])
  const canSubmit = !downloadDisabled && pinCount > 0
  const view = describeJob(job)
  const busy = job.phase === "active"

  // A finished download clears itself from the button, unless its details are being read.
  useEffect(() => {
    if (job.phase !== "done" || downloadOpen) return
    const t = window.setTimeout(onDismissDownload, DONE_SHOWN_MS)
    return () => window.clearTimeout(t)
  }, [job.phase, downloadOpen, onDismissDownload])

  const waitingTitle = downloadDisabled
    ? "Waiting for transcript models…"
    : undefined

  return (
    <GenesViewToolbar className={className}>
      <span className="inline-flex items-center gap-1.5 text-sm font-medium">
        <Pin className="h-4 w-4 text-primary" aria-hidden />
        <span className="tabular-nums text-muted-foreground">
          {pinCount.toLocaleString()} pinned
        </span>
      </span>

      <GenesSegmentedControl
        label="Feature display"
        value={featureMode}
        onChange={onFeatureModeChange}
        options={FEATURE_OPTIONS}
      />

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label="Zoom"
          className="inline-flex items-center gap-0.5"
        >
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9"
            aria-label="Zoom out"
            disabled={zoom <= zoomMin}
            onClick={onZoomOut}
          >
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="min-w-[2.75rem] text-center text-xs tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9"
            aria-label="Zoom in"
            disabled={zoom >= zoomMax}
            onClick={onZoomIn}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>

        <Popover open={downloadOpen} onOpenChange={setDownloadOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={cn(
                "relative h-9 gap-1.5 overflow-hidden px-2 text-xs",
                job.phase !== "idle" && "min-w-[9.5rem] justify-start tabular-nums",
                job.phase === "error" && "border-destructive/60 text-destructive hover:text-destructive",
              )}
              disabled={pinCount === 0 && job.phase === "idle"}
              title={job.phase === "idle" ? waitingTitle : view.detail}
              aria-label={job.phase === "idle" ? "Download sequences" : `Download sequences: ${view.label}`}
            >
              {busy && view.percent != null ? (
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 bg-primary/15 transition-[width] duration-500"
                  style={{ width: `${view.percent}%` }}
                />
              ) : null}
              {busy && view.percent == null ? (
                <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 animate-pulse bg-primary/60" />
              ) : null}
              <span className="relative inline-flex items-center gap-1.5">
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : job.phase === "done" ? (
                  <Check className="h-3.5 w-3.5 text-primary" />
                ) : job.phase === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {view.label}
              </span>
              <span className="sr-only" role="status" aria-live="polite">
                {job.phase === "idle" ? "" : `${view.label}. ${view.detail}`}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-3 p-3">
            {job.phase !== "idle" ? (
              <JobPanel
                job={job}
                onCancel={onCancelDownload}
                onDismiss={onDismissDownload}
              />
            ) : (
              <>
            <div className="space-y-1.5">
              <p className="text-xs font-medium">Sequence type</p>
              <GenesSegmentedControl
                label="Sequence type"
                value={action}
                onChange={setAction}
                stretch
                size="sm"
                options={SEQUENCE_OPTIONS}
              />
              <p className="text-xs leading-snug text-muted-foreground">
                {SEQUENCE_HELP[action]}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="compare-seq-buffer"
                className={cn(
                  "text-xs",
                  action !== "transcript" && "text-muted-foreground",
                )}
              >
                Buffer (bp)
              </Label>
              <Input
                id="compare-seq-buffer"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={bufferBp}
                disabled={action !== "transcript"}
                onChange={(e) => setBufferBp(e.target.value.replace(/\D/g, ""))}
                onBlur={() => setBufferBp(String(clampBufferBp(bufferBp)))}
                className="h-8"
              />
              <p className="text-xs text-muted-foreground">
                Extra flank on each side (0–{MAX_SEQUENCES_BUFFER_BP.toLocaleString()}).
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="compare-seq-exon-coords"
                checked={includeExonCoords}
                onCheckedChange={(v) => setIncludeExonCoords(v === true)}
              />
              <Label
                htmlFor="compare-seq-exon-coords"
                className="cursor-pointer text-xs font-normal"
              >
                Include exon coordinates
              </Label>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
              <span className="text-xs tabular-nums text-muted-foreground">
                {pinCount.toLocaleString()} transcript
                {pinCount === 1 ? "" : "s"}
              </span>
              <Button
                type="button"
                size="sm"
                className="h-8"
                disabled={!canSubmit}
                title={waitingTitle}
                onClick={() => {
                  setBufferBp(String(bufferValue))
                  onDownload({
                    action,
                    bufferBp: bufferValue,
                    includeExonCoords,
                  })
                }}
              >
                Download FASTA
              </Button>
            </div>
              </>
            )}
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 px-2 text-xs"
          onClick={onClear}
        >
          Clear
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 px-2 text-xs"
          onClick={onAddGenes}
        >
          Add genes
        </Button>
      </div>
    </GenesViewToolbar>
  )
}

/** The popover while a download is running, done or failed: what the server says, and what to do. */
function JobPanel({
  job,
  onCancel,
  onDismiss,
}: {
  job: DownloadJob
  onCancel: () => void
  onDismiss: () => void
}) {
  const view = describeJob(job)
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-xs font-medium">
          {job.phase === "error" ? "Download failed" : job.phase === "done" ? "Download finished" : "Preparing your FASTA"}
        </p>
        <p className="text-xs leading-snug text-muted-foreground">{view.detail}</p>
        {job.phase === "active" ? (
          <div
            role="progressbar"
            aria-label="Download progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={view.percent ?? undefined}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn("h-full rounded-full bg-primary transition-[width] duration-500", view.percent == null && "w-1/3 animate-pulse")}
              style={view.percent == null ? undefined : { width: `${view.percent}%` }}
            />
          </div>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
        {job.phase === "done" && job.reportUrl ? (
          <a
            href={job.reportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary underline-offset-2 hover:underline"
          >
            Per-gene report
          </a>
        ) : (
          <span />
        )}
        {job.phase === "active" ? (
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button type="button" size="sm" className="h-8" onClick={onDismiss}>
            {job.phase === "error" ? "Try again" : "New download"}
          </Button>
        )}
      </div>
    </div>
  )
}
