"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Dna, Download, Loader2 } from "lucide-react"

import { GenesJobsList } from "@/components/genes/genes-jobs-list"
import {
  ExistingJobNotice,
  SequenceOptions,
  SequenceSources,
  useDurationNote,
  NcbiNotice,
  useFastaQuotaNote,
} from "@/components/genes/genes-download-parts"
import { bodyKey } from "@/components/genes/genes-sequences-drawer"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { estimateDownload, searchLoci, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { DownloadBody, DownloadEstimate } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { tickedAnnotations } from "@/lib/genes/compare-set"
import {
  countSequences,
  countTicked,
  datasetNames,
  poolOf,
  withTicked,
  scopeItems,
  type DatasetScope,
} from "@/lib/genes/dataset"
import { useDataset } from "@/lib/genes/dataset-store"
import { describeJob, findSameJob, useDownloadJob } from "@/lib/genes/download-job"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import {
  buildQueryBody,
  buildTickedBody,
  extraSequences,
  genomicSize,
  formatSequenceCount,
  MAX_FASTA_SEQUENCES,
  sequenceCount,
  skippedNote,
  uncountedNote,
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
  /** Why the list cannot be downloaded right now (a filter that is set but not applied yet). */
  blocked?: string | null
}

/**
 * "Get sequences": the page's one primary action, and the drawer behind it. A download is genes
 * (the search) × annotations (the list, or the ticked rows). The drawer
 * says what that comes to, lets the user change it, and then runs the job in the same place.
 */
export function GenesGetSequences({ terms, pipeline, blocked = null }: GenesGetSequencesProps) {
  const open = useDataset((s) => s.drawerOpen)
  const scope = useDataset((s) => s.scope)
  const tickedRows = useDataset((s) => s.selected)
  const tickedGenes = useDataset((s) => s.genes)
  const selected = useMemo(() => tickedAnnotations({ ticked: tickedRows, genes: tickedGenes }), [tickedRows, tickedGenes])
  const openDrawer = useDataset((s) => s.openDrawer)
  const closeDrawer = useDataset((s) => s.closeDrawer)
  const setScope = useDataset((s) => s.setScope)
  const setLastBody = useDataset((s) => s.setLastBody)
  const startDownload = useDownloadJob((s) => s.start)
  const resumeJobs = useDownloadJob((s) => s.resume)

  // Downloads started on an earlier visit are picked up again (they are remembered in localStorage).
  useEffect(() => {
    resumeJobs()
  }, [resumeJobs])

  const [seq, setSeq] = useState<SequencesDownloadParams>({ action: "cds", transcript: "longest" })
  // Left-out genes are kept by name: a term index is a position, and means another gene in the next search.
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    if (!terms.length) return
    setExcludedIds((cur) => {
      const kept = [...cur].filter((id) => terms.some((t) => t.id === id))
      return kept.length === cur.size ? cur : new Set(kept)
    })
  }, [terms])
  // Nothing outside the sheet shows a left-out gene, so it counts for one visit of the sheet only.
  useEffect(() => {
    if (!open) setExcludedIds((cur) => (cur.size ? new Set() : cur))
  }, [open])
  const excluded = useMemo(
    () => new Set(terms.filter((t) => excludedIds.has(t.id)).map((t) => t.termIndex)),
    [terms, excludedIds],
  )

  const listed = pipeline?.annotations ?? NO_ITEMS
  const pool = useMemo(
    () => withTicked(poolOf(listed, pipeline?.othersBySpecies ?? NO_OTHERS), selected, pipeline?.find),
    [listed, pipeline?.othersBySpecies, pipeline?.find, selected],
  )
  const geneTerms = terms.length ? terms : NO_TERMS

  const scopes = useMemo(() => {
    const make = (s: DatasetScope) => {
      const items = scopeItems(s, listed, pool, selected)
      const sequences =
        s === "selected" ? countTicked(items, { ticked: tickedRows, genes: tickedGenes }, excluded) : countSequences(items, excluded)
      return { items, annotations: items.length, sequences }
    }
    return { listed: make("listed"), selected: make("selected") }
  }, [listed, pool, selected, tickedRows, tickedGenes, excluded])

  // No ticked rows: the choice falls back to the list.
  const active: DatasetScope = scope === "selected" && scopes.selected.annotations ? "selected" : "listed"

  // A row with some of its genes unticked cannot be asked for by name: the server is asked which
  // genes the names are in those annotations, and the download lists the ticked ones.
  const partial = active === "selected" && scopes.selected.items.some((i) => !tickedRows.has(i.row.annotationId))
  const names = useMemo(() => datasetNames(geneTerms, excluded), [geneTerms, excluded])
  const selectedIds = useMemo(() => scopes.selected.items.map((i) => i.row.annotationId), [scopes.selected.items])
  const loci = useQuery({
    queryKey: ["genes-ticked-loci", names, selectedIds],
    enabled: open && partial && names.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => fetchLoci(names, selectedIds, signal),
  })

  const body: DownloadBody | null = useMemo(() => {
    if (partial) return loci.data ? buildTickedBody(loci.data, { ticked: tickedRows, genes: tickedGenes }, seq) : null
    return buildQueryBody(
      names,
      scopes[active].items.map((i) => i.row.annotationId),
      seq,
    )
  }, [active, partial, loci.data, tickedRows, tickedGenes, seq, names, scopes])

  const localCount = scopes[active].sequences
  const annotationCount = scopes[active].annotations
  const geneCount = geneTerms.filter((t) => !excluded.has(t.termIndex)).length

  const tooManyLoci = (body?.loci?.length ?? 0) > MAX_FASTA_SEQUENCES
  // The flank changes neither the genes nor the count, so a new flank keeps the last answer on screen
  // (Start stays enabled) until the server answers for the exact request.
  const sameButFlank = bodyKey(body && { ...body, buffer_bp: 0 })
  // Genomic is one record per gene, so the genes we already know are the count: no dry run.
  const noDryRun = seq.action === "genomic"
  const estimate = useQuery<DownloadEstimate>({
    queryKey: ["genes-dataset-size", bodyKey(body), sameButFlank],
    enabled: open && body != null && !tooManyLoci && !noDryRun,
    staleTime: 5 * 60 * 1000,
    retry: false,
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === sameButFlank ? prev : undefined),
    queryFn: ({ signal }) => estimateDownload(body!, { signal }),
  })
  // The server counts the sequences from the GFFs for this sequence type and transcript choice;
  // until it answers (or when it cannot), the count from the list is a rough stand-in.
  const counted = estimate.data ? sequenceCount(estimate.data, seq.transcript) : null
  const genomic = noDryRun ? genomicSize(body, localCount) : null
  const count = counted?.n ?? genomic?.count ?? localCount
  const lowerBound = genomic ? !genomic.exact : counted == null || counted.kind !== "exact"
  const sized = genomic ? genomic.ready : estimate.isSuccess
  const uncounted = estimate.data ? uncountedNote(estimate.data, seq.transcript, seq.action) : null
  const over = tooManyLoci || (estimate.data ? estimate.data.over_limit || !estimate.data.complete : localCount > MAX_FASTA_SEQUENCES)
  const skipped = counted ? skippedNote(counted) : null
  // The count can be higher than the genes listed: say why, or it looks like a mistake.
  const extra = counted ? extraSequences(counted, localCount, seq.transcript) : 0
  const foundNote = extra > 0 ? `${counted?.kind === "exact" ? "" : "Up to "}${plural(extra, "more sequence")} than genes: some genes match more than once (copies, or another gene with the same alias).` : null
  const counting = (estimate.isFetching && counted == null) || (partial && loci.isFetching)
  const countError = (partial ? loci.error : null) ?? estimate.error
  const recount = () => void (partial && loci.error ? loci.refetch() : estimate.refetch())
  // The quota is charged on the larger of genes and sequences; only an exact count says which.
  const quotaSize = genomic ? (genomic.exact ? count : null) : counted?.kind === "exact" ? Math.max(count, estimate.data?.n_genes ?? 0) : null
  const quotaNote = useFastaQuotaNote(open, over ? null : quotaSize)

  const duration = useDurationNote(open, count)

  const fixes = useMemo(() => {
    if (!over) return []
    const out: { scope: DatasetScope; label: string }[] = []
    if (active !== "selected" && scopes.selected.annotations > 0 && scopes.selected.sequences <= MAX_FASTA_SEQUENCES) {
      out.push({ scope: "selected", label: `Selected annotations · ${scopes.selected.sequences.toLocaleString()}` })
    }
    return out
  }, [over, active, scopes])

  // "Your downloads" sits on top of the sheet, Start below it: bring the new job (or why it was
  // refused) into view.
  const sheetBody = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const onStart = useCallback(() => {
    if (!body) return
    sheetBody.current?.scrollTo({ top: 0, behavior: "smooth" })
    setLastBody(body)
    void startDownload(body, `${plural(geneCount, "gene")} · ${plural(annotationCount, "annotation")} · ${seq.action}`)
  }, [body, setLastBody, startDownload, active, geneCount, annotationCount, seq.action])

  // The options are a download already in the list: the footer shows that one instead of Start.
  const sameJob = useDownloadJob((s) => findSameJob(s.jobs, body))
  const showJob = useCallback((key: string) => {
    sheetBody.current?.scrollTo({ top: 0, behavior: "smooth" })
    document.getElementById(`job-${key}`)?.focus({ preventScroll: true })
  }, [])

  const toggleGene = useCallback((id: string) => {
    setExcludedIds((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const ready = Boolean(pipeline) && !blocked && geneTerms.length > 0
  // Downloads are reachable whatever state the list is in: while it loads, or if it failed.
  const hasJobs = useDownloadJob((s) => s.jobs.length > 0)
  const options: { id: DatasetScope; title: string; detail: string; sequences: number | null; disabled?: boolean }[] = [
    {
      id: "listed",
      title: "All listed",
      detail: `${plural(scopes.listed.annotations, "annotation")}, your filters apply`,
      sequences: scopes.listed.sequences,
    },
    {
      id: "selected",
      title: "Selected annotations",
      detail: scopes.selected.annotations
        ? plural(scopes.selected.annotations, "annotation")
        : "Tick rows in the list",
      sequences: scopes.selected.annotations ? scopes.selected.sequences : null,
      disabled: !scopes.selected.annotations,
    },
  ]

  return (
    <>
      <GetSequencesButton
        buttonRef={buttonRef}
        disabled={!ready && !hasJobs}
        onClick={() => openDrawer(scopes.selected.annotations ? "selected" : "listed")}
      />
      <Sheet open={open} onOpenChange={(o) => (o ? openDrawer() : closeDrawer())}>
        <SheetContent
          side="right"
          className="w-full gap-0 p-0 sm:max-w-[480px]"
          // Not the first gene chip (it would leave a gene out when pressed): the title, then Tab walks the sheet.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            titleRef.current?.focus()
          }}
          // The sheet has no trigger element: focus goes back to the button by hand.
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            buttonRef.current?.focus()
          }}
        >
          <SheetHeader className="space-y-1 border-b border-border px-5 py-4 pr-12">
            <SheetTitle ref={titleRef} tabIndex={-1} className="outline-none">
              Get FASTA
            </SheetTitle>
            <SheetDescription className="text-xs">FASTA from the genes and annotations you choose.</SheetDescription>
          </SheetHeader>

          <div ref={sheetBody} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <GenesJobsList />
            {!ready ? (
              <p className="text-xs leading-snug text-muted-foreground" role="status">
                {blocked ?? (pipeline ? "Search for genes to start a new download." : "Loading the annotation list… you can start a new download once it is here.")}
              </p>
            ) : (
              <>
                <section className="space-y-2" aria-label="Genes">
                  <p className="flex items-baseline justify-between text-xs font-medium">
                    <span>Genes</span>
                    <span className="font-normal text-muted-foreground">Click one to leave it out</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {geneTerms.map((t) => {
                      const off = excluded.has(t.termIndex)
                      return (
                        <button
                          key={t.id}
                          type="button"
                          aria-pressed={!off}
                          title={off ? `Add ${t.name} back` : `Leave out ${t.name}`}
                          onClick={() => toggleGene(t.id)}
                          className={cn(
                            "inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            off ? "border border-dashed border-border text-muted-foreground line-through" : "bg-primary/10 text-foreground hover:bg-primary/15",
                          )}
                        >
                          {t.name}
                        </button>
                      )
                    })}
                  </div>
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
                            on && counted && !over ? (
                              <span className="shrink-0 pt-0.5 text-sm tabular-nums">{formatSequenceCount(counted, { noun: false })}</span>
                            ) : on && over ? (
                              <span className="shrink-0 pt-0.5 text-sm tabular-nums text-amber-700 dark:text-amber-400">over {MAX_FASTA_SEQUENCES.toLocaleString()}</span>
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

                <section className="space-y-2" aria-label="What to get">
                  <p className="text-xs font-medium">What to get</p>
                  <SequenceOptions value={seq} onChange={setSeq} idPrefix="ds-seq" withTranscript />
                </section>

                {over ? (
                  <section
                    id="ds-over-limit"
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
                    {active === "selected" ? " selected" : " listed"}
                  </span>
                  <span className="font-medium tabular-nums">
                    {counting
                      ? "Counting…"
                      : countError
                        ? "Count failed"
                        : over
                          ? `Over ${MAX_FASTA_SEQUENCES.toLocaleString()} sequences`
                          : counted
                          ? formatSequenceCount(counted)
                          : `${lowerBound && !over ? "at least " : ""}${count.toLocaleString()} sequence${count === 1 && !lowerBound ? "" : "s"}`}
                  </span>
                </p>
                <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className={cn("h-full rounded-full", over ? "bg-amber-500" : "bg-primary")} style={{ width: `${over ? 100 : Math.min(100, (count / MAX_FASTA_SEQUENCES) * 100)}%` }} />
                </div>
                {countError ? (
                  <p className="text-xs leading-snug text-destructive">
                    {xrefsErrorMessage(countError)}{" "}
                    <button type="button" className="underline underline-offset-2" onClick={recount}>
                      Count again
                    </button>
                  </p>
                ) : null}
                {sameJob ? (
                  <ExistingJobNotice record={sameJob} onShow={() => showJob(sameJob.key)} />
                ) : (
                  <>
                    {estimate.data?.cached && !estimate.isPlaceholderData ? (
                      <p className="text-xs text-muted-foreground">Already prepared: it comes back at once.</p>
                    ) : sized && !over && count > 0 ? (
                      <p className="text-xs text-muted-foreground">{duration}</p>
                    ) : null}
                    {foundNote && !over ? <p className="text-xs text-muted-foreground">{foundNote}</p> : null}
                    {uncounted ? <p className="text-xs text-amber-700 dark:text-amber-400">{uncounted}</p> : null}
                    {skipped && !over ? <p className="text-xs text-muted-foreground">{skipped}.</p> : null}
                    <NcbiNotice open={open} />
                    {quotaNote ? <p className="text-xs text-amber-600 dark:text-amber-400">{quotaNote}</p> : null}
                    <Button
                      type="button"
                      className="h-9 w-full gap-1.5"
                      disabled={!body || !sized || over}
                      aria-describedby={over ? "ds-over-limit" : undefined}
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

/** Every gene the names match in these annotations, or one more than a download can hold. */
async function fetchLoci(names: string[], annotationIds: string[], signal: AbortSignal) {
  const out: { annotation_id: string; local_id: number }[] = []
  let cursor: string | null = null
  do {
    const page: Awaited<ReturnType<typeof searchLoci>> = await searchLoci(
      { names, annotation_ids: annotationIds, alias: "include", limit: 200, cursor },
      { signal },
    )
    for (const r of page.rows ?? []) out.push({ annotation_id: r.annotation_id, local_id: r.local_id })
    cursor = page.next_cursor ?? null
    // shortcut: a selection matching over 20,000 genes is refused, page it lazily if someone needs that.
    if (out.length > 20_000) throw new Error("Too many rows are ticked to pick single genes from. Tick fewer rows.")
  } while (cursor)
  return out
}

/**
 * The page's primary button. A badge on its corner counts the downloads queued or running (or,
 * when none is, the finished ones waiting for a click); the list is in the drawer.
 */
function GetSequencesButton({ buttonRef, disabled, onClick }: { buttonRef: React.Ref<HTMLButtonElement>; disabled: boolean; onClick: () => void }) {
  const name = "Get FASTA"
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
        ref={buttonRef}
        type="button"
        size="sm"
        className="relative h-8 shrink-0 gap-1.5 overflow-hidden px-3"
        disabled={disabled}
        onClick={onClick}
        aria-label={[name, note].filter(Boolean).join(", ")}
        title={busy ? view.detail || note : note || undefined}
      >
        {busy && job.phase === "active" && view.percent != null ? (
          <span aria-hidden className="absolute inset-y-0 left-0 bg-primary-foreground/25 transition-[width] duration-500" style={{ width: `${view.percent}%` }} />
        ) : null}
        <span className="relative inline-flex items-center gap-1.5">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Dna className="h-3.5 w-3.5" aria-hidden />}
          <span>{name}</span>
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
