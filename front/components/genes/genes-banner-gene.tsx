"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown, ChevronUp, Download, ExternalLink } from "lucide-react"

import { GenesGeneXrefs } from "@/components/genes/genes-gene-xrefs"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesTranscriptStack } from "@/components/genes/genes-transcript-stack"
import { Checkbox } from "@/components/ui/checkbox"
import { annotationGffSliceUrl, streamAnnotationGff } from "@/lib/api/annotations"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import { cleanProse } from "@/lib/genes/banner-genes"
import { useGenesNotice } from "@/lib/genes/notice"
import { formatBp, formatLocus, locusLength } from "@/lib/genes/format"
import { geneCategoryOf } from "@/lib/genes/gene-category"
import { parseGff, transcriptSpan } from "@/lib/genes/gff"
import { genomeBrowserHref } from "@/lib/genome-browser-link"
import { HIT_AREA } from "@/lib/genes/hit-area"

/** Transcripts drawn at first, longest first; "Show more" adds a step at a time. */
const TX_FIRST = 5
const TX_STEP = 10

/** The two row icons: out of sight until the row is hovered or focused (always on touch). */
const MORE_LINK =
  "inline-flex min-h-8 items-center text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

interface GenesBannerGeneProps {
  annotationId: string
  /** The annotation's assembly: the genome browser opens on it. */
  assemblyAccession: string | null
  gene: AnnotationGeneRow
  /** The name as searched, when it differs from the gene's own symbol (an alias). */
  searchedAs: string | null
  /** This gene is in Compare (on its own or through its annotation). */
  inCompare: boolean
  onToggleCompare: () => void
  /** Opened: the pane keeps one gene open at a time. */
  open: boolean
  onToggleOpen: () => void
}

/**
 * One searched gene in one annotation: its name, type, length and locus, and, opened, its
 * transcripts.
 */
