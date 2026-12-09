"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Check, ChevronDown, Download, Info, KeyRound, Loader2 } from "lucide-react"

import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getDownloadQuota } from "@/lib/api/xrefs"
import type { SequenceAction } from "@/lib/api/xrefs-types"
import { describeJob, useDownloadJob, type DownloadJob, type JobRecord } from "@/lib/genes/download-job"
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
  cds: "Spliced coding sequence.",
  transcript: "Spliced transcript, optional flank.",
  protein: "Translated from the CDS.",
  genomic: "Whole span, introns included, optional flank.",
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
 * The user's own NCBI API key (optional), folded away: most people never need it. With one, a
 * download waits in its own queue and does not count toward the daily limit. The folded heading
 * says when a key is in use. On a server that takes no keys the field is there but switched off,
 * and says so.
 */
export function NcbiKeyField({ idPrefix }: { idPrefix: string }) {
  const key = useActiveNcbiKey()
  const use = useNcbiKey((s) => s.use)
  const forget = useNcbiKey((s) => s.forget)
  const quota = useQuota(true)
  const [draft, setDraft] = useState("")
  const [open, setOpen] = useState(false)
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
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border border-border" aria-label="Your NCBI API key">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <KeyRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="font-medium">NCBI API key</span>
        {key ? (
          <span className="text-primary">
            in use · ending <span className="font-mono">{key.slice(-4)}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">optional</span>
        )}
        <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 border-t border-border/60 px-3 py-3">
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
            <Label htmlFor={id} className="sr-only">
              NCBI API key
            </Label>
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
            Skips the daily limit and has its own queue{own ? ` (up to ${own.max_active})` : ""}.{" "}
            <a href={NCBI_SETTINGS_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
              Get a key from NCBI
            </a>
            .
          </p>
          <p>
            <span className="font-medium text-foreground">We never store it.</span> The server holds it in memory only while
            your download waits and runs; this tab keeps it until you close it.
          </p>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Where the sequences come from: shown by every Get sequences drawer, folded behind an info line. */
export function SequenceSources() {
  return (
    <Collapsible aria-label="Where the sequences come from">
      <CollapsibleTrigger className="group inline-flex items-center gap-1.5 rounded-sm text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Where the sequences come from
        <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-2 space-y-1 border-l border-border/60 pl-3 text-xs leading-snug text-muted-foreground">
          <li>
            <span className="font-medium text-foreground">Gene models</span> are read from each annotation&apos;s GFF file.
          </li>
          <li>
            <span className="font-medium text-foreground">Genome sequence</span> comes from NCBI (E-utilities), which limits
            requests per second: large downloads take minutes.
          </li>
          <li>
            <span className="font-medium text-foreground">gffread</span> cuts the CDS, transcript or protein out.
          </li>
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

/**
 * The footer when the options are a download already in the list: that download's state in place
 * of Start, so the same request is never offered twice. A running one can be shown in the list; a
 * finished one is downloaded again from the same file (no new row, no quota).
 */
export function ExistingJobNotice({ record, onShow }: { record: JobRecord; onShow: () => void }) {
  const rerun = useDownloadJob((s) => s.rerun)
  const { job } = record
  const view = describeJob(job)
  if (job.phase === "active") {
    return (
      <div role="status" className="space-y-2 rounded-md border border-border bg-background p-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
          Already running · {view.label}
        </p>
        <p className="text-xs leading-snug text-muted-foreground">You asked for exactly this. It keeps running if you leave the page.</p>
        <Button type="button" variant="outline" className="h-9 w-full" onClick={onShow}>
          Show it in Your downloads
        </Button>
      </div>
    )
  }
  if (job.phase !== "done") return null
  const ready = Boolean(job.fileUrl)
  return (
    <div role="status" className="space-y-2 rounded-md border border-border bg-background p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Check className="h-4 w-4 text-emerald-600" aria-hidden />
        {ready ? "Already prepared" : "Already downloaded"}
      </p>
      <p className="text-xs leading-snug text-muted-foreground">{view.detail}</p>
      {ready ? (
        <Button asChild className="h-9 w-full gap-1.5">
          <a href={job.fileUrl ?? undefined} download={job.filename}>
            <Download className="h-4 w-4" aria-hidden />
            Download again
          </a>
        </Button>
      ) : (
        <Button type="button" className="h-9 w-full gap-1.5" onClick={() => rerun(record.key)}>
          <Download className="h-4 w-4" aria-hidden />
          Download again
        </Button>
      )}
    </div>
  )
}
