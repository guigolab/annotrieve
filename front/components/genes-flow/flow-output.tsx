"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Copy, Download, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { SIZE_LEVEL } from "@/components/genes-flow/flow-summary"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import {
  downloadLoci,
  estimateDownload,
  getDownloadQuota,
  requestDownload,
} from "@/lib/api/xrefs"
import type {
  DownloadBody,
  DownloadEstimate,
  DownloadQuota,
  DownloadStatus,
  TranscriptPreset,
} from "@/lib/api/xrefs-types"
import { getXrefsApiBase } from "@/lib/config/env"
import { formatDuration, plural, type SizeLevel } from "@/lib/genes/flow/clades"
import {
  downloadErrorMessage,
  downloadPercent,
  downloadProgressText,
  triggerBlobDownload,
} from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

type Output = "tsv" | "cds" | "protein" | "transcript"

/** The API takes at most this many annotation ids in one request. */
const MAX_ANNOTATION_IDS = 5000

const OUTPUTS: {
  id: Output
  label: string
  hint: string
  button: string
}[] = [
  {
    id: "protein",
    label: "Protein FASTA",
    hint: "Translated CDS, one per gene.",
    button: "Download protein FASTA",
  },
  {
    id: "cds",
    label: "CDS FASTA",
    hint: "Coding sequence only.",
    button: "Download CDS FASTA",
  },
  {
    id: "transcript",
    label: "Transcript FASTA",
    hint: "Spliced transcript.",
    button: "Download transcript FASTA",
  },
  {
    id: "tsv",
    label: "Coordinates (TSV)",
    hint: "One row per gene with its GFF location. Instant.",
    button: "Download coordinates",
  },
]

interface FlowOutputProps {
  names: string[]
  includeTaxids: number[]
  excludeTaxids: number[]
  annotationIds: string[]
  rule: TranscriptPreset
  onRuleChange: (rule: TranscriptPreset) => void
  sequences: number
  seconds: number
  level: SizeLevel
  className?: string
}

interface Finished {
  filename: string
  sequenceCount: number
  skippedCount: number
  reportUrl: string | null
}

