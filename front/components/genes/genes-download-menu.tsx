"use client"

import { useMemo, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertCircle, Check, ChevronDown, Copy, Download, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { GenesLociExport } from "@/components/genes/genes-loci-export"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { estimateDownload, getDownloadQuota, lociExportUrl, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { DownloadBody, SequenceAction } from "@/lib/api/xrefs-types"
import { getXrefsApiBase, joinUrl } from "@/lib/config/env"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { downloadAnnotationsTsv } from "@/lib/genes/annotations-export"
import { useCompareStore } from "@/lib/genes/compare-store"
import { describeJob, useDownloadJob, type DownloadJob } from "@/lib/genes/download-job"
import { useExportRegistry } from "@/lib/genes/export-registry"
import { LOCI_MAX_ANNOTATION_IDS, planLociExport } from "@/lib/genes/loci-export"
import {
  buildSequencesBody,
  clampBufferBp,
  MAX_SEQUENCES_BUFFER_BP,
  type SequencesDownloadParams,
} from "@/lib/genes/sequences-download"
import { tsvCommentHeader } from "@/lib/genes/tsv-header"
import { GENES_TSV_DOWNLOAD_CAP } from "@/lib/genes/ui"
import type { GenesView } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

/** The FASTA server takes at most this many genes in one download. */
const MAX_FASTA_GENES = 1000

const LEVEL_LABEL: Record<GenesView, string> = {
  taxonomy: "Download figure",
  annotations: "Download list",
  compare: "Download FASTA",
}

const SEQUENCE_OPTIONS: { id: SequenceAction; label: string }[] = [
  { id: "cds", label: "CDS" },
  { id: "transcript", label: "Transcript" },
  { id: "protein", label: "Protein" },
]

const SEQUENCE_HELP: Record<SequenceAction, string> = {
  cds: "Coding sequence only (spliced CDS).",
  transcript: "Full transcript sequence, with optional flank.",
  protein: "Translated protein sequence from the CDS.",
}

/** A `curl` line that POSTs `body` as JSON to the xrefs API. */
function curlPost(path: string, body: unknown): string {
  const url = joinUrl(getXrefsApiBase(), path)
  const json = JSON.stringify(body).replace(/'/g, "'\\''")
  return `curl -sS -X POST '${url}' -H 'Content-Type: application/json' -d '${json}'`
}

/** A `curl` line that asks the API for the same FASTA, for users who script it. */
function curlFor(body: DownloadBody): string {
  return curlPost("/downloads", body)
}

/** `/hits` as TSV for the names and scope: the API side of the annotation list. */
function hitsTsvUrl(names: string[], include: number[], exclude: number[]): string {
  const q = new URLSearchParams({ names: names.join(","), format: "tsv" })
  if (include.length) q.set("include_taxids", include.join(","))
  if (exclude.length) q.set("exclude_taxids", exclude.join(","))
  return `${joinUrl(getXrefsApiBase(), "/hits")}?${q.toString()}`
}

function CopyApi({ text, disabled, hint }: { text: () => string; disabled?: boolean; hint?: string }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-8 gap-1.5 px-2"
      disabled={disabled}
      title={hint}
      onClick={() => void copyText(text(), "API request")}
    >
      <Copy className="h-3.5 w-3.5" /> Copy API request
    </Button>
  )
}

async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.message(`${what} copied`)
  } catch {
    toast.error("Could not copy to the clipboard")
  }
}

