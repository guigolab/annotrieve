"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Copy, Download, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { GenesLociExport } from "@/components/genes/genes-loci-export"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  estimateSequences,
  postSequences,
  XrefsApiError,
} from "@/lib/api/xrefs"
import type { SequenceAction, SequenceJob } from "@/lib/api/xrefs-types"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import {
  annotationsTsv,
  downloadAnnotationsTsv,
} from "@/lib/genes/annotations-export"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { useExportRegistry } from "@/lib/genes/export-registry"
import { planLociExport } from "@/lib/genes/loci-export"
import { triggerBlobDownload } from "@/lib/genes/sequences-download"
import {
  exportSeconds,
  formatDuration,
  NCBI_REQUESTS_PER_SECOND,
  sequencesQueryBody,
} from "@/lib/genes/v2/layout"
import { cn } from "@/lib/utils"

const ACTIONS: { id: SequenceAction; label: string; hint: string }[] = [
  { id: "protein", label: "Protein", hint: "Translated CDS (FASTA)" },
  { id: "cds", label: "CDS", hint: "Coding sequence (FASTA)" },
  { id: "transcript", label: "Transcript", hint: "Spliced mRNA (FASTA)" },
]

interface GenesV2DownloadProps {
  adapter: GenesHitsAdapter | null
  /** The annotations table for the current filters (computed on demand). */
  getPipeline: () => AnnotationsPipelineResult | null
  activeTerms: ResolvedTerm[]
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Annotations matching the active genes in scope, before table filters. */
  scopeTotal: number
  className?: string
}

/**
 * One Download button, always in the header. The sheet names what will be downloaded and how
 * long sequences take, then offers coordinates and tables as secondary items.
 */
