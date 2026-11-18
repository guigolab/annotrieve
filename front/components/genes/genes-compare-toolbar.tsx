"use client"

import { useMemo, useState } from "react"
import { Download, Minus, Pin, Plus } from "lucide-react"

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
  downloading?: boolean
  onDownload: (params: SequencesDownloadParams) => void
  className?: string
}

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
  downloading = false,
  onDownload,
  className,
}: GenesCompareToolbarProps) {
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [action, setAction] = useState<SequenceAction>("cds")
  const [bufferBp, setBufferBp] = useState("0")
  const [includeExonCoords, setIncludeExonCoords] = useState(false)

  const bufferValue = useMemo(() => clampBufferBp(bufferBp), [bufferBp])
  const bufferInvalid =
    action === "transcript" &&
    bufferBp.trim() !== "" &&
    !Number.isFinite(Number(bufferBp))
  const canSubmit =
    !downloadDisabled && !downloading && !bufferInvalid && pinCount > 0

  const waitingTitle = downloadDisabled
    ? "Waiting for transcript models…"
    : undefined

  return (
    <GenesViewToolbar className={cn(className)}>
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
        options={[
          { id: "all", label: "All" },
          { id: "exons", label: "Exons" },
          { id: "cds", label: "CDS" },
        ]}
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
              className="h-9 gap-1.5 px-2 text-xs"
              disabled={pinCount === 0}
              title={waitingTitle}
              aria-label="Download sequences"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-3 p-3">
            <div className="space-y-1.5">
              <p className="text-xs font-medium">Sequence type</p>
              <GenesSegmentedControl
                label="Sequence type"
                value={action}
                onChange={setAction}
                stretch
                size="sm"
                options={[
                  { id: "cds", label: "CDS" },
                  { id: "transcript", label: "Transcript" },
                  { id: "protein", label: "Protein" },
                ]}
              />
              <p className="text-[11px] leading-snug text-muted-foreground">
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
                type="number"
                min={0}
                max={MAX_SEQUENCES_BUFFER_BP}
                step={1}
                value={bufferBp}
                disabled={action !== "transcript"}
                onChange={(e) => setBufferBp(e.target.value)}
                className="h-8"
              />
              <p className="text-[11px] text-muted-foreground">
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
              <span className="text-[11px] tabular-nums text-muted-foreground">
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
                  onDownload({
                    action,
                    bufferBp: bufferValue,
                    includeExonCoords,
                  })
                }}
              >
                {downloading ? "Downloading…" : "Download FASTA"}
              </Button>
            </div>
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
