"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Download } from "lucide-react"

import { FastaJobPanel, SequenceOptions, useFastaQuotaNote } from "@/components/genes/genes-download-parts"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { estimateDownload, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { DownloadBody } from "@/lib/api/xrefs-types"
import { useDownloadJob } from "@/lib/genes/download-job"
import { MAX_FASTA_SEQUENCES, type SequencesDownloadParams } from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

/** A short stable key for a request body (a list of 1,600 annotation ids is not a good query key). */
export function bodyKey(body: DownloadBody | null): string {
  if (!body) return ""
  const text = JSON.stringify(body)
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return `${text.length}:${h}`
}

interface GenesFastaFormProps {
  /** Builds the request for the chosen options; null when there is nothing to download. */
  buildBody: (seq: SequencesDownloadParams) => DownloadBody | null
  idPrefix: string
  /** Only fetch the count while the form is on screen. */
  active: boolean
  /** Extra line under the count (for example "only the listed genes"). */
  note?: string
  /** Offer the choice of transcript per gene. */
  withTranscript?: boolean
  onStarted?: () => void
}

/**
 * Sequence options, the count (a dry run: nothing is queued and no quota is used), the quota
 * note and the Download button. Over the server's 5,000-sequence limit it says so and does not
 * offer the download.
 */
export function GenesFastaForm({ buildBody, idPrefix, active, note, withTranscript = true, onStarted }: GenesFastaFormProps) {
  const [seq, setSeq] = useState<SequencesDownloadParams>({ action: "cds", transcript: "longest" })
  const busy = useDownloadJob((s) => s.job.phase === "active")
  const start = useDownloadJob((s) => s.start)
  const body = useMemo(() => buildBody(seq), [buildBody, seq])
  const estimate = useQuery({
    queryKey: ["genes-fasta-size", bodyKey(body && { ...body, action: "cds", buffer_bp: 0, include_exon_coords: false })],
    enabled: active && body != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload({ ...body!, action: "cds", buffer_bp: 0, include_exon_coords: false }, { signal }),
  })
  const over = estimate.data != null && (estimate.data.over_limit || !estimate.data.complete)
  const n = estimate.data?.n_genes ?? estimate.data?.n_genes_at_least
  // "All transcripts" can give several sequences per gene, so only the other presets are known to be small.
  const quotaNote = useFastaQuotaNote(active, seq.transcript === "all" ? null : (n ?? null))
  const sequences = n != null && seq.transcript === "all" ? `at least ${n.toLocaleString()}` : n?.toLocaleString()

  return (
    <div className="space-y-3">
      <SequenceOptions value={seq} onChange={setSeq} idPrefix={idPrefix} withTranscript={withTranscript} />
      <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
        {estimate.isFetching
          ? "Counting sequences…"
          : estimate.error
            ? xrefsErrorMessage(estimate.error)
            : over
              ? `More than ${MAX_FASTA_SEQUENCES.toLocaleString()} sequences, the limit for one download. Narrow the list with a clade, the filters or fewer genes.`
              : n != null
                ? `${sequences} sequence${n === 1 && seq.transcript !== "all" ? "" : "s"}${estimate.data?.cached ? " · already prepared" : ""}`
                : null}
      </p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      {quotaNote ? <p className="text-xs text-amber-600 dark:text-amber-400">{quotaNote}</p> : null}
      <Button
        type="button"
        size="sm"
        className="h-8 gap-1.5"
        disabled={!body || busy || over || estimate.isFetching}
        onClick={() => {
          if (!body) return
          void start(body)
          onStarted?.()
        }}
      >
        <Download className="h-3.5 w-3.5" /> Download FASTA
      </Button>
    </div>
  )
}

interface GenesFastaPopoverProps extends Omit<GenesFastaFormProps, "active" | "onStarted"> {
  label: string
  /** Icon-only trigger (the table rows) or a text button. */
  compact?: boolean
  /** With `compact`: text beside the icon (the icon alone when omitted). */
  buttonText?: string
  disabled?: boolean
  className?: string
}

/** A FASTA button that opens the form, and shows the download's progress while it runs. */
export function GenesFastaPopover({ label, compact = false, buttonText, disabled, className, ...form }: GenesFastaPopoverProps) {
  const [open, setOpen] = useState(false)
  const idle = useDownloadJob((s) => s.job.phase === "idle")
  // The popover can sit inside a clickable row: nothing inside it may reach the row.
  const stop = { onClick: (e: React.MouseEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("shrink-0 gap-1.5", compact ? (buttonText ? "h-7 px-2 text-xs" : "h-7 w-7 px-0") : "h-8", className)}
          disabled={disabled}
          title={label}
          aria-label={label}
          {...stop}
        >
          <Download className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden />
          {compact ? buttonText : label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="z-[100] w-80 space-y-3" {...stop}>
        {idle ? (
          <>
            <p className="text-sm font-medium">{label}</p>
            <GenesFastaForm {...form} active={open} onStarted={undefined} />
          </>
        ) : (
          <FastaJobPanel />
        )}
      </PopoverContent>
    </Popover>
  )
}
