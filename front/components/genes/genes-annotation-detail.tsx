"use client"

import { useMemo } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { GenesGeneDetail } from "@/components/genes/genes-gene-detail"
import {
  getAnnotationGene,
  listAnnotationGenes,
  xrefsErrorMessage,
} from "@/lib/api/xrefs"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import {
  MAX_PINS,
  pinIdFor,
  useCompareStore,
} from "@/lib/genes/compare-store"
import {
  locusSiblings,
  shortGeneId,
} from "@/lib/genes/locus-siblings"
import { pinInputFromGene } from "@/lib/genes/pin-gene"
import { cn } from "@/lib/utils"

const MATCH_SORT_CAP = 50

interface GenesAnnotationDetailProps {
  adapter: GenesHitsAdapter | null
  target: GenesAnnotationTarget
  activeNames: string[]
  termCount: number
  onToggleGene: (localId: number | null) => void
  onClose?: () => void
  /** The side panel lists same-name genes as sections of its own: no chooser here. */
  hideSiblings?: boolean
}

/** The annotation (and optionally one expanded gene) the detail card shows. */
export interface GenesAnnotationTarget {
  annotationId: string
  localId: number | null
  species: string | null
  source: number | null
}

export function GenesAnnotationDetail({
  target,
  onToggleGene,
  onClose,
  hideSiblings = false,
}: GenesAnnotationDetailProps) {
  const annotationId = target.annotationId
  const localId = target.localId
  const pins = useCompareStore((s) => s.pins)
  const togglePin = useCompareStore((s) => s.togglePin)

  const geneQuery = useQuery({
    queryKey: ["genes-annotation-gene", annotationId, localId],
    enabled: Boolean(annotationId && localId != null),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      getAnnotationGene(annotationId, localId!, { signal }),
  })

  const focusName = useMemo(() => {
    const g = geneQuery.data
    if (!g) return null
    return g.primary_name || g.matches?.[0]?.input || null
  }, [geneQuery.data])

  const siblingsQuery = useQuery({
    queryKey: [
      "genes-annotation-siblings",
      annotationId,
      focusName?.toLowerCase() ?? "",
    ],
    enabled: Boolean(annotationId && focusName),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      listAnnotationGenes(
        annotationId,
        { names: [focusName!], limit: MATCH_SORT_CAP, offset: 0 },
        { signal },
      ),
  })

  const activeGene: AnnotationGeneRow | null = useMemo(() => {
    if (localId == null) return null
    const fromSiblings = siblingsQuery.data?.results.find(
      (g) => g.local_id === localId,
    )
    if (fromSiblings) return fromSiblings
    return geneQuery.data ?? null
  }, [localId, siblingsQuery.data, geneQuery.data])

  const siblings = useMemo(() => {
    if (localId == null || !siblingsQuery.data) return []
    return locusSiblings(siblingsQuery.data.results, localId)
  }, [localId, siblingsQuery.data])

  const onTogglePin = () => {
    if (!annotationId || !activeGene) return
    const input = pinInputFromGene(
      annotationId,
      target.species ?? "Annotation",
      target.source ?? 0,
      activeGene,
      activeGene.primary_name || `Gene ${activeGene.local_id}`,
    )
    if (!input) return
    const ok = togglePin(input)
    if (!ok) {
      toast.error(`Pin limit reached (${MAX_PINS})`)
    }
  }

  if (localId == null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted-foreground">
        <p>Click a filled gene cell to view details.</p>
      </div>
    )
  }

  const loading =
    (geneQuery.isLoading && !activeGene) ||
    (siblingsQuery.isLoading && !activeGene)
  const error = geneQuery.error || siblingsQuery.error

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading gene…
      </div>
    )
  }

  if (error && !activeGene) {
    return (
      <p className="px-4 py-6 text-sm text-destructive">
        {xrefsErrorMessage(error)}
      </p>
    )
  }

  if (!activeGene) {
    return (
      <p className="px-4 py-6 text-sm text-muted-foreground">
        Gene not found in this annotation.
      </p>
    )
  }

  const pinned = pins.some(
    (p) => p.id === pinIdFor(annotationId, activeGene.local_id),
  )
  const showChooser = !hideSiblings && siblings.length > 1

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      {showChooser ? (
        <div className="shrink-0 space-y-1 border-b border-border/70 bg-amber-50/80 px-3 py-1.5 text-xs dark:bg-amber-950/30">
          <p className="text-amber-900 dark:text-amber-200">
            {siblings.length} genes share this locus. Pick one; pin follows it.
          </p>
          <div
            role="group"
            aria-label="Genes at this locus"
            className="flex flex-wrap gap-1"
          >
            {siblings.map((g) => {
              const selected = g.local_id === activeGene.local_id
              const label = shortGeneId(g)
              return (
                <button
                  key={g.local_id}
                  type="button"
                  aria-pressed={selected}
                  title={g.source_gene_id ?? label}
                  onClick={() => {
                    if (g.local_id !== activeGene.local_id) {
                      onToggleGene(g.local_id)
                    }
                  }}
                  className={cn(
                    "rounded-md border px-2 py-1 font-mono text-xs tabular-nums",
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:bg-muted/50",
                  )}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      <GenesGeneDetail
        annotationId={annotationId}
        gene={activeGene}
        pinned={pinned}
        onTogglePin={onTogglePin}
        onClose={onClose}
      />
    </div>
  )
}

export { MATCH_SORT_CAP }