/** Sequence type, flank and exon coordinates: the options every FASTA item shares. */
export function SequenceOptions({
  value,
  onChange,
  idPrefix,
}: {
  value: SequencesDownloadParams
  onChange: (next: SequencesDownloadParams) => void
  idPrefix: string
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
      {value.action === "transcript" ? (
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
    </div>
  )
}

/** A running, finished or failed FASTA job: what the server says, and what to do. */
export function JobPanel({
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

function Group({
  title,
  current,
  children,
}: {
  title: string
  current: boolean
  children: ReactNode
}) {
  return (
    <section className="space-y-2.5 py-3 first:pt-0 last:pb-0" aria-label={title}>
      <h3 className={cn("text-xs font-semibold uppercase tracking-wide", current ? "text-foreground" : "text-muted-foreground")}>
        {title}
        {current ? <span className="ml-1.5 font-normal normal-case tracking-normal text-muted-foreground">· this level</span> : null}
      </h3>
      {children}
    </section>
  )
}

function Item({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div>
        <p className="text-sm font-medium leading-tight">{title}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </div>
  )
}

interface GenesDownloadMenuProps {
  view: GenesView
  onViewChange: (view: GenesView) => void
  adapter: GenesHitsAdapter | null
  /** The annotations table for the current filters (computed on demand). */
  getPipeline: () => AnnotationsPipelineResult | null
  activeTerms: ResolvedTerm[]
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Annotations matching the active genes in scope, before table filters. */
  scopeTotal: number
  /** One-click narrowing when the list is too big for one FASTA. */
  onKeepBestPerSpecies: () => void
  className?: string
}

/**
 * The page's one Download button. Its name says what this level exports; its menu lists every
 * export grouped by level (this level first), and each item says how big it is before you click.
 */
export function GenesDownloadMenu({
  view,
  onViewChange,
  adapter,
  getPipeline,
  activeTerms,
  includeTaxids,
  excludeTaxids,
  scopeTotal,
  onKeepBestPerSpecies,
  className,
}: GenesDownloadMenuProps) {
  const [open, setOpen] = useState(false)
  const heatmap = useExportRegistry((s) => s.exports["heatmap"])
  const pins = useCompareStore((s) => s.pins)
  const resolved = useCompareStore((s) => s.resolved)
  const job = useDownloadJob((s) => s.job)
  const startDownload = useDownloadJob((s) => s.start)
  const cancelDownload = useDownloadJob((s) => s.cancel)
  const dismissDownload = useDownloadJob((s) => s.dismiss)
  const [listSeq, setListSeq] = useState<SequencesDownloadParams>({ action: "cds" })
  const [selSeq, setSelSeq] = useState<SequencesDownloadParams>({ action: "cds" })

  // Recomputed only while the menu is open.
  const pipeline = useMemo(() => (open ? getPipeline() : null), [open, getPipeline])
  const listIds = useMemo(
    () => (pipeline?.annotations ?? []).map((a) => a.row.annotationId),
    [pipeline],
  )
  const names = useMemo(() => activeTerms.map((t) => t.id), [activeTerms])
  const lociPlan = useMemo(
    () =>
      planLociExport({
        names,
        includeTaxids,
        excludeTaxids,
        visibleIds: listIds,
        scopeTotal,
      }),
    [names, includeTaxids, excludeTaxids, listIds, scopeTotal],
  )
  const listTotal = pipeline?.annotations.length ?? 0
  const listFiltered = pipeline ? listTotal < scopeTotal : false

  const listBody = useMemo((): DownloadBody | null => {
    if (!names.length || !pipeline || !listTotal) return null
    const restrict = listFiltered && listIds.length <= LOCI_MAX_ANNOTATION_IDS
    return {
      action: listSeq.action,
      query: {
        names,
        ...(includeTaxids.length ? { include_taxids: includeTaxids } : {}),
        ...(excludeTaxids.length ? { exclude_taxids: excludeTaxids } : {}),
        ...(restrict ? { annotation_ids: listIds } : {}),
      },
      transcript: "longest",
      max_genes: MAX_FASTA_GENES,
      buffer_bp: listSeq.action === "transcript" ? clampBufferBp(listSeq.bufferBp) : 0,
      include_exon_coords: Boolean(listSeq.includeExonCoords),
    }
  }, [names, pipeline, listTotal, listFiltered, listIds, includeTaxids, excludeTaxids, listSeq])

  const listEstimate = useQuery({
    queryKey: ["genes-list-fasta-size", listBody && { ...listBody, action: "cds", buffer_bp: 0, include_exon_coords: false }],
    enabled: open && listBody != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload(listBody!, { signal }),
  })

  const selBody = useMemo(
    () => buildSequencesBody(pins, resolved, selSeq),
    [pins, resolved, selSeq],
  )
  const selEstimate = useQuery({
    queryKey: ["genes-selection-fasta-size", selBody && { ...selBody, action: "cds", buffer_bp: 0, include_exon_coords: false }],
    enabled: open && selBody != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload(selBody!, { signal }),
  })

  const quota = useQuery({
    queryKey: ["genes-download-quota", job.phase],
    enabled: open,
    staleTime: 30 * 1000,
    retry: false,
    queryFn: ({ signal }) => getDownloadQuota({ signal }),
  })
  const quotaLow = quota.data?.remaining != null && quota.data.remaining <= 2

  const busy = job.phase === "active"
  const jobView = describeJob(job)

  const figureGroup = (
    <Group key="figure" title="Overview" current={view === "taxonomy"}>
      <Item
        title="Matrix as shown"
        hint={heatmap ? "Clades × genes with the pinned summary rows" : "Open the Overview in the Presence lens to export it"}
      >
        {heatmap ? (
          <div className="flex flex-wrap gap-1.5">
            {heatmap.formats.map((f) => (
              <Button
                key={f}
                type="button"
                size="sm"
                variant="outline"
                className="h-8"
                disabled={heatmap.busy || heatmap.disabled}
                onClick={() => {
                  void heatmap.run(f)
                  setOpen(false)
                }}
              >
                {heatmap.labels?.[f] ?? f.toUpperCase()}
              </Button>
            ))}
          </div>
        ) : view !== "taxonomy" ? (
          <Button type="button" size="sm" variant="ghost" className="h-8 px-2" onClick={() => { onViewChange("taxonomy"); setOpen(false) }}>
            Go to the Overview
          </Button>
        ) : null}
      </Item>
    </Group>
  )

  const listGroup = (
    <Group key="list" title="Annotations" current={view === "annotations"}>
      <Item
        title="Annotation list"
        hint={
          pipeline
            ? `${listTotal.toLocaleString()} annotation${listTotal === 1 ? "" : "s"}${listFiltered ? ", filters applied" : ""}${listTotal > GENES_TSV_DOWNLOAD_CAP ? `; the first ${GENES_TSV_DOWNLOAD_CAP.toLocaleString()}` : ""} · which names each one has`
            : "Which names each annotation has"
        }
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5"
          disabled={!pipeline || !adapter || listTotal === 0}
          onClick={() => {
            if (pipeline && adapter) {
              downloadAnnotationsTsv(
                pipeline,
                adapter,
                tsvCommentHeader({
                  what: `annotation list${listFiltered ? ", filters applied" : ""}`,
                  names,
                  includeTaxids,
                  excludeTaxids,
                  dataVersion: adapter.hits.data_version,
                }),
              )
            }
            setOpen(false)
          }}
        >
          <Download className="h-3.5 w-3.5" /> TSV
        </Button>
        <CopyApi
          disabled={!names.length}
          text={() => `curl -sS '${hitsTsvUrl(names, includeTaxids, excludeTaxids)}'`}
          hint="Every annotation in scope; the page's list filters are not part of the API request"
        />
      </Item>
      <Item title="Gene coordinates" hint="One row per gene: seqid, start, end, strand and a GFF slice link">
        {names.length ? <GenesLociExport plan={lociPlan} onDone={() => setOpen(false)} /> : null}
        <CopyApi
          disabled={!names.length}
          text={() =>
            lociPlan.params.annotation_ids?.length
              ? curlPost("/loci", { ...lociPlan.params, format: "tsv" })
              : `curl -sS '${lociExportUrl(lociPlan.params, "tsv")}'`
          }
        />
      </Item>
      <Item
        title="Sequences for the list"
        hint="Every matched gene of the listed annotations, longest transcript each"
      >
        <SequenceOptions value={listSeq} onChange={setListSeq} idPrefix="list-seq" />
        <div className="rounded-md bg-muted/40 px-2.5 py-2 text-xs">
          {listEstimate.isFetching ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Counting genes…
            </span>
          ) : listEstimate.error ? (
            <span className="text-destructive">{xrefsErrorMessage(listEstimate.error)}</span>
          ) : listEstimate.data ? (
            listEstimate.data.over_limit ? (
              <span>
                <span className="font-medium tabular-nums">{listEstimate.data.n_genes_at_least.toLocaleString()}+</span> genes; one
                download takes at most {MAX_FASTA_GENES.toLocaleString()}. Narrow the list first.
              </span>
            ) : (
              <span>
                <span className="font-medium tabular-nums">{(listEstimate.data.n_genes ?? 0).toLocaleString()}</span> genes
                {listEstimate.data.cached ? " · already prepared" : ""}
              </span>
            )
          ) : (
            <span className="text-muted-foreground">Open the list to size it.</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {listEstimate.data?.over_limit ? (
            <Button type="button" size="sm" variant="outline" className="h-8" onClick={onKeepBestPerSpecies}>
              Keep best per species
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5"
              disabled={!listBody || busy || !listEstimate.data || listEstimate.data.n_genes === 0}
              onClick={() => listBody && void startDownload(listBody)}
            >
              <Download className="h-3.5 w-3.5" /> Download FASTA
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 px-2"
            disabled={!listBody}
            onClick={() => listBody && void copyText(curlFor({ ...listBody, max_genes: undefined }), "API request")}
          >
            <Copy className="h-3.5 w-3.5" /> Copy API request
          </Button>
        </div>
      </Item>
    </Group>
  )

  const selectionGroup = (
    <Group key="selection" title="Selection" current={view === "compare"}>
      {pins.length ? (
        <Item
          title="Sequences of the selected models"
          hint={`${pins.length} gene model${pins.length === 1 ? "" : "s"}, the transcript drawn in Selection for each`}
        >
          <SequenceOptions value={selSeq} onChange={setSelSeq} idPrefix="sel-seq" />
          <p className="text-xs text-muted-foreground">
            {selEstimate.isFetching
              ? "Counting sequences…"
              : selEstimate.data
                ? `${(selEstimate.data.n_genes ?? selEstimate.data.n_genes_at_least).toLocaleString()} sequence${(selEstimate.data.n_genes ?? 0) === 1 ? "" : "s"}${selEstimate.data.cached ? " · already prepared" : ""}`
                : selEstimate.error
                  ? xrefsErrorMessage(selEstimate.error)
                  : null}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5"
              disabled={!selBody || busy}
              onClick={() => selBody && void startDownload(selBody)}
            >
              <Download className="h-3.5 w-3.5" /> Download FASTA
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 gap-1.5 px-2"
              disabled={!selBody}
              onClick={() => selBody && void copyText(curlFor(selBody), "API request")}
            >
              <Copy className="h-3.5 w-3.5" /> Copy API request
            </Button>
          </div>
        </Item>
      ) : (
        <p className="text-xs text-muted-foreground">
          Nothing selected yet. Tick genes in Annotations to compare and download them.
        </p>
      )}
    </Group>
  )

  const groups =
    view === "compare"
      ? [selectionGroup, listGroup, figureGroup]
      : view === "annotations"
        ? [listGroup, selectionGroup, figureGroup]
        : [figureGroup, listGroup, selectionGroup]

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={view === "compare" && pins.length ? "default" : "outline"}
          className={cn(
            "relative h-9 shrink-0 gap-1.5 overflow-hidden rounded-md px-3",
            job.phase === "error" && "border-destructive/60 text-destructive hover:text-destructive",
            className,
          )}
          disabled={!adapter}
          aria-label={job.phase === "idle" ? LEVEL_LABEL[view] : `${LEVEL_LABEL[view]}: ${jobView.label}`}
        >
          {busy && jobView.percent != null ? (
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 bg-primary/20 transition-[width] duration-500"
              style={{ width: `${jobView.percent}%` }}
            />
          ) : null}
          <span className="relative inline-flex items-center gap-1.5">
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : job.phase === "done" ? (
              <Check className="h-3.5 w-3.5" />
            ) : job.phase === "error" ? (
              <AlertCircle className="h-3.5 w-3.5" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{job.phase === "idle" ? LEVEL_LABEL[view] : jobView.label}</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
          </span>
          <span className="sr-only" role="status" aria-live="polite">
            {job.phase === "idle" ? "" : `${jobView.label}. ${jobView.detail}`}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(80vh,40rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto p-3">
        {job.phase !== "idle" ? (
          <div className="mb-3 border-b border-border/60 pb-3">
            <JobPanel job={job} onCancel={cancelDownload} onDismiss={dismissDownload} />
          </div>
        ) : null}
        <div className="divide-y divide-border/60">{groups}</div>
        {quotaLow ? (
          <p className="mt-3 border-t border-border/60 pt-2 text-xs text-muted-foreground">
            {quota.data!.remaining === 0
              ? "No FASTA downloads left today from this address."
              : `${quota.data!.remaining} FASTA download${quota.data!.remaining === 1 ? "" : "s"} left today.`}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

