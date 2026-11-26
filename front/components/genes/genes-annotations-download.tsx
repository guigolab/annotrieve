"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Copy, Download, Loader2 } from "lucide-react"

import {
  copyText,
  CopyApi,
  curlFor,
  curlPost,
  FastaJobPanel,
  hitsTsvUrl,
  MAX_FASTA_GENES,
  SequenceOptions,
  useFastaQuotaNote,
} from "@/components/genes/genes-download-parts"
import { GenesLociExport } from "@/components/genes/genes-loci-export"
import { DownloadItem, GenesDownloadButton } from "@/components/genes/genes-view-actions"
import { Button } from "@/components/ui/button"
import { estimateDownload, lociExportUrl, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { DownloadBody } from "@/lib/api/xrefs-types"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { downloadAnnotationsTsv } from "@/lib/genes/annotations-export"
import { useDownloadJob } from "@/lib/genes/download-job"
import { LOCI_MAX_ANNOTATION_IDS, planLociExport } from "@/lib/genes/loci-export"
import { clampBufferBp, type SequencesDownloadParams } from "@/lib/genes/sequences-download"
import { tsvCommentHeader } from "@/lib/genes/tsv-header"
import { GENES_TSV_DOWNLOAD_CAP } from "@/lib/genes/ui"

interface GenesAnnotationsDownloadProps {
  adapter: GenesHitsAdapter | null
  /** The annotations list for the current filters. */
  pipeline: AnnotationsPipelineResult | null
  activeTerms: ResolvedTerm[]
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Annotations matching the active genes in scope, before the list filters. */
  scopeTotal: number
  /** One-click narrowing when the list is too big for one FASTA. */
  onKeepBestPerSpecies: () => void
}

/** "Download list": the annotation list, its genes' coordinates and their sequences. */
export function GenesAnnotationsDownload({
  adapter,
  pipeline,
  activeTerms,
  includeTaxids,
  excludeTaxids,
  scopeTotal,
  onKeepBestPerSpecies,
}: GenesAnnotationsDownloadProps) {
  const [open, setOpen] = useState(false)
  const busy = useDownloadJob((s) => s.job.phase === "active")
  const startDownload = useDownloadJob((s) => s.start)
  const [seq, setSeq] = useState<SequencesDownloadParams>({ action: "cds" })
  const quotaNote = useFastaQuotaNote(open)

  const listIds = useMemo(() => (pipeline?.annotations ?? []).map((a) => a.row.annotationId), [pipeline])
  const names = useMemo(() => activeTerms.map((t) => t.id), [activeTerms])
  const lociPlan = useMemo(
    () => planLociExport({ names, includeTaxids, excludeTaxids, visibleIds: listIds, scopeTotal }),
    [names, includeTaxids, excludeTaxids, listIds, scopeTotal],
  )
  const listTotal = pipeline?.annotations.length ?? 0
  const filtered = pipeline ? listTotal < scopeTotal : false

  const body = useMemo((): DownloadBody | null => {
    if (!names.length || !pipeline || !listTotal) return null
    const restrict = filtered && listIds.length <= LOCI_MAX_ANNOTATION_IDS
    return {
      action: seq.action,
      query: {
        names,
        ...(includeTaxids.length ? { include_taxids: includeTaxids } : {}),
        ...(excludeTaxids.length ? { exclude_taxids: excludeTaxids } : {}),
        ...(restrict ? { annotation_ids: listIds } : {}),
      },
      transcript: "longest",
      max_genes: MAX_FASTA_GENES,
      buffer_bp: seq.action === "transcript" ? clampBufferBp(seq.bufferBp) : 0,
      include_exon_coords: Boolean(seq.includeExonCoords),
    }
  }, [names, pipeline, listTotal, filtered, listIds, includeTaxids, excludeTaxids, seq])

  const estimate = useQuery({
    queryKey: ["genes-list-fasta-size", body && { ...body, action: "cds", buffer_bp: 0, include_exon_coords: false }],
    enabled: open && body != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload(body!, { signal }),
  })

  const listLine = `${listTotal.toLocaleString()} annotation${listTotal === 1 ? "" : "s"}${filtered ? `, the list filters applied (of ${scopeTotal.toLocaleString()})` : ""}`

  return (
    <GenesDownloadButton
      label="Download list"
      context={pipeline ? `The list as filtered now: ${listLine}.` : undefined}
      disabled={!adapter}
      open={open}
      onOpenChange={setOpen}
      jobPanel={<FastaJobPanel />}
      footer={quotaNote}
    >
      <DownloadItem
        title="Annotation list (TSV)"
        what={`One row per annotation: organism, assembly, source, release and which of your genes it has${listTotal > GENES_TSV_DOWNLOAD_CAP ? `; the first ${GENES_TSV_DOWNLOAD_CAP.toLocaleString()} rows` : ""}.`}
      >
        <div className="flex flex-wrap gap-1.5">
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
                    what: `annotation list${filtered ? ", filters applied" : ""}`,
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
        </div>
      </DownloadItem>
      <DownloadItem
        title="Gene coordinates (TSV)"
        what="One row per matched gene of these annotations: seqid, start, end, strand and a GFF slice link."
      >
        {names.length ? <GenesLociExport plan={lociPlan} onDone={() => setOpen(false)} /> : null}
        <CopyApi
          disabled={!names.length}
          text={() =>
            lociPlan.params.annotation_ids?.length
              ? curlPost("/loci", { ...lociPlan.params, format: "tsv" })
              : `curl -sS '${lociExportUrl(lociPlan.params, "tsv")}'`
          }
        />
      </DownloadItem>
      <DownloadItem
        title="Sequences (FASTA)"
        what={`Every matched gene of these annotations, longest transcript each; at most ${MAX_FASTA_GENES.toLocaleString()} genes per download.`}
      >
        <SequenceOptions value={seq} onChange={setSeq} idPrefix="list-seq" />
        <div className="rounded-md bg-muted/40 px-2.5 py-2 text-xs">
          {estimate.isFetching ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Counting genes…
            </span>
          ) : estimate.error ? (
            <span className="text-destructive">{xrefsErrorMessage(estimate.error)}</span>
          ) : estimate.data ? (
            estimate.data.over_limit ? (
              <span>
                <span className="font-medium tabular-nums">{estimate.data.n_genes_at_least.toLocaleString()}+</span> genes; one
                download takes at most {MAX_FASTA_GENES.toLocaleString()}. Narrow the list first.
              </span>
            ) : (
              <span>
                <span className="font-medium tabular-nums">{(estimate.data.n_genes ?? 0).toLocaleString()}</span> genes
                {estimate.data.cached ? " · already prepared" : ""}
              </span>
            )
          ) : (
            <span className="text-muted-foreground">No genes to download.</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {estimate.data?.over_limit ? (
            <Button type="button" size="sm" variant="outline" className="h-8" onClick={onKeepBestPerSpecies}>
              Keep best per species
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5"
              disabled={!body || busy || !estimate.data || estimate.data.n_genes === 0}
              onClick={() => body && void startDownload(body)}
            >
              <Download className="h-3.5 w-3.5" /> Download FASTA
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 px-2"
            disabled={!body}
            onClick={() => body && void copyText(curlFor({ ...body, max_genes: undefined }), "API request")}
          >
            <Copy className="h-3.5 w-3.5" /> Copy API request
          </Button>
        </div>
      </DownloadItem>
    </GenesDownloadButton>
  )
}
