"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Check, ChevronDown, ChevronUp, Code, Layers, Link2, Plus, Workflow, type LucideIcon } from "lucide-react"

import { GenesGeneBrowser } from "@/components/genes/genes-gene-browser"
import { GenesGeneXrefs } from "@/components/genes/genes-gene-xrefs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { streamAnnotationGff } from "@/lib/api/annotations"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import { cleanProse } from "@/lib/genes/banner-genes"
import { formatBp, formatLocus, locusLength } from "@/lib/genes/format"
import { geneCategoryOf, GENE_CATEGORY_STYLE, type GeneCategory } from "@/lib/genes/gene-category"
import { parseGff } from "@/lib/genes/gff"
import { cn } from "@/lib/utils"

const CATEGORY_ICON: Record<GeneCategory, LucideIcon> = { coding: Code, non_coding: Layers, pseudogene: Workflow }

interface GenesBannerGeneProps {
  annotationId: string
  gene: AnnotationGeneRow
  /** The name as searched, when it differs from the gene's own symbol (an alias). */
  searchedAs: string | null
  /** This gene is in Compare (on its own or through its annotation). */
  inCompare: boolean
  onToggleCompare: () => void
}

/**
 * One searched gene in one annotation: its name, type, length and locus, and, opened, its
 * transcripts.
 */
export function GenesBannerGene({ annotationId, gene, searchedAs, inCompare, onToggleCompare }: GenesBannerGeneProps) {
  const [open, setOpen] = useState(false)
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
  const style = GENE_CATEGORY_STYLE[category]
  const Icon = CATEGORY_ICON[category]
  const count = model?.transcripts.length ?? null

  return (
    <li className={cn("rounded-lg border-2 transition-colors", style.borderClass)}>
      <div className="flex items-center gap-1 pr-1">
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} transcripts of ${name}`}
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className={cn("shrink-0 rounded-md p-1.5", style.bgClass)}>
            <Icon className={cn("h-4 w-4", style.textClass)} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={cn("text-sm font-semibold", style.textClass)}>{name}</span>
              {gene.biotype ? (
                <Badge variant="outline" className="py-0 text-xs font-semibold">
                  {gene.biotype.replace(/_/g, " ")}
                </Badge>
              ) : null}
              {searchedAs ? (
                <Badge variant="secondary" className="py-0 text-xs" title="Found by an alias, not its symbol">
                  searched as {searchedAs}
                </Badge>
              ) : null}
            </span>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
              <span>
                Length <span className="font-mono font-medium tabular-nums">{formatBp(locusLength(gene.start, gene.end))}</span>
              </span>
              <span className="min-w-0 truncate">
                <span className="font-mono font-medium tabular-nums">
                  {formatLocus(gene.seqid, gene.start, gene.end, gene.strand)}
                </span>
              </span>
              {description ? <span className="min-w-0 truncate" title={gene.prose ?? undefined}>{description}</span> : null}
            </span>
          </span>
          {open ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
        </button>
        <Button
          type="button"
          variant={inCompare ? "outline" : "default"}
          size="sm"
          className="h-8 shrink-0 gap-1.5"
          aria-pressed={inCompare}
          onClick={onToggleCompare}
          aria-label={`${inCompare ? "Take" : "Add"} ${name} ${inCompare ? "out of" : "to"} the comparison`}
          title={inCompare ? "In compare: click to take it out" : "Add this gene to the comparison"}
        >
          {inCompare ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
          <span className="hidden sm:inline">{inCompare ? "In compare" : "Add to compare"}</span>
        </Button>
      </div>

      {open ? (
        <div className="border-t border-border/50 px-3 pb-3 pt-2.5">
          <div className="mb-2 flex items-center gap-1.5">
            <h6 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Transcripts</h6>
            {count != null ? <span className="text-xs tabular-nums text-muted-foreground">· {count.toLocaleString()}</span> : null}
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="ml-auto h-7 gap-1.5 text-xs">
                  <Link2 className="h-3.5 w-3.5" aria-hidden />
                  Cross-references
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="max-h-[60vh] w-[min(40rem,92vw)] overflow-y-auto p-3">
                <GenesGeneXrefs annotationId={annotationId} localId={gene.local_id} />
              </PopoverContent>
            </Popover>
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
          {model ? (
            <GenesGeneBrowser model={model} geneCategory={category} initialVisible={model.transcripts.length || 1} showAll compact noHover />
          ) : null}
          {gene.seqid && gff.data && !model && !gff.isLoading ? (
            <p className="text-xs text-muted-foreground">No transcripts in this window.</p>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
