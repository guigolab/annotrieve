"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Dna, Download, Loader2 } from "lucide-react"

import { GenesJobsList } from "@/components/genes/genes-jobs-list"
import {
  ExistingJobNotice,
  NcbiKeyField,
  SequenceOptions,
  SequenceSources,
  useDurationNote,
  useFastaQuotaNote,
} from "@/components/genes/genes-download-parts"
import { bodyKey } from "@/components/genes/genes-sequences-drawer"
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
import { describeJob, findSameJob, useDownloadJob } from "@/lib/genes/download-job"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import {
  buildQueryBody,
  buildSequencesBody,
  formatSequenceCount,
  MAX_FASTA_SEQUENCES,
  sequenceCount,
  skippedNote,
  type SequencesDownloadParams,
} from "@/lib/genes/sequences-download"
import { cn } from "@/lib/utils"

const NO_ITEMS: ScoredAnnotation[] = []
const NO_OTHERS = new Map<number, ScoredAnnotation[]>()
const NO_TERMS: ResolvedTerm[] = []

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
  const startDownload = useDownloadJob((s) => s.start)
  const resumeJobs = useDownloadJob((s) => s.resume)

  // Downloads started on an earlier visit are picked up again (they are remembered in localStorage).
  useEffect(() => {
    resumeJobs()
  }, [resumeJobs])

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

  const estimate = useQuery({
    queryKey: ["genes-dataset-size", bodyKey(body)],
    enabled: open && body != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload(body!, { signal }),
  })
  // The server counts the sequences from the GFFs for this sequence type and transcript choice;
  // until it answers (or when it cannot), the count from the list is a rough stand-in.
  const counted = estimate.data ? sequenceCount(estimate.data, seq.transcript) : null
  const count = counted?.n ?? localCount
  const lowerBound = counted == null || counted.kind !== "exact"
  const over = estimate.data ? estimate.data.over_limit || !estimate.data.complete : localCount > MAX_FASTA_SEQUENCES
  const skipped = counted ? skippedNote(counted) : null
  // The server's own count, once it is exact, replaces the list's estimate for the chosen scope.
  const exactHere = counted?.kind === "exact" && !over
  // The quota is charged on the larger of genes and sequences; only an exact count says which.
  const quotaNote = useFastaQuotaNote(open, over || counted?.kind !== "exact" ? null : Math.max(count, estimate.data?.n_genes ?? 0))

  const duration = useDurationNote(open, count)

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

  // "Your downloads" sits on top of the sheet, Start below it: bring the new job (or why it was
  // refused) into view.
  const sheetBody = useRef<HTMLDivElement>(null)
  const onStart = useCallback(() => {
    if (!body) return
    sheetBody.current?.scrollTo({ top: 0, behavior: "smooth" })
    setLastBody(body)
    const what = active === "pins" ? "compared gene models" : `${plural(geneCount, "gene")} · ${plural(annotationCount, "annotation")}`
    void startDownload(body, `${what} · ${seq.action}`)
  }, [body, setLastBody, startDownload, active, geneCount, annotationCount, seq.action])

  // The options are a download already in the list: the footer shows that one instead of Start.
  const sameJob = useDownloadJob((s) => findSameJob(s.jobs, body))
  const showJob = useCallback((key: string) => {
    sheetBody.current?.scrollTo({ top: 0, behavior: "smooth" })
    document.getElementById(`job-${key}`)?.focus({ preventScroll: true })
  }, [])

  const toggleGene = useCallback((termIndex: number) => {
    setExcluded((cur) => {
      const next = new Set(cur)
      if (next.has(termIndex)) next.delete(termIndex)
      else next.add(termIndex)
      return next
    })
  }, [])

  const ready = Boolean(pipeline) && geneTerms.length > 0
  // Downloads are reachable whatever state the list is in: while it loads, or if it failed.
  const hasJobs = useDownloadJob((s) => s.jobs.length > 0)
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
            title: "Compared gene models",
            detail: "The models drawn on the Compare tab",
            sequences: pins.length,
          },
        ]
      : []),
  ]

  return (
    <>
      <GetSequencesButton disabled={!ready && !hasJobs} onClick={() => openDrawer("listed")} />
      <Sheet open={open} onOpenChange={(o) => (o ? openDrawer() : closeDrawer())}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[480px]">
          <SheetHeader className="space-y-1 border-b border-border px-5 py-4 pr-12">
            <SheetTitle>Get sequences</SheetTitle>
            <SheetDescription className="text-xs">FASTA from the genes and annotations you choose.</SheetDescription>
          </SheetHeader>

          <div ref={sheetBody} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <GenesJobsList />
            {!ready ? (
              <p className="text-xs leading-snug text-muted-foreground" role="status">
                {pipeline ? "Search for genes to start a new download." : "Loading the annotation list… you can start a new download once it is here."}
              </p>
            ) : (
              <>
                <section className="space-y-2" aria-label="Genes">
                  <p className="flex items-baseline justify-between text-xs font-medium">
                    <span>Genes</span>
                    <span className="font-normal text-muted-foreground">
                      {active === "pins" ? "From the Compare tab" : "Click one to leave it out"}
                    </span>
                  </p>
                  {active === "pins" ? null : (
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
                    </>
                  )}
                </section>

                <section className="space-y-2" aria-label="Annotations">
                  <p className="flex items-baseline justify-between text-xs font-medium" id="ds-scope-label">
                    <span>Annotations</span>
                    <span className="font-normal text-muted-foreground">Sequences</span>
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
                            exactHere && on ? (
                              <span className="shrink-0 pt-0.5 text-sm tabular-nums">{counted!.n.toLocaleString()}</span>
                            ) : (
                              <span
                                className="shrink-0 pt-0.5 text-sm tabular-nums text-muted-foreground"
                                title="One sequence per gene name and annotation. A name with several copies gives more."
                              >
                                at least {o.sequences.toLocaleString()}
                              </span>
                            )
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

                <NcbiKeyField idPrefix="ds" />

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

                <SequenceSources />
              </>
            )}
          </div>

          {ready ? (
          <div className="space-y-2 border-t border-border bg-muted/30 px-5 py-4">
            <>
                <p className="flex items-baseline justify-between gap-3 text-sm" role="status" aria-live="polite">
                  <span className="text-muted-foreground">
                    {plural(geneCount, "gene")} · {plural(annotationCount, "annotation")}
                  </span>
                  <span className="font-medium tabular-nums">
                    {estimate.isFetching && counted == null
                      ? "Counting…"
                      : estimate.error
                        ? "Count failed"
                        : over
                          ? `Over ${MAX_FASTA_SEQUENCES.toLocaleString()} sequences`
                          : counted
                          ? formatSequenceCount(counted)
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
                {sameJob ? (
                  <ExistingJobNotice record={sameJob} onShow={() => showJob(sameJob.key)} />
                ) : (
                  <>
                    {estimate.data?.cached ? (
                      <p className="text-xs text-muted-foreground">Already prepared: it comes back at once.</p>
                    ) : estimate.isSuccess && !over && count > 0 ? (
                      <p className="text-xs text-muted-foreground">{duration}</p>
                    ) : null}
                    {skipped && !over ? <p className="text-xs text-muted-foreground">{skipped}.</p> : null}
                    {quotaNote ? <p className="text-xs text-amber-600 dark:text-amber-400">{quotaNote}</p> : null}
                    <Button
                      type="button"
                      className="h-9 w-full gap-1.5"
                      disabled={!body || !estimate.isSuccess || over}
                      onClick={onStart}
                    >
                      <Download className="h-4 w-4" aria-hidden />
                      Start download
                    </Button>
                  </>
                )}
            </>
          </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}

/**
 * The page's primary button. A badge on its corner counts the downloads queued or running (or,
 * when none is, the finished ones waiting for a click); the list is in the drawer.
 */
function GetSequencesButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const pending = useDownloadJob((s) => s.pending)
  const ready = useDownloadJob((s) => s.ready)
  const job = useDownloadJob((s) => s.job)
  const view = describeJob(job)
  const busy = pending > 0
  const badge = busy ? pending : ready
  const note = busy
    ? `${plural(pending, "download")} running`
    : ready
      ? `${plural(ready, "download")} ready`
      : ""
  return (
    <span className="relative inline-flex shrink-0">
      <Button
        type="button"
        size="sm"
        className="relative h-8 shrink-0 gap-1.5 overflow-hidden px-3"
        disabled={disabled}
        onClick={onClick}
        aria-label={note ? `Get sequences, ${note}` : "Get sequences"}
        title={busy ? view.detail || note : note || undefined}
      >
        {busy && job.phase === "active" && view.percent != null ? (
          <span aria-hidden className="absolute inset-y-0 left-0 bg-primary-foreground/25 transition-[width] duration-500" style={{ width: `${view.percent}%` }} />
        ) : null}
        <span className="relative inline-flex items-center gap-1.5">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Dna className="h-3.5 w-3.5" aria-hidden />}
          <span>Get sequences</span>
        </span>
      </Button>
      {badge > 0 ? (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-background px-1 text-[10px] font-semibold leading-none tabular-nums",
            busy ? "bg-foreground text-background" : "bg-emerald-600 text-white",
          )}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </span>
  )
}