export function GenesBannerGene({
  annotationId,
  assemblyAccession,
  gene,
  searchedAs,
  inCompare,
  onToggleCompare,
  open,
  onToggleOpen,
}: GenesBannerGeneProps) {
  const [view, setView] = useState<"transcripts" | "xrefs">("transcripts")
  // True lengths first; the transcripts can be compacted.
  const [compress, setCompress] = useState(false)
  const [shown, setShown] = useState(TX_FIRST)
  const name = gene.primary_name || `Gene ${gene.local_id}`
  const description = cleanProse(gene.prose)

  // The model is read only when the row opens: the list itself costs one request.
  const gff = useQuery({
    queryKey: ["genes-gff", annotationId, gene.seqid, gene.start, gene.end],
    enabled: open && Boolean(gene.seqid),
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const response = await streamAnnotationGff(
        annotationId,
        { region: gene.seqid, start: Math.max(0, gene.start - 1), end: gene.end + 1 },
        { signal },
      )
      if (!response.ok) throw new Error(`GFF request failed (${response.status})`)
      return response.text()
    },
  })
  const model = useMemo(
    () => (gff.data ? parseGff(gff.data, { start: gene.start, end: gene.end }, gene.source_gene_id) : null),
    [gff.data, gene.start, gene.end, gene.source_gene_id],
  )

  const category = geneCategoryOf({
    feature_type: gene.feature_type,
    biotype: gene.biotype,
    hasCds: model?.transcripts.some((t) => t.cds.length > 0),
  })
  const count = model?.transcripts.length ?? null
  // Every transcript, the longest first; the stack draws as many as "Show more" has asked for.
  const sorted = useMemo(() => (model ? [...model.transcripts].sort((a, b) => transcriptSpan(b) - transcriptSpan(a)) : []), [model])

  const [downloading, setDownloading] = useState(false)
  const downloadGff = async () => {
    if (!gene.seqid || downloading) return
    useGenesNotice.getState().dismiss()
    setDownloading(true)
    try {
      const url = annotationGffSliceUrl(annotationId, { seqid: gene.seqid, start: gene.start, end: gene.end })
      const res = await fetch(url, { headers: { Accept: "text/plain" } })
      if (!res.ok) throw new Error(String(res.status))
      const href = URL.createObjectURL(await res.blob())
      const a = document.createElement("a")
      a.href = href
      a.download = `${name}_${gene.seqid}_${gene.start}-${gene.end}.gff3`
      a.click()
      URL.revokeObjectURL(href)
    } catch {
      useGenesNotice.getState().notify(`Could not download the GFF3 of ${name}. Try again.`)
    } finally {
      setDownloading(false)
    }
  }

  const browserHref =
    assemblyAccession && gene.seqid
      ? genomeBrowserHref({ accession: assemblyAccession, annotationId, locus: { seqid: gene.seqid, start: gene.start, end: gene.end } })
      : null

  return (
    <li className="border-b border-border/60 last:border-b-0">
      <div className="group/gene relative flex items-center gap-2.5 py-2.5 pr-1">
        <Checkbox
          className={HIT_AREA}
          checked={inCompare}
          onCheckedChange={onToggleCompare}
          aria-label={`${inCompare ? "Take" : "Add"} ${name} ${inCompare ? "out of" : "to"} the comparison`}
          title={inCompare ? "In compare: untick to take it out" : "Add this gene to the comparison"}
        />
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} transcripts of ${name}`}
          onClick={onToggleOpen}
          className="-my-1 flex min-h-8 min-w-0 flex-1 items-start gap-2 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-baseline gap-x-2">
              <span className="min-w-14 shrink-0 font-mono text-[13px] font-semibold">{name}</span>
              {searchedAs ? (
                <span className="shrink-0 text-xs italic text-muted-foreground" title="Found by an alias, not its symbol">
                  searched as {searchedAs}
                </span>
              ) : null}
              {description ? (
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={gene.prose ?? undefined}>
                  {description}
                </span>
              ) : null}
              <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{formatBp(locusLength(gene.start, gene.end))}</span>
            </span>
          </span>
          {open ? (
            <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
        </button>
      </div>

      {open ? (
        <div className="pb-3 pl-7 pr-1">
          <p className="mb-2 break-words font-mono text-[11px] tabular-nums text-muted-foreground">
            {/* Protein coding is the usual case; only another type is worth a word. */}
            {gene.biotype && gene.biotype !== "protein_coding" ? `${gene.biotype.replace(/_/g, " ")} · ` : ""}
            {formatLocus(gene.seqid, gene.start, gene.end, gene.strand)}
          </p>
          <div className="mb-3 flex flex-wrap gap-x-5 text-xs">
            {browserHref ? (
              <Link href={browserHref} target="_blank" rel="noopener" className="inline-flex min-h-8 items-center gap-1 text-primary hover:underline">
                Genome browser
                <ExternalLink className="h-3 w-3" aria-hidden />
              </Link>
            ) : null}
            <button type="button" disabled={downloading || !gene.seqid} onClick={() => void downloadGff()} className="inline-flex min-h-8 items-center gap-1 text-primary hover:underline disabled:opacity-50">
              {downloading ? "Downloading…" : "GFF3"}
              {downloading ? null : <Download className="h-3 w-3" aria-hidden />}
            </button>
            <button type="button" onClick={() => setView(view === "xrefs" ? "transcripts" : "xrefs")} className="min-h-8 text-primary hover:underline">
              {view === "xrefs" ? "Transcripts" : "Cross-references"}
            </button>
          </div>

          {view === "xrefs" ? <GenesGeneXrefs annotationId={annotationId} localId={gene.local_id} /> : null}
          {view === "transcripts" ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs tabular-nums text-muted-foreground">
                  Transcripts
                  {count != null ? <span className="ml-1.5 opacity-80">{count > shown ? `${shown} of ${count.toLocaleString()}` : count.toLocaleString()}</span> : null}
                </p>
                <GenesSegmentedControl
                  label="Introns"
                  size="sm"
                  value={compress ? "compressed" : "true"}
                  onChange={(v) => setCompress(v === "compressed")}
                  options={[
                    { id: "compressed", label: "Compact" },
                    { id: "true", label: "True length" },
                  ]}
                />
              </div>
          {!gene.seqid ? <p className="text-xs text-muted-foreground">No sequence id for this gene.</p> : null}
          {gene.seqid && gff.isLoading ? (
            <div className="space-y-1.5" role="status" aria-label="Loading transcripts">
              {[0, 1].map((i) => (
                <div key={i} className="h-9 rounded bg-muted/60 motion-safe:animate-pulse" />
              ))}
            </div>
          ) : null}
          {gff.error ? (
            <p className="text-xs text-destructive">
              Could not load the gene model.{" "}
              <button type="button" className="underline underline-offset-2" onClick={() => void gff.refetch()}>
                Retry
              </button>
            </p>
          ) : null}
          {sorted.length ? (
            <>
              <GenesTranscriptStack transcripts={sorted.slice(0, shown)} category={category} compressIntrons={compress} />
              {count != null && count > TX_FIRST ? (
                <div className="mt-2 flex items-center gap-3 text-xs">
                  {count > shown ? (
                    <button type="button" className={MORE_LINK} onClick={() => setShown((n) => n + TX_STEP)}>
                      {`${Math.min(TX_STEP, count - shown)} more`}
                    </button>
                  ) : null}
                  {shown > TX_FIRST ? (
                    <button type="button" className={MORE_LINK} onClick={() => setShown(TX_FIRST)}>
                      Fewer
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
          {gene.seqid && gff.data && !model && !gff.isLoading ? (
            <p className="text-xs text-muted-foreground">No transcripts in this window.</p>
          ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