export function GenesV2Download({
  adapter,
  getPipeline,
  activeTerms,
  includeTaxids,
  excludeTaxids,
  scopeTotal,
  className,
}: GenesV2DownloadProps) {
  const [open, setOpen] = useState(false)
  const [action, setAction] = useState<SequenceAction>("protein")
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState<SequenceJob | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const heatmap = useExportRegistry((s) => s.exports["heatmap"])

  // Recomputed only while the sheet is open.
  const pipeline = useMemo(
    () => (open ? getPipeline() : null),
    [open, getPipeline],
  )
  const plan = useMemo(
    () =>
      planLociExport({
        names: activeTerms.map((t) => t.id),
        includeTaxids,
        excludeTaxids,
        visibleIds: (pipeline?.annotations ?? []).map(
          (a) => a.row.annotationId,
        ),
        scopeTotal,
      }),
    [activeTerms, includeTaxids, excludeTaxids, pipeline, scopeTotal],
  )
  const body = useMemo(
    () => sequencesQueryBody(plan.params, action),
    [plan.params, action],
  )

  const estimate = useQuery({
    queryKey: ["genes-v2-seq-estimate", body],
    enabled: open && body.query.names.length > 0,
    staleTime: 60_000,
    retry: false,
    queryFn: ({ signal }) => estimateSequences(body, { signal }),
  })
  const est = estimate.data

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort()
      setBusy(false)
      setJob(null)
    }
  }, [open])

  const nGenes = est?.n_genes ?? est?.n_genes_at_least ?? 0
  const seconds = exportSeconds(nGenes)
  const annotationCount = pipeline?.annotations.length ?? 0
  const tsvInfo = useMemo(
    () => (pipeline && adapter ? annotationsTsv(pipeline, adapter) : null),
    [pipeline, adapter],
  )

  async function onDownloadSequences() {
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setBusy(true)
    setJob(null)
    try {
      const out = await postSequences(body, {
        signal: ctrl.signal,
        onProgress: setJob,
      })
      triggerBlobDownload(out.blob, out.filename)
      toast.success(
        `${out.sequenceCount.toLocaleString()} sequences${
          out.skippedCount
            ? ` · ${out.skippedCount.toLocaleString()} skipped (see manifest)`
            : ""
        }`,
      )
    } catch (err) {
      if (ctrl.signal.aborted) return
      toast.error(
        err instanceof XrefsApiError
          ? (err.detail?.message ?? err.message)
          : "Sequence export failed",
      )
    } finally {
      setBusy(false)
      setJob(null)
    }
  }

  const citation = useMemo(() => {
    const names = activeTerms.map((t) => t.name).join(", ")
    const scope =
      includeTaxids.length || excludeTaxids.length
        ? `; taxa +[${includeTaxids.join(",")}] -[${excludeTaxids.join(",")}]`
        : ""
    return `Annotrieve genes: ${names}${scope}; data_version ${est?.data_version ?? "n/a"}; retrieved ${new Date().toISOString().slice(0, 10)}.`
  }, [activeTerms, includeTaxids, excludeTaxids, est?.data_version])

  const progress =
    job && job.total
      ? Math.min(100, Math.round(((job.done ?? 0) / job.total) * 100))
      : null

  return (
    <>
      <Button
        type="button"
        className={cn("h-9 shrink-0 gap-1.5 rounded-md px-3", className)}
        disabled={!adapter}
        onClick={() => setOpen(true)}
      >
        <Download className="h-3.5 w-3.5" />
        Download
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="overflow-y-auto p-5 sm:max-w-[480px]"
        >
          <SheetHeader>
            <SheetTitle>Download</SheetTitle>
            <SheetDescription>
              {annotationCount
                ? `${annotationCount.toLocaleString()} annotation${annotationCount === 1 ? "" : "s"} with the genes you searched`
                : "The genes you searched"}
              {plan.restrictedToVisible ? " (list filters applied)" : ""}
            </SheetDescription>
          </SheetHeader>

          <section className="mt-5 space-y-3" aria-labelledby="v2-seq">
            <h3 id="v2-seq" className="text-sm font-medium">
              Sequences
            </h3>
            <div
              role="radiogroup"
              aria-label="Sequence type"
              className="grid grid-cols-3 gap-2"
            >
              {ACTIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={action === a.id}
                  onClick={() => setAction(a.id)}
                  className={cn(
                    "rounded-md border px-3 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    action === a.id
                      ? "border-primary bg-primary/10"
                      : "border-border hover:bg-muted/50",
                  )}
                >
                  <span className="block font-medium">{a.label}</span>
                  <span className="block text-[11px] leading-tight text-muted-foreground">
                    {a.hint}
                  </span>
                </button>
              ))}
            </div>

            <div
              className="min-h-[2.5rem] text-xs text-muted-foreground"
              aria-live="polite"
            >
              {estimate.isLoading ? (
                "Estimating…"
              ) : estimate.isError ? (
                "Could not estimate this request."
              ) : est ? (
                est.over_limit ? (
                  <span className="text-destructive">
                    More than {est.max_genes.toLocaleString()} genes. Narrow the
                    genes or the clade first.
                  </span>
                ) : est.n_genes === 0 ? (
                  "No gene to export."
                ) : (
                  <>
                    <span className="font-medium text-foreground">
                      {nGenes.toLocaleString()} gene{nGenes === 1 ? "" : "s"}
                    </span>
                    {" · "}
                    {est.cached
                      ? "ready now (cached)"
                      : est.mode === "sync"
                        ? `ready in ${formatDuration(seconds)}`
                        : `runs as a background job, ${formatDuration(seconds)} at the NCBI limit (${NCBI_REQUESTS_PER_SECOND} requests/s)`}
                  </>
                )
              ) : null}
            </div>

            {busy && progress != null ? (
              <div
                className="h-1.5 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            ) : null}

            <Button
              type="button"
              className="w-full gap-2"
              disabled={busy || !est || est.over_limit || est.n_genes === 0}
              onClick={() => void onDownloadSequences()}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {busy
                ? progress != null
                  ? `Working… ${progress}%`
                  : "Working…"
                : `Download ${ACTIONS.find((a) => a.id === action)!.label.toLowerCase()} FASTA`}
            </Button>
          </section>

          <section
            className="mt-6 space-y-2 border-t pt-4"
            aria-labelledby="v2-tables"
          >
            <h3 id="v2-tables" className="text-sm font-medium">
              Tables
            </h3>
            <GenesLociExport plan={plan} onDone={() => setOpen(false)} />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8"
                disabled={!pipeline || !adapter || !annotationCount}
                onClick={() => {
                  if (pipeline && adapter)
                    downloadAnnotationsTsv(pipeline, adapter)
                }}
              >
                Annotations TSV
              </Button>
              {tsvInfo?.truncated ? (
                <span className="text-[11px] text-muted-foreground">
                  first rows only
                </span>
              ) : null}
              {heatmap
                ? heatmap.formats.map((f) => (
                    <Button
                      key={f}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 uppercase"
                      disabled={heatmap.busy || heatmap.disabled}
                      onClick={() => void heatmap.run(f)}
                    >
                      Heatmap {f}
                    </Button>
                  ))
                : null}
            </div>
          </section>

          <section
            className="mt-6 space-y-2 border-t pt-4"
            aria-labelledby="v2-cite"
          >
            <h3 id="v2-cite" className="text-sm font-medium">
              Cite or reproduce
            </h3>
            <p className="rounded-md bg-muted/50 p-2 text-xs leading-relaxed text-muted-foreground">
              {citation}
            </p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 gap-1.5 px-2 text-xs"
              onClick={() => {
                void navigator.clipboard?.writeText(citation)
                toast.success("Copied")
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy
            </Button>
          </section>
        </SheetContent>
      </Sheet>
    </>
  )
}
