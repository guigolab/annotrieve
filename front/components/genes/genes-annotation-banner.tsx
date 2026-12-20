"use client"

import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { X } from "lucide-react"

import { GenesBannerGene } from "@/components/genes/genes-banner-gene"
import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { listAnnotationGenes, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import { hasGene, type CompareSet } from "@/lib/genes/compare-set"
import { BANNER_GENES_MAX, orderBannerGenes, termOfGene, termsOfAnnotation } from "@/lib/genes/banner-genes"
import { formatReleaseDate, sourceLabel } from "@/lib/genes/hits"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import { useMediaQuery, usePhone } from "@/lib/hooks/use-media-query"
import { useUIStore } from "@/lib/stores/ui"
import { cn } from "@/lib/utils"
import { HIT_AREA } from "@/lib/genes/hit-area"

/** Wide enough for the list (804 px) and the docked pane side by side. */
export const DOCK_QUERY = "(min-width: 85rem)"

/** Where the panel sits: docked beside the list, over its right side, or a bottom sheet on a phone. */
export type BannerPlacement = "docked" | "overlay" | "sheet"

/** The placement for the current window width. */
export function useBannerPlacement(): BannerPlacement {
  const phone = usePhone()
  const wide = useMediaQuery(DOCK_QUERY)
  return phone ? "sheet" : wide ? "docked" : "overlay"
}

interface GenesAnnotationBannerProps {
  placement: BannerPlacement
  item: ScoredAnnotation
  /** The search's genes, in the order typed. */
  terms: ResolvedTerm[]
  /** What Compare holds now: whole annotations and single genes. */
  compareSet: CompareSet
  /** Add or take out one gene; `siblings` are the local ids of this annotation's searched genes. */
  onToggleGene: (localId: number, siblings: number[]) => void
  onClose: () => void
  /** The banner's height, so the list can leave room to scroll its last rows into view. */
  onHeight?: (px: number) => void
  /** The annotation's actions, and the one box that puts all its genes in Compare. */
  card: { actions: ReactNode; allInCompare: boolean; onToggleAll: () => void }
}

/**
 * The annotation panel: what a row of the Annotations tab opens. On a wide window it is docked
 * on the right of the list (the list narrows); on a narrower one it slides over the list's right
 * side; on a phone it is a bottom sheet. It says which of your genes this annotation has
 * and their transcripts. Each gene has a compare tick; the rest (genome browser, GFF, cross-references)
 * is inside the gene when it is opened.
 */
export function GenesAnnotationBanner({
  placement,
  item,
  terms,
  compareSet,
  onToggleGene,
  onClose,
  onHeight,
  card,
}: GenesAnnotationBannerProps) {
  const phone = placement === "sheet"
  const rootRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  // Opening a row (or another one) moves focus here: the panel is otherwise the whole list away by keyboard.
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), [])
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
  const siblings = useMemo(() => rows.map((g) => g.local_id), [rows])

  // One gene open at a time; the first opens by itself, until the reader chooses.
  const [picked, setPicked] = useState<number | null | undefined>(undefined)
  useEffect(() => setPicked(undefined), [ann.annotationId])
  const openId = picked === undefined ? (rows[0]?.local_id ?? null) : picked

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
      // An open popover (xrefs) or dialog takes the first Escape, and a text field keeps its own.
      if (e.key !== "Escape" || document.querySelector("[data-radix-popper-content-wrapper]")) return
      if (useUIStore.getState().rightSidebar.isOpen) return
      if (e.target instanceof Element && e.target.closest('[role="dialog"], input:not([type="checkbox"]), textarea')) return
      onClose()
    }
    // Capture: decided before the sheet on top closes itself on the same Escape.
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [onClose])

  // Phones: swipe the sheet's top down to close it.
  const swipeRef = useRef<number | null>(null)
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
        "flex flex-col bg-background",
        placement === "docked" && "relative z-10 w-[clamp(24rem,30.5vw,32rem)] shrink-0 border-l border-border",
        placement === "overlay" &&
          "absolute inset-y-0 right-0 z-30 w-[min(30rem,100%)] border-l border-border shadow-[-12px_0_24px_-16px_rgba(0,0,0,0.35)]",
        placement === "sheet" &&
          "fixed inset-x-0 bottom-0 z-40 h-[60vh] rounded-t-xl border-t border-border shadow-[0_-12px_24px_-16px_rgba(0,0,0,0.35)]",
      )}
    >
      <div
        onPointerDown={onSwipeStart}
        onPointerUp={onSwipeEnd}
        onPointerCancel={() => (swipeRef.current = null)}
        className="shrink-0"
      >
        {phone ? <div className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30" aria-hidden /> : null}
        <div className="flex items-start gap-1 px-4 pb-3 pt-3.5">
          <div className="min-w-0 flex-1">
            <h2
              ref={titleRef}
              tabIndex={-1}
              className="truncate rounded-sm text-base font-semibold italic leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.speciesLabel}
            </h2>
            <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 gap-y-0 text-xs text-muted-foreground">
              <span className="break-words">
                {[assembly, sourceLabel(ann.source), release].filter(Boolean).join(" · ")}
              </span>
            </p>
          </div>
          <span className="flex h-8 shrink-0 items-center">{card.actions}</span>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Close" onClick={onClose}>
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </div>
        <div className="flex items-center gap-3 border-y border-border/60 px-4 py-2 text-xs text-muted-foreground">
            <Checkbox
              className={HIT_AREA}
              checked={card.allInCompare ? true : rows.some((g) => hasGene(compareSet, ann.annotationId, g.local_id)) ? "indeterminate" : false}
              onCheckedChange={card.onToggleAll}
              disabled={!rows.length}
              aria-label={card.allInCompare ? "Take all these genes out of the comparison" : "Add all these genes to the comparison"}
              title={card.allInCompare ? "Take all out of Compare" : "Add all to Compare"}
            />
            <p className="tabular-nums" role="status">
              {have.length === terms.length
                ? `${have.length.toLocaleString()} gene${have.length === 1 ? "" : "s"}`
                : `${have.length.toLocaleString()} of ${terms.length.toLocaleString()} genes found`}
            </p>
          </div>
      </div>

      <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 transition-opacity [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]", genes.isFetching && genes.data && "opacity-60")}>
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
            <ul>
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
                    open={openId === gene.local_id}
                    onToggleOpen={() => setPicked(openId === gene.local_id ? null : gene.local_id)}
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
