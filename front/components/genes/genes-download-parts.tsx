"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Copy } from "lucide-react"
import { toast } from "sonner"

import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getDownloadQuota } from "@/lib/api/xrefs"
import type { DownloadBody, SequenceAction } from "@/lib/api/xrefs-types"
import { getXrefsApiBase, joinUrl } from "@/lib/config/env"
import { describeJob, useDownloadJob, type DownloadJob } from "@/lib/genes/download-job"
import {
  clampBufferBp,
  MAX_SEQUENCES_BUFFER_BP,
  type SequencesDownloadParams,
} from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

/** The FASTA server takes at most this many genes in one download. */
export const MAX_FASTA_GENES = 1000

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

/** A `curl` line that POSTs `body` as JSON to the xrefs API. */
export function curlPost(path: string, body: unknown): string {
  const url = joinUrl(getXrefsApiBase(), path)
  const json = JSON.stringify(body).replace(/'/g, "'\\''")
  return `curl -sS -X POST '${url}' -H 'Content-Type: application/json' -d '${json}'`
}

/** A `curl` line that asks the API for the same FASTA, for users who script it. */
export function curlFor(body: DownloadBody): string {
  return curlPost("/downloads", body)
}

/** `/hits` as TSV for the names and scope: the API side of the annotation list. */
export function hitsTsvUrl(names: string[], include: number[], exclude: number[]): string {
  const q = new URLSearchParams({ names: names.join(","), format: "tsv" })
  if (include.length) q.set("include_taxids", include.join(","))
  if (exclude.length) q.set("exclude_taxids", exclude.join(","))
  return `${joinUrl(getXrefsApiBase(), "/hits")}?${q.toString()}`
}

export function CopyApi({ text, disabled, hint }: { text: () => string; disabled?: boolean; hint?: string }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-8 gap-1.5 px-2"
      disabled={disabled}
      title={hint}
      onClick={() => void copyText(text(), "API request")}
    >
      <Copy className="h-3.5 w-3.5" /> Copy API request
    </Button>
  )
}

export async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.message(`${what} copied`)
  } catch {
    toast.error("Could not copy to the clipboard")
  }
}

/** Sequence type, flank and exon coordinates: the options every FASTA item shares. */
export function SequenceOptions({
  value,
  onChange,
  idPrefix,
}: {
  value: SequencesDownloadParams
  onChange: (next: SequencesDownloadParams) => void
  idPrefix: string
}) {
  const [bufferDraft, setBufferDraft] = useState(String(value.bufferBp ?? 0))
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <GenesSegmentedControl
          label="Sequence type"
          value={value.action}
          onChange={(action) => onChange({ ...value, action })}
          stretch
          size="sm"
          options={SEQUENCE_OPTIONS}
        />
        <p className="text-xs leading-snug text-muted-foreground">{SEQUENCE_HELP[value.action]}</p>
      </div>
      {value.action === "transcript" ? (
        <div className="flex items-center gap-2">
          <Label htmlFor={`${idPrefix}-buffer`} className="shrink-0 text-xs">
            Flank (bp)
          </Label>
          <Input
            id={`${idPrefix}-buffer`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={bufferDraft}
            onChange={(e) => setBufferDraft(e.target.value.replace(/\D/g, ""))}
            onBlur={() => {
              const v = clampBufferBp(bufferDraft)
              setBufferDraft(String(v))
              onChange({ ...value, bufferBp: v })
            }}
            className="h-8 w-24"
            aria-describedby={`${idPrefix}-buffer-hint`}
          />
          <span id={`${idPrefix}-buffer-hint`} className="text-xs text-muted-foreground">
            0–{MAX_SEQUENCES_BUFFER_BP.toLocaleString()} each side
          </span>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${idPrefix}-exons`}
          checked={Boolean(value.includeExonCoords)}
          onCheckedChange={(v) => onChange({ ...value, includeExonCoords: v === true })}
        />
        <Label htmlFor={`${idPrefix}-exons`} className="cursor-pointer text-xs font-normal">
          Include exon coordinates in the headers
        </Label>
      </div>
    </div>
  )
}

/** A running, finished or failed FASTA job: what the server says, and what to do. */
export function JobPanel({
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

/** The FASTA job panel, wired to the shared download job. */
export function FastaJobPanel() {
  const job = useDownloadJob((s) => s.job)
  const cancel = useDownloadJob((s) => s.cancel)
  const dismiss = useDownloadJob((s) => s.dismiss)
  return <JobPanel job={job} onCancel={cancel} onDismiss={dismiss} />
}

/** "2 FASTA downloads left today", only when it is getting low (null otherwise). */
export function useFastaQuotaNote(open: boolean): string | null {
  const phase = useDownloadJob((s) => s.job.phase)
  const quota = useQuery({
    queryKey: ["genes-download-quota", phase],
    enabled: open,
    staleTime: 30 * 1000,
    retry: false,
    queryFn: ({ signal }) => getDownloadQuota({ signal }),
  })
  const left = quota.data?.remaining
  if (left == null || left > 2) return null
  return left === 0 ? "No FASTA downloads left today from this address." : `${left} FASTA download${left === 1 ? "" : "s"} left today.`
}
