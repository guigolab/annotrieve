"use client"

import { useCallback, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertCircle, Check, Dna, Download, Loader2 } from "lucide-react"

import { bodyKey } from "@/components/genes/genes-fasta-popover"
import { SequenceOptions, useFastaQuotaNote } from "@/components/genes/genes-download-parts"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { estimateDownload, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { DownloadBody } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { useCompareStore } from "@/lib/genes/compare-store"
import {
  bestChangesList,
  countSequences,
  datasetNames,
  poolOf,
  scopeItems,
  type DatasetScope,
} from "@/lib/genes/dataset"
import { useDataset, type DrawerScope } from "@/lib/genes/dataset-store"
import { describeJob, useDownloadJob } from "@/lib/genes/download-job"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import {
  buildQueryBody,
  buildSequencesBody,
  MAX_FASTA_SEQUENCES,
  type SequencesDownloadParams,
} from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

const NO_ITEMS: ScoredAnnotation[] = []
const NO_OTHERS = new Map<number, ScoredAnnotation[]>()
const NO_TERMS: ResolvedTerm[] = []

/** A rough wait, from the pace we measured: about 0.2 s per sequence at NCBI's 10 requests per second. */
function durationNote(sequences: number): string {
  const seconds = sequences * 0.22 + 5
  if (seconds < 60) return "Takes under a minute."
  const minutes = Math.round(seconds / 60)
  return `Takes about ${minutes} minute${minutes === 1 ? "" : "s"}, paced by NCBI's 10 requests per second.`
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`

interface GenesGetSequencesProps {
  /** The genes of the search. */
  terms: ResolvedTerm[]
  /** The annotations list for the current query and filters. */
  pipeline: AnnotationsPipelineResult | null
}

/**
 * "Get sequences": the page's one primary action, and the drawer behind it. A download is genes
 * (the search) × annotations (the list, the ticked rows, or the best of each species). The drawer
 * says what that comes to, lets the user change it, and then runs the job in the same place.
 */
export function GenesGetSequences({ terms, pipeline }: GenesGetSequencesProps) {
  const open = useDataset((s) => s.drawerOpen)
  const scope = useDataset((s) => s.scope)
  const selected = useDataset((s) => s.selected)
  const openDrawer = useDataset((s) => s.openDrawer)
  const closeDrawer = useDataset((s) => s.closeDrawer)
  const setScope = useDataset((s) => s.setScope)
  const setLastBody = useDataset((s) => s.setLastBody)
  const pins = useCompareStore((s) => s.pins)
  const resolved = useCompareStore((s) => s.resolved)
  const job = useDownloadJob((s) => s.job)
  const startDownload = useDownloadJob((s) => s.start)
  const cancelDownload = useDownloadJob((s) => s.cancel)
  const dismissJob = useDownloadJob((s) => s.dismiss)

  const [seq, setSeq] = useState<SequencesDownloadParams>({ action: "cds", transcript: "longest" })
  const [excluded, setExcluded] = useState<Set<number>>(() => new Set())

  const listed = pipeline?.annotations ?? NO_ITEMS
  const pool = useMemo(() => poolOf(listed, pipeline?.othersBySpecies ?? NO_OTHERS), [listed, pipeline?.othersBySpecies])
  const geneTerms = terms.length ? terms : NO_TERMS

  const scopes = useMemo(() => {
    const make = (s: DatasetScope) => {
      const items = scopeItems(s, listed, pool, selected)
      return { items, annotations: items.length, sequences: countSequences(items, excluded) }
    }
    return { listed: make("listed"), selected: make("selected"), best: make("best") }
  }, [listed, pool, selected, excluded])

  const canBest = useMemo(() => bestChangesList(listed), [listed])
  // A scope that has nothing to offer (no ticked rows, nothing to narrow) falls back to the list.
  const active: DrawerScope =
    scope === "selected" && !scopes.selected.annotations
      ? "listed"
      : scope === "best" && !canBest
        ? "listed"
        : scope === "pins" && !pins.length
          ? "listed"
          : scope

  const body: DownloadBody | null = useMemo(() => {
    if (active === "pins") return buildSequencesBody(pins, resolved, seq)
    return buildQueryBody(
      datasetNames(geneTerms, excluded),
      scopes[active].items.map((i) => i.row.annotationId),
      seq,
    )
  }, [active, pins, resolved, seq, geneTerms, excluded, scopes])

  const localCount = active === "pins" ? pins.length : scopes[active].sequences
  const annotationCount = active === "pins" ? new Set(pins.map((p) => p.annotationId)).size : scopes[active].annotations
  const geneCount = active === "pins" ? pins.length : geneTerms.filter((t) => !excluded.has(t.termIndex)).length

  const idle = job.phase === "idle"
  const estimate = useQuery({
    queryKey: ["genes-dataset-size", bodyKey(body && { ...body, action: "cds", buffer_bp: 0, include_exon_coords: false })],
    enabled: open && idle && body != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload({ ...body!, action: "cds", buffer_bp: 0, include_exon_coords: false }, { signal }),
  })
  const exact = estimate.data ? (estimate.data.n_genes ?? estimate.data.n_genes_at_least) : null
  const count = exact ?? localCount
  // "All transcripts" can give several sequences per gene, so the local count is a lower bound.
  const lowerBound = exact == null || (estimate.data != null && !estimate.data.complete) || seq.transcript === "all"
  const over = estimate.data ? estimate.data.over_limit || !estimate.data.complete : localCount > MAX_FASTA_SEQUENCES
  const quotaNote = useFastaQuotaNote(open && idle, over ? null : count)

  const fixes = useMemo(() => {
    if (!over) return []
    const out: { scope: DatasetScope; label: string }[] = []
    if (active !== "best" && canBest && scopes.best.sequences > 0 && scopes.best.sequences <= MAX_FASTA_SEQUENCES) {
      out.push({ scope: "best", label: `Best per species · ${scopes.best.sequences.toLocaleString()}` })
    }
    if (active !== "selected" && scopes.selected.annotations > 0 && scopes.selected.sequences <= MAX_FASTA_SEQUENCES) {
      out.push({ scope: "selected", label: `Selected rows · ${scopes.selected.sequences.toLocaleString()}` })
    }
    return out
  }, [over, active, canBest, scopes])

  const onStart = useCallback(() => {
    if (!body) return
    setLastBody(body)
    void startDownload(body)
  }, [body, setLastBody, startDownload])

  const toggleGene = useCallback((termIndex: number) => {
    setExcluded((cur) => {
      const next = new Set(cur)
      if (next.has(termIndex)) next.delete(termIndex)
      else next.add(termIndex)
      return next
    })
  }, [])

  const ready = Boolean(pipeline) && geneTerms.length > 0
  const view = describeJob(job)
  const busy = job.phase === "active"

  const options: { id: DrawerScope; title: string; detail: string; sequences: number | null; disabled?: boolean }[] = [
    {
      id: "listed",
      title: "All listed",
      detail: `${plural(scopes.listed.annotations, "annotation")}, your filters apply`,
      sequences: scopes.listed.sequences,
    },
    {
      id: "selected",
      title: "Selected rows",
      detail: scopes.selected.annotations
        ? plural(scopes.selected.annotations, "annotation")
        : "Tick rows in the Annotations tab",
      sequences: scopes.selected.annotations ? scopes.selected.sequences : null,
      disabled: !scopes.selected.annotations,
    },
    ...(canBest
      ? [
          {
            id: "best" as const,
            title: "Best annotation per species",
            detail: `${scopes.best.annotations.toLocaleString()} species, most genes then newest release`,
            sequences: scopes.best.sequences,
          },
        ]
      : []),
    ...(pins.length
      ? [
          {
            id: "pins" as const,
            title: "Pinned gene models",
            detail: "The models you pinned for comparing",
            sequences: pins.length,
          },
        ]
      : []),
  ]

  return (
    <>
      <GetSequencesButton
        count={ready ? scopes.listed.sequences : null}
        disabled={!ready}
        onClick={() => openDrawer("listed")}
      />
      <Sheet open={open} onOpenChange={(o) => (o ? openDrawer() : closeDrawer())}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[480px]">
          <SheetHeader className="space-y-1 border-b border-border px-5 py-4 pr-12">
            <SheetTitle>Get sequences</SheetTitle>
            <SheetDescription className="text-xs">FASTA from the genes and annotations you choose.</SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {!idle ? (
              <section className="space-y-3" aria-live="polite">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {job.phase === "active" ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
                  ) : job.phase === "done" ? (
                    <Check className="h-4 w-4 text-primary" aria-hidden />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-destructive" aria-hidden />
                  )}
                  {job.phase === "active" ? "Preparing your FASTA" : job.phase === "done" ? view.label : "Download failed"}
                </p>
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
                <p className="text-xs leading-snug text-muted-foreground">{view.detail}</p>
                {job.phase === "active" ? (
                  <p className="text-xs leading-snug text-muted-foreground">
                    You can close this panel. The Get sequences button keeps showing the progress.
                  </p>
                ) : null}
                {job.phase === "done" && job.reportUrl ? (
                  <a
                    href={job.reportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs text-primary underline-offset-2 hover:underline"
                  >
                    {job.skippedCount ? `Report: ${plural(job.skippedCount, "gene")} skipped and why` : "Per-gene report"}
                  </a>
                ) : null}
              </section>
            ) : (
              <>
                <section className="space-y-2" aria-label="Genes">
                  <p className="text-xs font-medium">Genes</p>
                  {active === "pins" ? (
                    <p className="text-xs leading-snug text-muted-foreground">Pinned gene models carry their own genes.</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {geneTerms.map((t) => {
                          const off = excluded.has(t.termIndex)
                          return (
                            <button
                              key={t.id}
                              type="button"
                              aria-pressed={!off}
                              title={off ? `Add ${t.name} back` : `Leave out ${t.name}`}
                              onClick={() => toggleGene(t.termIndex)}
                              className={cn(
                                "inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                off ? "border border-dashed border-border text-muted-foreground line-through" : "bg-primary/10 text-foreground hover:bg-primary/15",
                              )}
                            >
                              {t.name}
                            </button>
                          )
                        })}
                      </div>
                      <p className="text-xs leading-snug text-muted-foreground">
                        From your search. Click a gene to leave it out.
                      </p>
                    </>
                  )}
                </section>

                <section className="space-y-2" aria-label="Annotations">
                  <p className="flex items-baseline justify-between text-xs font-medium" id="ds-scope-label">
                    <span>Annotations</span>
                    <span className="font-normal text-muted-foreground">Sequences, estimated</span>
                  </p>
                  <div role="radiogroup" aria-labelledby="ds-scope-label" className="space-y-1.5">
                    {options.map((o) => {
                      const on = active === o.id
                      return (
                        <label
                          key={o.id}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-sm",
                            on ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
                            o.disabled && "cursor-not-allowed opacity-60 hover:bg-transparent",
                          )}
                        >
                          <input
                            type="radio"
                            name="ds-scope"
                            className="mt-1 h-3.5 w-3.5 shrink-0 accent-primary"
                            checked={on}
                            disabled={o.disabled}
                            onChange={() => setScope(o.id)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium leading-tight">{o.title}</span>
                            <span className="block text-xs leading-snug text-muted-foreground">{o.detail}</span>
                          </span>
                          {o.sequences != null ? (
                            <span className="shrink-0 pt-0.5 text-sm tabular-nums">{o.sequences.toLocaleString()}</span>
                          ) : null}
                        </label>
                      )
                    })}
                  </div>
                </section>

                <section className="space-y-2" aria-label="Sequence">
                  <p className="text-xs font-medium">Sequence</p>
                  <SequenceOptions value={seq} onChange={setSeq} idPrefix="ds-seq" withTranscript={active !== "pins"} />
                </section>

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

                {over ? (
                  <section
                    role="alert"
                    className="space-y-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
                  >
                    <p className="font-medium text-amber-700 dark:text-amber-400">
                      Over the limit of {MAX_FASTA_SEQUENCES.toLocaleString()} sequences per download
                    </p>
                    <p className="text-xs leading-snug text-foreground/80">
                      {fixes.length ? "Pick one that fits, or leave out genes above." : "Leave out genes above, or narrow the list with the filters."}
                    </p>
                    {fixes.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {fixes.map((f) => (
                          <Button key={f.scope} type="button" size="sm" variant="outline" className="h-8" onClick={() => setScope(f.scope)}>
                            {f.label}
                          </Button>
                        ))}
                      </div>
                    ) : null}
                  </section>
                ) : null}
              </>
            )}
          </div>

          <div className="space-y-2 border-t border-border bg-muted/30 px-5 py-4">
            {idle ? (
              <>
                <p className="flex items-baseline justify-between gap-3 text-sm" role="status" aria-live="polite">
                  <span className="text-muted-foreground">
                    {plural(geneCount, "gene")} · {plural(annotationCount, "annotation")}
                  </span>
                  <span className="font-medium tabular-nums">
                    {estimate.isFetching && exact == null
                      ? "Counting…"
                      : estimate.error
                        ? "Count failed"
                        : `${lowerBound && !over ? "at least " : ""}${count.toLocaleString()} sequence${count === 1 && !lowerBound ? "" : "s"}`}
                  </span>
                </p>
                {estimate.error ? (
                  <p className="text-xs leading-snug text-destructive">
                    {xrefsErrorMessage(estimate.error)}{" "}
                    <button type="button" className="underline underline-offset-2" onClick={() => void estimate.refetch()}>
                      Count again
                    </button>
                  </p>
                ) : null}
                {estimate.data?.cached ? (
                  <p className="text-xs text-muted-foreground">Already prepared: it comes back at once.</p>
                ) : estimate.isSuccess && !over && count > 0 ? (
                  <p className="text-xs text-muted-foreground">{durationNote(count)}</p>
                ) : null}
                {quotaNote ? <p className="text-xs text-amber-600 dark:text-amber-400">{quotaNote}</p> : null}
                <Button
                  type="button"
                  className="h-9 w-full gap-1.5"
                  disabled={!body || busy || !estimate.isSuccess || over}
                  onClick={onStart}
                >
                  <Download className="h-4 w-4" aria-hidden />
                  Start download
                </Button>
              </>
            ) : job.phase === "active" ? (
              <Button type="button" variant="outline" className="h-9 w-full" onClick={cancelDownload}>
                Cancel download
              </Button>
            ) : (
              <div className="flex gap-2">
                {job.phase === "done" ? <RunAgain /> : null}
                <Button type="button" variant={job.phase === "done" ? "outline" : "default"} className="h-9 flex-1" onClick={dismissJob}>
                  {job.phase === "error" ? "Try again" : "New download"}
                </Button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

/** After a finished download: fetch the same file again (the server keeps it for a while, free of quota). */
function RunAgain() {
  const lastBody = useDataset((s) => s.lastBody)
  const start = useDownloadJob((s) => s.start)
  const dismiss = useDownloadJob((s) => s.dismiss)
  if (!lastBody) return null
  return (
    <Button
      type="button"
      className="h-9 flex-1 gap-1.5"
      onClick={() => {
        // The job store ignores a start while one is "done" only if active; clear it first.
        dismiss()
        void start(lastBody)
      }}
    >
      <Download className="h-4 w-4" aria-hidden />
      Download again
    </Button>
  )
}

/** The page's primary button. It shows the job's progress while a download runs. */
function GetSequencesButton({
  count,
  disabled,
  onClick,
}: {
  count: number | null
  disabled: boolean
  onClick: () => void
}) {
  const job = useDownloadJob((s) => s.job)
  const view = describeJob(job)
  const busy = job.phase === "active"
  const failed = job.phase === "error"
  const saved = job.phase === "done"
  return (
    <Button
      type="button"
      size="sm"
      variant={failed ? "outline" : "default"}
      className={cn(
        "relative h-8 shrink-0 gap-1.5 overflow-hidden px-3",
        failed && "border-destructive/60 text-destructive hover:text-destructive",
      )}
      disabled={disabled}
      onClick={onClick}
      aria-label={busy || saved || failed ? `Get sequences: ${view.label}` : "Get sequences"}
    >
      {busy && view.percent != null ? (
        <span aria-hidden className="absolute inset-y-0 left-0 bg-primary-foreground/25 transition-[width] duration-500" style={{ width: `${view.percent}%` }} />
      ) : null}
      <span className="relative inline-flex items-center gap-1.5">
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : saved ? (
          <Check className="h-3.5 w-3.5" aria-hidden />
        ) : failed ? (
          <AlertCircle className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <Dna className="h-3.5 w-3.5" aria-hidden />
        )}
        {busy || saved || failed ? (
          <span>{view.label}</span>
        ) : (
          <span>
            Get sequences
            {count != null ? <span className="ml-1.5 font-normal opacity-80 tabular-nums">· {count.toLocaleString()}</span> : null}
          </span>
        )}
      </span>
    </Button>
  )
}
