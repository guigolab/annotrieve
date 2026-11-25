"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  HelpCircle,
  Loader2,
  Pin,
  X,
} from "lucide-react"

import { GenesGeneBrowser } from "@/components/genes/genes-gene-browser"
import { GenesGeneXrefs } from "@/components/genes/genes-gene-xrefs"
import { GenesMatchChips } from "@/components/genes/genes-match-chips"
import { Button } from "@/components/ui/button"
import {
  annotationGffSliceUrl,
  streamAnnotationGff,
} from "@/lib/api/annotations"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import {
  geneCategoryOf,
  GENE_CATEGORY_STYLE,
} from "@/lib/genes/gene-category"
import { parseGff } from "@/lib/genes/gff"
import { formatBp, formatLocus, formatTick, locusLength } from "@/lib/genes/format"
import { cn } from "@/lib/utils"

/** Transcripts drawn before "Show all". */
const TX_PREVIEW = 2

interface GenesGeneDetailProps {
  annotationId: string
  gene: AnnotationGeneRow
  pinned?: boolean
  onTogglePin?: () => void
  /** Shows a close button in the header (the card is a hover preview). */
  onClose?: () => void
}

export function GenesGeneDetail({
  annotationId,
  gene,
  pinned,
  onTogglePin,
  onClose,
}: GenesGeneDetailProps) {
  const [xrefsOpen, setXrefsOpen] = useState(false)
  const [showAllTx, setShowAllTx] = useState(false)
  const [xrefTotal, setXrefTotal] = useState<number | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [copied, setCopied] = useState<"locus" | "gene" | null>(null)

  const gffQuery = useQuery({
    queryKey: ["genes-gff", annotationId, gene.seqid, gene.start, gene.end],
    enabled: Boolean(gene.seqid),
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const response = await streamAnnotationGff(
        annotationId,
        {
          region: gene.seqid,
          start: Math.max(0, gene.start - 1),
          end: gene.end + 1,
        },
        { signal },
      )
      if (!response.ok) {
        throw new Error(`GFF request failed (${response.status})`)
      }
      return response.text()
    },
  })

  const gffText = gffQuery.data
  const gffModel = useMemo(
    () =>
      gffText
        ? parseGff(
            gffText,
            { start: gene.start, end: gene.end },
            gene.source_gene_id,
          )
        : null,
    [gffText, gene.start, gene.end, gene.source_gene_id],
  )

  const length = locusLength(gene.start, gene.end)
  const locus = formatLocus(gene.seqid, gene.start, gene.end, gene.strand)
  const geneName = gene.primary_name || `Gene ${gene.local_id}`
  const spanLabel =
    gene.seqid
      ? `${formatTick(gene.start, length)}–${formatTick(gene.end, length)}`
      : null
  const transcriptCount = gffModel?.transcripts.length ?? null
  const category = geneCategoryOf({
    feature_type: gene.feature_type,
    biotype: gene.biotype,
    hasCds: gffModel?.transcripts.some((t) => t.cds.length > 0),
  })
  const catStyle = GENE_CATEGORY_STYLE[category]
  const hasLocus = Boolean(gene.seqid)
  const strand =
    gene.strand === "+" || gene.strand === "-" ? gene.strand : "·"
  // Ensembl descriptions carry a "[Source:HGNC Symbol;Acc:…]" tail that only adds noise here.
  const description = gene.prose
    ? gene.prose.replace(/\s*\[Source:.*$/i, "").trim()
    : ""
  // A plain exact hit (query = symbol) says nothing new; show chips for aliases or several keys.
  const showMatches = Boolean(
    gene.matches &&
      (gene.matches.length > 1 ||
        gene.matches.some(
          (m) =>
            m.ns === "alias" || m.input.toLowerCase() !== m.name.toLowerCase(),
        )),
  )
  const sliceUrl = gene.seqid
    ? annotationGffSliceUrl(annotationId, {
        seqid: gene.seqid,
        start: gene.start,
        end: gene.end,
      })
    : null

  const copy = async (kind: "locus" | "gene", text: string) => {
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

  const iconBtn = "h-7 w-7 shrink-0"
  const strandMark = strand === "·" ? "?" : strand === "-" ? "−" : strand

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <header className="space-y-1 px-3 pb-2 pt-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="min-w-0 truncate text-base font-semibold leading-tight">
            {geneName}
          </h3>
          <span
            className={cn(
              "shrink-0 rounded px-1.5 py-0.5 text-xs font-medium leading-none",
              catStyle.textClass,
              catStyle.bgClass,
            )}
          >
            {catStyle.label}
          </span>
          <span className="ml-auto flex shrink-0 items-center">
            {onTogglePin ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  iconBtn,
                  pinned ? "text-primary" : "text-muted-foreground",
                )}
                disabled={!hasLocus && !pinned}
                aria-label={
                  pinned
                    ? `Unpin ${geneName}`
                    : hasLocus
                      ? `Pin ${geneName} for transcript compare`
                      : "Cannot pin gene without locus"
                }
                aria-pressed={Boolean(pinned)}
                title={
                  !hasLocus
                    ? "No genomic locus to pin"
                    : pinned
                      ? "Unpin"
                      : "Pin for transcript compare"
                }
                onClick={onTogglePin}
              >
                <Pin className={cn("h-3.5 w-3.5", pinned && "fill-current")} />
              </Button>
            ) : null}
            {onClose ? (
              // A hover card closes when the pointer leaves; the button is for touch.
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  iconBtn,
                  "hidden text-muted-foreground [@media(pointer:coarse)]:inline-flex",
                )}
                aria-label="Close gene details"
                onClick={onClose}
              >
                <X className="h-4 w-4" />
              </Button>
            ) : null}
          </span>
        </div>
        {description ? (
          <p
            className="truncate text-xs text-muted-foreground"
            title={gene.prose ?? undefined}
          >
            {description}
          </p>
        ) : null}
        {gene.seqid ? (
          <div className="flex min-w-0 items-center gap-1.5 text-xs">
            <span
              className="min-w-0 truncate font-mono tabular-nums text-foreground"
              title={`Genomic coordinates (seqid:start-end, 1-based) · ${formatBp(length)}`}
            >
              {gene.seqid}:{gene.start.toLocaleString("en-US")}-
              {gene.end.toLocaleString("en-US")}
            </span>
            <span className="shrink-0 text-muted-foreground" title="Strand">
              ({strandMark})
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-5 w-5 shrink-0"
              onClick={() => void copy("locus", locus)}
              aria-label="Copy coordinates"
              title="Copy coordinates"
            >
              {copied === "locus" ? (
                <Check className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </Button>
          {sliceUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto h-6 shrink-0 gap-1 px-1.5 text-xs"
              disabled={downloading}
              onClick={() => void downloadSlice()}
              title="Download the GFF lines of this gene"
            >
              {downloading ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              ) : (
                <Download className="h-3 w-3" aria-hidden />
              )}
              Download GFF
            </Button>
          ) : null}
          </div>
        ) : null}
        {showMatches && gene.matches ? (
          <GenesMatchChips matches={gene.matches} className="px-0" />
        ) : null}
      </header>

      <section className="space-y-1 border-t border-border/60 px-3 py-2">
        <header className="flex items-center gap-1.5 text-xs">
          <h4 className="font-medium text-foreground">Transcripts</h4>
          {transcriptCount != null ? (
            <span className="tabular-nums text-muted-foreground">
              · {transcriptCount.toLocaleString()}
            </span>
          ) : null}
          <span
            className="text-muted-foreground"
            title="Outlined box: exon · solid: CDS · hatched: UTR · line: intron"
          >
            <HelpCircle className="h-3 w-3" aria-label="Legend" />
          </span>
          {transcriptCount != null && transcriptCount > TX_PREVIEW ? (
            <button
              type="button"
              className="ml-auto rounded px-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              onClick={() => setShowAllTx((v) => !v)}
              aria-expanded={showAllTx}
            >
              {showAllTx ? "Show fewer" : `Show all ${transcriptCount}`}
            </button>
          ) : null}
        </header>

        {!gene.seqid && (
          <p className="text-xs text-muted-foreground">
            No sequence id for this gene.
          </p>
        )}
        {gene.seqid && gffQuery.isLoading && (
          // Reserve the height of two tracks so the card does not jump when the model lands.
          <div className="space-y-1.5" aria-label="Loading isoforms" role="status">
            {[0, 1].map((i) => (
              <div key={i} className="h-9 animate-pulse rounded bg-muted/60" />
            ))}
          </div>
        )}
        {gffQuery.error && (
          <p className="text-xs text-destructive">
            Could not load the gene model.
          </p>
        )}
        {gffModel && (
          <div
            className={cn(showAllTx && "max-h-48 overflow-y-auto overscroll-contain")}
          >
            <GenesGeneBrowser
              model={gffModel}
              geneCategory={category}
              initialVisible={TX_PREVIEW}
              showAll={showAllTx}
              compact
              noHover
            />
          </div>
        )}
        {gene.seqid && gffQuery.data && !gffModel && !gffQuery.isLoading && (
          <p className="text-xs text-muted-foreground">
            No transcripts in this window.
          </p>
        )}
      </section>

      <footer className="border-t border-border/60 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="flex h-7 w-full items-center gap-1 rounded px-1.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            onClick={() => setXrefsOpen((v) => !v)}
            aria-expanded={xrefsOpen}
          >
            Cross-references
            {xrefTotal != null && (
              <span className="font-normal tabular-nums text-muted-foreground">
                · {xrefTotal.toLocaleString()}
              </span>
            )}
            {xrefsOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </button>
        </div>
        {xrefsOpen && (
          <div className="max-h-28 overflow-y-auto pb-1.5 pr-1 pt-1">
            <GenesGeneXrefs
              annotationId={annotationId}
              localId={gene.local_id}
              enabled={xrefsOpen}
              onTotalChange={setXrefTotal}
            />
          </div>
        )}
      </footer>
    </div>
  )
}
