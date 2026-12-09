"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Dna, Download } from "lucide-react"

import {
  NcbiKeyField,
  FastaJobPanel,
  SequenceOptions,
  SequenceSources,
  useDurationNote,
  useFastaQuotaNote,
} from "@/components/genes/genes-download-parts"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { estimateDownload, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { DownloadBody } from "@/lib/api/xrefs-types"
import { useDownloadJob } from "@/lib/genes/download-job"
import {
  formatSequenceCount,
  MAX_FASTA_SEQUENCES,
  sequenceCount,
  skippedNote,
  type SequencesDownloadParams,
} from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

/** A short stable key for a request body (a list of 1,600 annotation ids is not a good query key). */
export function bodyKey(body: DownloadBody | null): string {
  if (!body) return ""
  const text = JSON.stringify(body)
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return `${text.length}:${h}`
}

interface SequencesFormProps {
  /** Builds the request for the chosen options; null when there is nothing to download. */
  buildBody: (seq: SequencesDownloadParams) => DownloadBody | null
  idPrefix: string
  /** Extra line under the count (for example "only the listed genes"). */
  note?: string
  /** Offer the choice of transcript per gene. */
  withTranscript?: boolean
}

/**
 * Sequence options, the count (a dry run: nothing is queued and no quota is used), the quota
 * note and the start button. Over the server's 5,000-sequence limit it says so and does not
 * offer the download. Start waits for a successful count.
 */
function SequencesForm({ buildBody, idPrefix, note, withTranscript = true }: SequencesFormProps) {
  const [seq, setSeq] = useState<SequencesDownloadParams>({ action: "cds", transcript: "longest" })
  const start = useDownloadJob((s) => s.start)
  const body = useMemo(() => buildBody(seq), [buildBody, seq])
  const estimate = useQuery({
    queryKey: ["genes-fasta-size", bodyKey(body)],
    enabled: body != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload(body!, { signal }),
  })
  const over = estimate.data != null && (estimate.data.over_limit || !estimate.data.complete)
  // The server counts the sequences from the GFFs for this sequence type and transcript choice.
  const count = estimate.data ? sequenceCount(estimate.data, seq.transcript) : null
  const n = count?.n
  const skipped = count ? skippedNote(count) : null
  // The quota is charged on the larger of genes and sequences; only an exact count says which.
  const quotaNote = useFastaQuotaNote(true, count?.kind === "exact" ? Math.max(count.n, estimate.data?.n_genes ?? 0) : null)

  const duration = useDurationNote(true, n ?? 0)

  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <section className="space-y-2" aria-label="Sequence">
          <p className="text-xs font-medium">Sequence</p>
          <SequenceOptions value={seq} onChange={setSeq} idPrefix={idPrefix} withTranscript={withTranscript} />
        </section>
        {note ? <p className="text-xs leading-snug text-muted-foreground">{note}</p> : null}
        <NcbiKeyField idPrefix={idPrefix} />
        <SequenceSources />
      </div>
      <div className="space-y-2 border-t border-border bg-muted/30 px-5 py-4">
        <p className="flex items-baseline justify-between gap-3 text-sm" role="status" aria-live="polite">
          <span className="text-muted-foreground">Sequences</span>
          <span className="font-medium tabular-nums">
            {estimate.isFetching
              ? "Counting…"
              : estimate.error
                ? "Count failed"
                : count
                  ? over
                    ? `${count.n.toLocaleString()}+`
                    : formatSequenceCount(count, { noun: false })
                  : "–"}
          </span>
        </p>
        {estimate.error ? <p className="text-xs leading-snug text-destructive">{xrefsErrorMessage(estimate.error)}</p> : null}
        {over ? (
          <p className="text-xs leading-snug text-amber-700 dark:text-amber-400" role="alert">
            More than {MAX_FASTA_SEQUENCES.toLocaleString()} sequences, the limit for one download. Narrow the list with a clade, the
            filters or fewer genes.
          </p>
        ) : estimate.data?.cached ? (
          <p className="text-xs text-muted-foreground">Already prepared: it comes back at once.</p>
        ) : estimate.isSuccess && n ? (
          <p className="text-xs text-muted-foreground">{duration}</p>
        ) : null}
        {skipped && !over ? <p className="text-xs text-muted-foreground">{skipped}.</p> : null}
        {quotaNote ? <p className="text-xs text-amber-600 dark:text-amber-400">{quotaNote}</p> : null}
        <Button
          type="button"
          className="h-9 w-full gap-1.5"
          disabled={!body || !estimate.isSuccess || over}
          onClick={() => {
            if (body) void start(body)
          }}
        >
          <Download className="h-4 w-4" aria-hidden />
          Start download
        </Button>
      </div>
    </>
  )
}

interface GenesSequencesButtonProps extends SequencesFormProps {
  /** What the download is ("Get sequences of 3 genes in Homo sapiens"): the tooltip, aria-label and drawer subtitle. */
  label: string
  /** Icon-only trigger (the table rows) or a text button. */
  compact?: boolean
  /** With `compact`: text beside the icon (the icon alone when omitted). */
  buttonText?: string
  disabled?: boolean
  className?: string
}

/**
 * Get sequences for one annotation, one gene or the genes listed in a sheet: the same drawer look
 * as the page's Get sequences (options, count, sources, job), already scoped to its target.
 */
export function GenesSequencesButton({ label, compact = false, buttonText, disabled, className, ...form }: GenesSequencesButtonProps) {
  const [open, setOpen] = useState(false)
  const idle = useDownloadJob((s) => s.job.phase === "idle")
  // The button can sit inside a clickable row: nothing inside it may reach the row.
  const stop = { onClick: (e: React.MouseEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn("shrink-0 gap-1.5", compact ? (buttonText ? "h-7 px-2 text-xs" : "h-7 w-7 px-0") : "h-8", className)}
        disabled={disabled}
        title={label}
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
        onKeyDown={stop.onKeyDown}
      >
        <Dna className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden />
        {buttonText ?? (compact ? null : label)}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="z-[100] w-full gap-0 p-0 sm:max-w-[480px]" {...stop}>
          <SheetHeader className="space-y-1 border-b border-border px-5 py-4 pr-12">
            <SheetTitle>Get sequences</SheetTitle>
            <SheetDescription className="text-xs">{label}</SheetDescription>
          </SheetHeader>
          {idle ? (
            <SequencesForm {...form} />
          ) : (
            <div className="px-5 py-4">
              <FastaJobPanel />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
