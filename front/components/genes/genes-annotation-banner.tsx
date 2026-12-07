"use client"

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Check, FileText, GitCompareArrows, Plus, X } from "lucide-react"

import { GenesBannerGene } from "@/components/genes/genes-banner-gene"
import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { Button } from "@/components/ui/button"
import { listAnnotationGenes, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import { hasGene, stateOf, type CompareSet } from "@/lib/genes/compare-set"
import { BANNER_GENES_MAX, orderBannerGenes, termOfGene, termsOfAnnotation } from "@/lib/genes/banner-genes"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import { usePhone } from "@/lib/hooks/use-media-query"
import { cn } from "@/lib/utils"

interface GenesAnnotationBannerProps {
  item: ScoredAnnotation
  /** The search's genes, in the order typed. */
  terms: ResolvedTerm[]
  /** What Compare holds now: whole annotations and single genes. */
  compareSet: CompareSet
  /** Annotations in Compare, whole or by gene. */
  compareAnnotations: number
  /** Add every searched gene of this annotation, or take it out. */
  onToggleAnnotation: () => void
  /** Add or take out one gene; `siblings` are the local ids of this annotation's searched genes. */
  onToggleGene: (localId: number, siblings: number[]) => void
  /** Go to the Compare tab with the chosen annotations. */
  onOpenCompare: () => void
  /** Open the annotation's overview sheet. */
  onDetails: () => void
  onClose: () => void
  /** The banner's height, so the list can leave room to scroll its last rows into view. */
  onHeight?: (px: number) => void
}

/**
 * The annotation banner: what a row of the Annotations tab opens. It floats over the bottom of
 * the list (like the Length view's points card) and says which of your genes this annotation has
 * and their transcripts; its two actions are "Add to compare" and "Annotation details".
 */
export function GenesAnnotationBanner({
  item,
  terms,
  compareSet,
  compareAnnotations,
  onToggleAnnotation,
  onToggleGene,
  onOpenCompare,
  onDetails,
  onClose,
  onHeight,
}: GenesAnnotationBannerProps) {
  const phone = usePhone()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const ann = item.row
  const assembly = ann.assemblyName ?? ann.assemblyAccession ?? ann.annotationId
  const release = formatReleaseDate(ann.releaseDate)

  const have = useMemo(() => termsOfAnnotation(item, terms), [item, terms])
  const names = useMemo(() => have.map((t) => t.name), [have])

  const genes = useQuery({
    queryKey: ["genes-banner", ann.annotationId, names.map((n) => n.toLowerCase()).join(",")],
    enabled: names.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: 2,
    retryDelay: (attempt) => 700 * (attempt + 1),
    queryFn: ({ signal }) => listAnnotationGenes(ann.annotationId, { names, limit: BANNER_GENES_MAX, offset: 0 }, { signal }),
  })
  const rows = useMemo(() => orderBannerGenes(genes.data?.results ?? [], have), [genes.data, have])
  const total = genes.data?.total ?? 0
  const state = stateOf(compareSet, ann.annotationId)
  const siblings = useMemo(() => rows.map((g) => g.local_id), [rows])
  const inCount = rows.filter((g) => hasGene(compareSet, ann.annotationId, g.local_id)).length

  useEffect(() => {
    const el = rootRef.current
    if (!el || !onHeight) return
    const ro = new ResizeObserver(() => onHeight(el.offsetHeight))
    ro.observe(el)
    onHeight(el.offsetHeight)
    return () => {
      ro.disconnect()
      onHeight(0)
    }
  }, [onHeight])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open popover (xrefs) takes the first Escape.
      if (e.key === "Escape" && !document.querySelector("[data-radix-popper-content-wrapper]")) onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  // Phones: swipe the sheet's top down to close it.
  const swipeRef = useRef<number | null>(null)
  const [detailsBusy, setDetailsBusy] = useState(false)
  const onSwipeStart = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") swipeRef.current = e.clientY
  }
  const onSwipeEnd = (e: PointerEvent<HTMLDivElement>) => {
    const y0 = swipeRef.current
    swipeRef.current = null
    if (y0 != null && e.clientY - y0 > 60) onClose()
  }

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label={`${item.speciesLabel}, ${assembly}: your genes in this annotation`}
      className={cn(
        "absolute inset-x-0 bottom-0 z-30 flex flex-col border-t border-border bg-background shadow-[0_-12px_24px_-16px_rgba(0,0,0,0.35)]",
        phone ? "h-[60vh] rounded-t-xl" : "h-72",
      )}
    >
      <div
        onPointerDown={onSwipeStart}
        onPointerUp={onSwipeEnd}
        onPointerCancel={() => (swipeRef.current = null)}
        className="shrink-0"
      >
        {phone ? <div className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30" aria-hidden /> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 pb-2 pt-2.5">
          <div className="flex min-w-0 flex-1 basis-60 items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">
              <span className="font-semibold italic">{item.speciesLabel}</span>
              <span className="text-muted-foreground"> · {assembly}</span>
            </p>
            <p className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(ann.source) }} aria-hidden />
              {sourceLabel(ann.source)}
              {release ? <span className="tabular-nums">· released {release}</span> : null}
              <span className="tabular-nums" role="status">
                {genes.isLoading
                  ? "· reading its genes…"
                  : genes.data
                    ? `· ${total.toLocaleString()} gene${total === 1 ? "" : "s"} of your search`
                    : null}
              </span>
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 sm:hidden" aria-label="Close" onClick={onClose}>
            <X className="h-4 w-4" aria-hidden />
          </Button>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {compareAnnotations > 0 ? (
              <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5" onClick={onOpenCompare}>
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
                Open Compare ({compareAnnotations.toLocaleString()})
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn("h-8 gap-1.5", state === "all" && "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary")}
              aria-pressed={state === "all"}
              onClick={onToggleAnnotation}
              title={
                state === "all"
                  ? "Take every gene of this annotation out of the comparison"
                  : "Add every gene of your search in this annotation to the comparison"
              }
            >
              {state === "all" ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
              {state === "all" ? "All in compare" : state === "some" ? `Add all (${inCount} of ${rows.length} in)` : "Add all genes"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5"
              disabled={detailsBusy}
              onClick={async () => {
                setDetailsBusy(true)
                try {
                  await onDetails()
                } finally {
                  setDetailsBusy(false)
                }
              }}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">Annotation details</span>
              <span className="sm:hidden">Details</span>
            </Button>
            <Button type="button" variant="ghost" size="icon" className="hidden h-8 w-8 sm:inline-flex" aria-label="Close" onClick={onClose}>
              <X className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>
      </div>

      <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 transition-opacity", genes.isFetching && genes.data && "opacity-60")}>
        {genes.isLoading ? (
          <div className="space-y-2" role="status" aria-label="Loading genes">
            {[0, 1].map((i) => (
              <div key={i} className="h-14 rounded-lg border-2 border-border bg-muted/30 motion-safe:animate-pulse" />
            ))}
          </div>
        ) : genes.error ? (
          <GenesErrorAlert
            className="mx-0 mt-0"
            title="Could not read the genes"
            message={xrefsErrorMessage(genes.error) ?? "The gene service did not answer."}
            onRetry={() => void genes.refetch()}
          />
        ) : !names.length || !rows.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            None of your genes has a placed locus in this annotation.
          </p>
        ) : (
          <>
            <ul className="space-y-2">
              {rows.map((gene) => {
                const term = termOfGene(gene, have)
                const symbol = gene.primary_name?.toLowerCase()
                const alias = term && symbol && term.name.toLowerCase() !== symbol ? term.name : null
                return (
                  <GenesBannerGene
                    key={gene.local_id}
                    annotationId={ann.annotationId}
                    assemblyAccession={ann.assemblyAccession ?? gene.assembly_accession ?? null}
                    gene={gene}
                    searchedAs={alias}
                    inCompare={hasGene(compareSet, ann.annotationId, gene.local_id)}
                    onToggleCompare={() => onToggleGene(gene.local_id, siblings)}
                  />
                )
              })}
            </ul>
            {total > rows.length ? (
              <p className="pt-2 text-xs text-muted-foreground">
                The first {rows.length.toLocaleString()} of {total.toLocaleString()} genes. Narrow the search to see the rest.
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