/** Choose what to get, see how big it is, and download it. */
export function FlowOutput({
  names,
  includeTaxids,
  excludeTaxids,
  annotationIds,
  rule,
  onRuleChange,
  sequences,
  seconds,
  level,
  className,
}: FlowOutputProps) {
  const [output, setOutput] = useState<Output>("protein")
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState<DownloadStatus | null>(null)
  const [finished, setFinished] = useState<Finished | null>(null)
  const [estimate, setEstimate] = useState<DownloadEstimate | null>(null)
  const [quota, setQuota] = useState<DownloadQuota | null>(null)
  const [estimateError, setEstimateError] = useState<string | null>(null)
  const [estimateTry, setEstimateTry] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  // Leaving the step cancels a download or job that is still being waited for.
  useEffect(() => () => abortRef.current?.abort(), [])

  const query = useMemo(
    () => ({
      names,
      annotation_ids: annotationIds,
      include_taxids: includeTaxids.length ? includeTaxids : undefined,
      exclude_taxids: excludeTaxids.length ? excludeTaxids : undefined,
    }),
    [names, annotationIds, includeTaxids, excludeTaxids],
  )

  const body = useMemo(
    (): DownloadBody | null =>
      output === "tsv"
        ? null
        : {
            action: output,
            query,
            transcript: rule,
            on_error: "skip",
          },
    [output, query, rule],
  )

  useEffect(() => {
    setFinished(null)
    setJob(null)
  }, [output, query, rule])

  // The server's own size check, once the choice settles.
  useEffect(() => {
    setEstimate(null)
    setEstimateError(null)
    if (!body || !annotationIds.length) return
    if (annotationIds.length > MAX_ANNOTATION_IDS) return
    const ctrl = new AbortController()
    const t = window.setTimeout(() => {
      estimateDownload(body, { signal: ctrl.signal })
        .then(setEstimate)
        .catch((err) => {
          if ((err as { name?: string }).name === "AbortError") return
          setEstimateError(downloadErrorMessage(err))
        })
    }, 400)
    return () => {
      window.clearTimeout(t)
      ctrl.abort()
    }
    // `body` already carries every id, so the length alone is not the trigger.
  }, [body, annotationIds.length, estimateTry])

  const refreshQuota = () => {
    getDownloadQuota().then(setQuota).catch(() => setQuota(null))
  }
  useEffect(refreshQuota, [])

  const run = async () => {
    setBusy(true)
    setFinished(null)
    try {
      if (output === "tsv") {
        const { blob, filename } = await downloadLoci(
          {
            names,
            include_taxids: includeTaxids,
            exclude_taxids: excludeTaxids,
            annotation_ids: annotationIds,
          },
          "tsv",
        )
        triggerBlobDownload(blob, filename)
        setFinished({ filename, sequenceCount: 0, skippedCount: 0, reportUrl: null })
        return
      }
      if (!body) return
      abortRef.current = new AbortController()
      const out = await requestDownload(body, {
        signal: abortRef.current.signal,
        onProgress: setJob,
      })
      triggerBlobDownload(out.blob, out.filename)
      setFinished({
        filename: out.filename,
        sequenceCount: out.sequenceCount,
        skippedCount: out.skippedCount,
        reportUrl: out.reportUrl,
      })
    } catch (err) {
      if ((err as { name?: string }).name === "AbortError") return
      toast.error(downloadErrorMessage(err))
    } finally {
      setBusy(false)
      setJob(null)
      refreshQuota()
    }
  }

  const copyRequest = async () => {
    if (!body) return
    const curl = `curl -X POST '${getXrefsApiBase()}/downloads' \\\n  -H 'Content-Type: application/json' \\\n  -d '${JSON.stringify(body)}'\n# then poll GET ${getXrefsApiBase()}/downloads/<id> and fetch /downloads/<id>/fasta (gzip)`
    try {
      await navigator.clipboard.writeText(curl)
      toast.success("API request copied")
    } catch {
      toast.error("Could not copy")
    }
  }

  const pct = downloadPercent(job)
  const tooManyIds = annotationIds.length > MAX_ANNOTATION_IDS
  const overLimit = output !== "tsv" && Boolean(estimate?.over_limit)
  const noQuota = output !== "tsv" && !estimate?.cached && quota?.remaining === 0
  const blocked = tooManyIds || overLimit || noQuota
  const chosen = OUTPUTS.find((o) => o.id === output)!
  const size = SIZE_LEVEL[level]
  const count = estimate?.n_genes ?? estimate?.n_genes_at_least ?? sequences

  return (
    <section
      aria-label="Output"
      className={cn(
        "space-y-5 rounded-lg border border-border bg-card p-4",
        className,
      )}
    >
      <div
        role="radiogroup"
        aria-label="Output"
        className="space-y-1.5"
      >
        {OUTPUTS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={output === o.id}
            onClick={() => setOutput(o.id)}
            className={cn(
              "flex w-full items-start gap-3 rounded-md border px-3 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              output === o.id
                ? "border-primary bg-primary/5"
                : "border-transparent hover:bg-muted/40",
            )}
          >
            <span
              className={cn(
                "mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                output === o.id
                  ? "border-primary bg-primary"
                  : "border-muted-foreground/50",
              )}
              aria-hidden
            >
              {output === o.id ? (
                <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />
              ) : null}
            </span>
            <span>
              <span className="block text-sm font-medium">{o.label}</span>
              <span className="block text-xs text-muted-foreground">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>

      {output !== "tsv" ? (
        <div className="space-y-1.5">
          <p className="text-sm">Transcript per gene</p>
          <GenesSegmentedControl
            label="Transcript per gene"
            value={rule}
            size="sm"
            stretch
            onChange={onRuleChange}
            options={[
              { id: "longest", label: "Longest" },
              { id: "longest_cds", label: "Longest CDS" },
              { id: "all", label: "All" },
            ]}
          />
          <p className="text-xs text-muted-foreground">
            {rule === "all"
              ? "Every transcript, so about 1.2 per gene."
              : "One sequence per gene."}
          </p>
        </div>
      ) : null}

      <div className="space-y-1 border-t border-border/60 pt-4" aria-live="polite">
        {output === "tsv" ? (
          <p className="text-sm tabular-nums">
            {plural(annotationIds.length, "annotation")}
          </p>
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-x-2 text-sm tabular-nums">
              <span className="font-medium">
                ~{plural(count, "sequence")}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <i className={cn("h-2 w-2 rounded-full", size.dot)} aria-hidden />
                {size.label}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {estimateError ? (
                <>
                  {estimateError}{" "}
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={() => setEstimateTry((n) => n + 1)}
                  >
                    Check again
                  </button>
                </>
              ) : estimate ? (
                estimate.cached ? (
                  "Already prepared, comes back straight away."
                ) : (
                  `Prepared on the server, about ${formatDuration(seconds)}. Downloads run one at a time.`
                )
              ) : tooManyIds ? (
                ""
              ) : (
                "Checking the size…"
              )}
            </p>
          </>
        )}

        {busy && output !== "tsv" ? (
          <div className="pt-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full bg-primary",
                  pct == null && "w-1/3 animate-pulse",
                )}
                style={pct != null ? { width: `${pct}%` } : undefined}
              />
            </div>
            <p className="pt-1 text-xs text-muted-foreground">
              {job
                ? `${downloadProgressText(job)}${pct != null ? ` · ${pct}%` : ""}`
                : "Starting…"}
            </p>
          </div>
        ) : null}
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            className="h-9 flex-1 gap-1.5"
            disabled={busy || !annotationIds.length || blocked}
            onClick={run}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {busy ? "Working" : chosen.button}
          </Button>
          {busy && output !== "tsv" ? (
            <Button
              type="button"
              variant="ghost"
              className="h-9"
              onClick={() => abortRef.current?.abort()}
            >
              Cancel
            </Button>
          ) : null}
        </div>
        {tooManyIds ? (
          <p className="text-xs text-muted-foreground" role="status">
            {annotationIds.length.toLocaleString()} annotations is more than the
            API takes in one request ({MAX_ANNOTATION_IDS.toLocaleString()}).
            Pick fewer clades, raise the coverage in Refine, or thin by
            taxonomy.
          </p>
        ) : overLimit ? (
          <p className="text-xs text-muted-foreground" role="status">
            This matches at least {(estimate?.n_genes_at_least ?? 0).toLocaleString()}{" "}
            genes; the API returns up to {(estimate?.max_genes ?? 0).toLocaleString()} per
            request. Pick fewer clades, raise the coverage in Refine, or thin by
            taxonomy.
          </p>
        ) : noQuota ? (
          <p className="text-xs text-muted-foreground" role="status">
            You have used your {quota?.limit} downloads for today
            {quota?.resets_at
              ? `; the next one is free at ${new Date(quota.resets_at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
              : ""}
            . Coordinates (TSV) are not limited.
          </p>
        ) : null}
        {output !== "tsv" && quota?.remaining != null && !noQuota ? (
          <p className="text-xs text-muted-foreground">
            {quota.remaining} of {quota.limit} downloads left today. The same
            request again is free.
          </p>
        ) : null}
        {body ? (
          <Button
            type="button"
            variant="outline"
            className="h-9 w-full gap-1.5"
            onClick={copyRequest}
          >
            <Copy className="h-4 w-4" />
            Copy API request
          </Button>
        ) : null}

        {finished ? (
          <p className="pt-1 text-sm" role="status">
            Saved {finished.filename}.
            {finished.sequenceCount
              ? ` ${plural(finished.sequenceCount, "sequence")}`
              : ""}
            {finished.skippedCount
              ? `, ${finished.skippedCount.toLocaleString()} skipped`
              : ""}
            {finished.reportUrl ? (
              <>
                {" "}
                <a
                  className="underline underline-offset-2"
                  href={finished.reportUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  See what was skipped (report)
                </a>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
    </section>
  )
}
