"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getDownloadQuota } from "@/lib/api/xrefs"
import type { SequenceAction } from "@/lib/api/xrefs-types"
import { describeJob, useDownloadJob, type DownloadJob } from "@/lib/genes/download-job"
import { looksLikeNcbiKey, NCBI_SETTINGS_URL, useNcbiKey } from "@/lib/genes/ncbi-key"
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

function useQuota(open: boolean) {
  const phase = useDownloadJob((s) => s.job.phase)
  return useQuery({
    queryKey: ["genes-download-quota", phase],
    enabled: open,
    staleTime: 30 * 1000,
    retry: false,
    queryFn: ({ signal }) => getDownloadQuota({ signal }),
  })
}

/** The key downloads will use: the tab's own, when the server takes keys. */
function useActiveNcbiKey(): string | null {
  const key = useNcbiKey((s) => s.key)
  const restore = useNcbiKey((s) => s.restore)
  useEffect(() => {
    restore()
  }, [restore])
  return key
}

/**
 * "2 FASTA downloads left today", only when it is getting low (null otherwise). A download of at
 * most `free_max_genes` sequences does not use the daily quota, so pass its `size` (sequences, or
 * null when unknown) to leave the note out for it; one on the user's own NCBI key uses none.
 */
export function useFastaQuotaNote(open: boolean, size: number | null = null): string | null {
  const key = useActiveNcbiKey()
  const quota = useQuota(open)
  if (key && quota.data?.own_key) return null
  const left = quota.data?.remaining
  const free = quota.data?.free_max_genes ?? 0
  if (size != null && free > 0 && size <= free) return null
  if (left == null || left > 2) return null
  return left === 0 ? "No FASTA downloads left today from this address." : `${left} FASTA download${left === 1 ? "" : "s"} left today.`
}

/** A rough wait for `sequences`, from the requests per second the download can count on. */
export function useDurationNote(open: boolean, sequences: number): string {
  const key = useActiveNcbiKey()
  const quota = useQuota(open).data
  const own = key && quota?.own_key ? quota.own_key.requests_per_s : null
  return durationNote(sequences, own ?? quota?.requests_per_s ?? null, own != null)
}

/** One download does not go faster than this, whatever the server's key allows. */
const ONE_DOWNLOAD_PER_S = 20

export function durationNote(sequences: number, requestsPerSecond: number | null = null, ownKey = false): string {
  // Without a rate (older servers) the pace measured before: about 0.2 s per sequence.
  const each = requestsPerSecond ? 1 / (0.85 * Math.min(requestsPerSecond, ONE_DOWNLOAD_PER_S)) : 0.22
  const seconds = sequences * each + 5
  const shared = ownKey ? "" : ", longer while others are downloading"
  if (seconds < 60) return `Takes under a minute${shared}.`
  const minutes = Math.round(seconds / 60)
  return `Takes about ${minutes} minute${minutes === 1 ? "" : "s"}${ownKey ? " on your NCBI key" : shared}.`
}

/**
 * The user's own NCBI API key (optional). With one, a download waits in its own queue and does not
 * count toward the daily limit. On a server that takes no keys the field is there but switched off,
 * and says so.
 */
export function NcbiKeyField({ idPrefix }: { idPrefix: string }) {
  const key = useActiveNcbiKey()
  const use = useNcbiKey((s) => s.use)
  const forget = useNcbiKey((s) => s.forget)
  const quota = useQuota(true)
  const [draft, setDraft] = useState("")
  const own = quota.data?.own_key
  const unavailable = own
    ? null
    : quota.isPending
      ? "Checking whether the server takes keys…"
      : quota.isError
        ? "Could not check whether the server takes keys."
        : "This server does not take NCBI keys yet."
  const id = `${idPrefix}-ncbi-key`
  const wrong = draft.trim().length > 0 && !looksLikeNcbiKey(draft)
  return (
    <section aria-label="Your NCBI API key" className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-medium">
        NCBI API key <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      {key ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/5 px-3 py-1.5">
          <span id={id} className="text-xs">
            Using your key ending in <span className="font-mono">{key.slice(-4)}</span>
          </span>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={forget}>
            Remove
          </Button>
        </div>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (own && use(draft)) setDraft("")
          }}
        >
          <Input
            id={id}
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Paste your key"
            className="h-8 min-w-0 flex-1 font-mono text-xs"
            disabled={!own}
            aria-invalid={wrong}
            aria-describedby={`${id}-help`}
          />
          <Button type="submit" variant="outline" size="sm" className="h-8" disabled={!own || !looksLikeNcbiKey(draft)}>
            Use key
          </Button>
        </form>
      )}
      {unavailable ? (
        <p className="text-xs leading-snug text-amber-600 dark:text-amber-400" role="status">
          {unavailable}
          {key ? " Remove your key to download." : ""}
        </p>
      ) : null}
      {wrong ? <p className="text-xs text-destructive">That does not look like an NCBI API key.</p> : null}
      <div id={`${id}-help`} className="space-y-1 text-xs leading-snug text-muted-foreground">
        <p>
          With your own key a download does not count toward the daily limit and has its own queue
          {own ? ` (up to ${own.max_active} waiting or running)` : ""}.{" "}
          <a href={NCBI_SETTINGS_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
            Get a key in your NCBI account settings
          </a>
          .
        </p>
        <p>
          <span className="font-medium text-foreground">We do not store your key.</span> It is used only to run your
          download: the server keeps it in memory while the job waits and runs, then deletes it, and never saves it to disk
          or logs. This tab remembers it until you close it.
        </p>
      </div>
    </section>
  )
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
          limits requests per second, so large downloads take minutes.
        </li>
        <li>
          <span className="font-medium text-foreground">gffread</span> cuts the CDS, transcript or protein out of them.
        </li>
      </ul>
    </section>
  )
}
