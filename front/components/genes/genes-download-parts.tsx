"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getDownloadQuota } from "@/lib/api/xrefs"
import type { SequenceAction } from "@/lib/api/xrefs-types"
import { describeJob, useDownloadJob, type DownloadJob } from "@/lib/genes/download-job"
import {
  clampBufferBp,
  FASTA_TRANSCRIPT_CHOICES,
  MAX_SEQUENCES_BUFFER_BP,
  type SequencesDownloadParams,
  usesFlank,
} from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

const SEQUENCE_OPTIONS: { id: SequenceAction; label: string }[] = [
  { id: "cds", label: "CDS" },
  { id: "transcript", label: "Transcript" },
  { id: "protein", label: "Protein" },
  { id: "genomic", label: "Genomic" },
]

const SEQUENCE_HELP: Record<SequenceAction, string> = {
  cds: "Coding sequence only (spliced CDS).",
  transcript: "Full transcript sequence, with optional flank.",
  protein: "Translated protein sequence from the CDS.",
  genomic: "The whole transcript span on the genome, introns included, with optional flank.",
}

/** Sequence type, flank and exon coordinates: the options every FASTA item shares. */
export function SequenceOptions({
  value,
  onChange,
  idPrefix,
  withTranscript = false,
}: {
  value: SequencesDownloadParams
  onChange: (next: SequencesDownloadParams) => void
  idPrefix: string
  /** Offer the choice of transcript per gene (gene-level downloads, not pinned models). */
  withTranscript?: boolean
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
      {withTranscript ? (
        <div className="space-y-1.5">
          <GenesSegmentedControl
            label="Transcript per gene"
            value={value.transcript ?? "longest"}
            onChange={(transcript) => onChange({ ...value, transcript })}
            stretch
            size="sm"
            options={FASTA_TRANSCRIPT_CHOICES.map((c) => ({ id: c.id, label: c.label }))}
          />
          <p className="text-xs leading-snug text-muted-foreground">
            {FASTA_TRANSCRIPT_CHOICES.find((c) => c.id === (value.transcript ?? "longest"))?.help}
          </p>
        </div>
      ) : null}
      {usesFlank(value.action) ? (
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
      {value.action === "genomic" ? null : (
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
      )}
    </div>
  )
}

/** A running, finished or failed FASTA job: what the server says, and what to do. */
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

/** The FASTA job panel, wired to the shared download job. */
export function FastaJobPanel() {
  const job = useDownloadJob((s) => s.job)
  const cancel = useDownloadJob((s) => s.cancel)
  const dismiss = useDownloadJob((s) => s.dismiss)
  return <JobPanel job={job} onCancel={() => cancel()} onDismiss={() => dismiss()} />
}

/**
 * "2 FASTA downloads left today", only when it is getting low (null otherwise). A download of at
 * most `free_max_genes` sequences does not use the daily quota, so pass its `size` (sequences, or
 * null when unknown) to leave the note out for it.
 */
export function useFastaQuotaNote(open: boolean, size: number | null = null): string | null {
  const phase = useDownloadJob((s) => s.job.phase)
  const quota = useQuery({
    queryKey: ["genes-download-quota", phase],
    enabled: open,
    staleTime: 30 * 1000,
    retry: false,
    queryFn: ({ signal }) => getDownloadQuota({ signal }),
  })
  const left = quota.data?.remaining
  const free = quota.data?.free_max_genes ?? 0
  if (size != null && free > 0 && size <= free) return null
  if (left == null || left > 2) return null
  return left === 0 ? "No FASTA downloads left today from this address." : `${left} FASTA download${left === 1 ? "" : "s"} left today.`
}

/** A rough wait, from the pace we measured: about 0.2 s per sequence at NCBI's 10 requests per second. */
export function durationNote(sequences: number): string {
  const seconds = sequences * 0.22 + 5
  if (seconds < 60) return "Takes under a minute."
  const minutes = Math.round(seconds / 60)
  return `Takes about ${minutes} minute${minutes === 1 ? "" : "s"}, paced by NCBI's 10 requests per second.`
}

/** Where the sequences come from: shown by every Get sequences drawer. */
export function SequenceSources() {
  return (
    <section aria-label="Where the sequences come from" className="space-y-1.5 border-t border-border/60 pt-4">
      <p className="text-xs font-medium">Where the sequences come from</p>
      <ul className="space-y-1 text-xs leading-snug text-muted-foreground">
        <li>
          <span className="font-medium text-foreground">Gene models</span> are read from each annotation&apos;s GFF file.
        </li>
        <li>
          <span className="font-medium text-foreground">Genome sequence</span> comes from the NCBI API (E-utilities). NCBI
          allows 10 requests per second, so large downloads take minutes.
        </li>
        <li>
          <span className="font-medium text-foreground">gffread</span> cuts the CDS, transcript or protein out of them.
        </li>
      </ul>
    </section>
  )
}
