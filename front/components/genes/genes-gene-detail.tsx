"use client"

import { useMemo, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { Check, Copy, Download, HelpCircle, Loader2 } from "lucide-react"

import { GenesGeneBrowser } from "@/components/genes/genes-gene-browser"
import { GenesGeneXrefs } from "@/components/genes/genes-gene-xrefs"
import { GenesMatchChips } from "@/components/genes/genes-match-chips"
import { Button } from "@/components/ui/button"
import { annotationGffSliceUrl, streamAnnotationGff } from "@/lib/api/annotations"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import { geneCategoryOf } from "@/lib/genes/gene-category"
import { parseGff } from "@/lib/genes/gff"
import { formatLocus } from "@/lib/genes/format"
import { cn } from "@/lib/utils"

/** Transcripts drawn before "Show all". */
const TX_PREVIEW = 2

interface GenesGeneDetailProps {
  annotationId: string
  gene: AnnotationGeneRow
  /** Buttons that sit with the gene's own actions (sequences…). */
  actions?: ReactNode
}

/** A section of the detail: a small heading with its count and, to the right, what acts on it. */
function Section({ title, count, aside, children }: { title: string; count?: number | null; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <header className="flex items-center gap-1.5 text-xs">
        <h6 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h6>
        {count != null ? <span className="tabular-nums text-muted-foreground">· {count.toLocaleString()}</span> : null}
        {aside ? <span className="ml-auto flex items-center gap-1.5">{aside}</span> : null}
      </header>
      {children}
    </section>
  )
}

/**
 * What a gene's card does not say: its model, its identifiers and what to do with it.
 * Name, type, length and locus live on the card above and are not repeated here.
 */
export function GenesGeneDetail({ annotationId, gene, actions }: GenesGeneDetailProps) {
  const [showAllTx, setShowAllTx] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [copied, setCopied] = useState<"locus" | "id" | null>(null)

  const gffQuery = useQuery({
    queryKey: ["genes-gff", annotationId, gene.seqid, gene.start, gene.end],
    enabled: Boolean(gene.seqid),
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

  const gffText = gffQuery.data
  const gffModel = useMemo(
    () => (gffText ? parseGff(gffText, { start: gene.start, end: gene.end }, gene.source_gene_id) : null),
    [gffText, gene.start, gene.end, gene.source_gene_id],
  )

  const geneName = gene.primary_name || `Gene ${gene.local_id}`
  const transcriptCount = gffModel?.transcripts.length ?? null
  const category = geneCategoryOf({
    feature_type: gene.feature_type,
    biotype: gene.biotype,
    hasCds: gffModel?.transcripts.some((t) => t.cds.length > 0),
  })
  const locus = formatLocus(gene.seqid, gene.start, gene.end, gene.strand)
  const sliceUrl = gene.seqid ? annotationGffSliceUrl(annotationId, { seqid: gene.seqid, start: gene.start, end: gene.end }) : null
  // A plain exact hit (query = symbol) says nothing new; chips show for aliases or several keys.
  const showMatches = Boolean(
    gene.matches &&
      (gene.matches.length > 1 || gene.matches.some((m) => m.ns === "alias" || m.input.toLowerCase() !== m.name.toLowerCase())),
  )

  const copy = async (kind: "locus" | "id", text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 1200)
    } catch {
      /* ignore */
    }
  }

  const downloadSlice = async () => {
    if (!sliceUrl || !gene.seqid || downloading) return
    setDownloading(true)
    try {
      const res = await fetch(sliceUrl, { headers: { Accept: "text/plain" } })
      if (!res.ok) throw new Error(String(res.status))
      const href = URL.createObjectURL(await res.blob())
      const a = document.createElement("a")
      a.href = href
      a.download = `${geneName}_${gene.seqid}_${gene.start}-${gene.end}.gff3`
      a.click()
      URL.revokeObjectURL(href)
    } catch {
      toast.error("Could not download the GFF slice")
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-5 border-t border-border/50 px-4 pb-4 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        {gene.seqid ? (
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => void copy("locus", locus)} title={`Copy ${locus}`}>
            {copied === "locus" ? <Check className="h-3.5 w-3.5 text-primary" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
            Copy locus
          </Button>
        ) : null}
        {sliceUrl ? (
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" disabled={downloading} onClick={() => void downloadSlice()} title="Download the GFF lines of this gene">
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />}
            GFF
          </Button>
        ) : null}
        {actions}
        {gene.source_gene_id ? (
          <button
            type="button"
            onClick={() => void copy("id", gene.source_gene_id!)}
            title="Copy the gene ID from the annotation file"
            className="ml-auto inline-flex max-w-full items-center gap-1.5 rounded px-1 font-mono text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="truncate">{gene.source_gene_id}</span>
            {copied === "id" ? <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden /> : <Copy className="h-3 w-3 shrink-0" aria-hidden />}
          </button>
        ) : null}
      </div>

      {showMatches && gene.matches ? <GenesMatchChips matches={gene.matches} className="px-0" /> : null}

      <Section
        title="Transcripts"
        count={transcriptCount}
        aside={
          <>
            <span title="Outlined box: exon · solid: CDS · hatched: UTR · line: intron" className="text-muted-foreground">
              <HelpCircle className="h-3 w-3" aria-label="Legend" />
            </span>
            {transcriptCount != null && transcriptCount > TX_PREVIEW ? (
              <button
                type="button"
                className="rounded px-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                onClick={() => setShowAllTx((v) => !v)}
                aria-expanded={showAllTx}
              >
                {showAllTx ? "Show fewer" : `Show all ${transcriptCount}`}
              </button>
            ) : null}
          </>
        }
      >
        {!gene.seqid ? <p className="text-xs text-muted-foreground">No sequence id for this gene.</p> : null}
        {gene.seqid && gffQuery.isLoading ? (
          // The height of two tracks, so the card does not jump when the model lands.
          <div className="space-y-1.5" aria-label="Loading isoforms" role="status">
            {[0, 1].map((i) => (
              <div key={i} className="h-9 rounded bg-muted/60 motion-safe:animate-pulse" />
            ))}
          </div>
        ) : null}
        {gffQuery.error ? <p className="text-xs text-destructive">Could not load the gene model.</p> : null}
        {gffModel ? (
          <div className={cn(showAllTx && "max-h-64 overflow-y-auto overscroll-contain")}>
            <GenesGeneBrowser model={gffModel} geneCategory={category} initialVisible={TX_PREVIEW} showAll={showAllTx} compact noHover />
          </div>
        ) : null}
        {gene.seqid && gffQuery.data && !gffModel && !gffQuery.isLoading ? (
          <p className="text-xs text-muted-foreground">No transcripts in this window.</p>
        ) : null}
      </Section>

      <Section title="Cross-references">
        <GenesGeneXrefs annotationId={annotationId} localId={gene.local_id} />
      </Section>
    </div>
  )
}
