"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { Dna } from "lucide-react"

import {
  GenesCompareTracks,
  type CompareFeatureMode,
  type CompareGrouping,
} from "@/components/genes/genes-compare-tracks"
import { GenesCompareToolbar } from "@/components/genes/genes-compare-toolbar"
import { GenesStateCard } from "@/components/genes/genes-state-card"
import { Button } from "@/components/ui/button"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import { COMPARE_MAX } from "@/lib/genes/compare"
import { resolveCompareModels, resolveGenesForNames, type CompareTarget } from "@/lib/genes/compare-models"
import { pinIdFor, toPin, useCompareStore, type TranscriptPin } from "@/lib/genes/compare-store"
import { poolOf } from "@/lib/genes/dataset"
import { useDataset } from "@/lib/genes/dataset-store"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import type { StructureLayoutOptions } from "@/lib/genes/structure-layout"
import { cn } from "@/lib/utils"

const ZOOM_MIN = 1
const ZOOM_MAX = 8
const ZOOM_STEP = 1.5
const NO_ITEMS: ScoredAnnotation[] = []
const NO_OTHERS = new Map<number, ScoredAnnotation[]>()
const NO_PINS: TranscriptPin[] = []

interface GenesCompareViewProps {
  pipeline: AnnotationsPipelineResult | null
  /** The search's genes. */
  terms: ResolvedTerm[]
  /** The names as typed: they set the order and the spelling of the gene chips. */
  queryNames: string[]
  /** The gene drawn (from the URL); the first of the search when null or not in it. */
  gene: string | null
  /** Annotations chosen (from the URL); empty = the ticked rows, else the list's first rows. */
  picks: string[]
  onChange: (gene: string | null, picks: string[]) => void
  /** Back to the Annotations tab, where annotations are added. */
  onOpenAnnotations?: () => void
  /** This tab's Download button. */
  download?: ReactNode
  className?: string
}

/** Does this annotation carry the gene (by its symbol or as an alias)? */
function hasGene(item: ScoredAnnotation, termIndex: number): boolean {
  return item.row.matchedTerms.includes(termIndex) || Boolean(item.row.aliasTerms?.includes(termIndex))
}

/**
 * Compare: one gene, drawn in each annotation of the list ("Gene structures"). The annotations are
 * the ones chosen in the link, else the ticked rows, else the first rows of the list.
 */
export function GenesCompareView({ pipeline, terms: found, queryNames, gene, picks, onChange, onOpenAnnotations, download, className }: GenesCompareViewProps) {
  const queryClient = useQueryClient()
  const setPins = useCompareStore((s) => s.setPins)
  const setResolved = useCompareStore((s) => s.setResolved)
  const ticked = useDataset((s) => s.selected)

  const [zoom, setZoom] = useState(1)
  const [featureMode, setFeatureMode] = useState<CompareFeatureMode>("all")
  const [grouping, setGrouping] = useState<CompareGrouping>("gene")
  const [view, setView] = useState<"tracks" | "table">("tracks")
  const [layout, setLayout] = useState<StructureLayoutOptions>({ orient: "tx", compressIntrons: false })
  const [choices, setChoices] = useState<Record<string, string | null>>({})

  // Chips in the order typed, spelled as typed.
  const terms = useMemo(() => {
    const order = new Map(queryNames.map((n, i) => [n.toLowerCase(), i]))
    const spelled = new Map(queryNames.map((n) => [n.toLowerCase(), n]))
    return found
      .map((t) => ({ ...t, name: spelled.get(t.name.toLowerCase()) ?? t.name }))
      .sort((a, b) => (order.get(a.name.toLowerCase()) ?? 99) - (order.get(b.name.toLowerCase()) ?? 99))
  }, [found, queryNames])

  const term = useMemo(
    () => terms.find((t) => gene != null && t.name.toLowerCase() === gene.toLowerCase()) ?? terms[0] ?? null,
    [terms, gene],
  )
  const geneName = term?.name ?? null

  const listed = pipeline?.annotations ?? NO_ITEMS
  const pool = useMemo(() => poolOf(listed, pipeline?.othersBySpecies ?? NO_OTHERS), [listed, pipeline?.othersBySpecies])

  // Which annotations: the link's, else the ticked ones, else the list's own order.
  const wanted = useMemo(() => {
    if (picks.length) {
      const byId = new Map(pool.map((i) => [i.row.annotationId, i]))
      return picks.map((id) => byId.get(id)).filter((i): i is ScoredAnnotation => i != null)
    }
    const t = pool.filter((i) => ticked.has(i.row.annotationId))
    return t.length ? t : listed
  }, [picks, pool, ticked, listed])
  const unknownPicks = picks.length ? picks.length - wanted.length : 0

  const withGene = useMemo(() => (term ? wanted.filter((i) => hasGene(i, term.termIndex)) : []), [wanted, term])
  const shown = useMemo(() => withGene.slice(0, COMPARE_MAX), [withGene])
  const shownIds = useMemo(() => shown.map((i) => i.row.annotationId), [shown])

  // Ticked rows are the comparison: on arrival they replace the link's picks (removing a track
  // here unticks it, so the two stay one set).
  const adopted = useRef(false)
  useEffect(() => {
    if (adopted.current || !pipeline) return
    adopted.current = true
    const ids = pool.filter((i) => ticked.has(i.row.annotationId)).map((i) => i.row.annotationId).slice(0, COMPARE_MAX)
    if (ids.length && ids.join(",") !== picks.join(",")) onChange(geneName, ids)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipeline])

  const models = useQuery({
    queryKey: ["genes-compare-models", geneName?.toLowerCase() ?? "", shownIds.join(",")],
    enabled: Boolean(geneName) && shown.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: () => {
      const targets: CompareTarget[] = shown.map((i) => ({
        annotationId: i.row.annotationId,
        species: i.speciesLabel,
        source: i.row.source,
      }))
      return resolveCompareModels(targets, geneName!, (annotationId, name) =>
        queryClient.fetchQuery({
          queryKey: ["genes-compare-gene", annotationId, name],
          staleTime: 10 * 60 * 1000,
          queryFn: ({ signal }) => resolveGenesForNames(annotationId, [name], { signal }),
        }),
      )
    },
  })

  const pins = useMemo(
    () =>
      (models.data?.models ?? []).map((m) =>
        toPin({ ...m, transcriptId: choices[pinIdFor(m.annotationId, m.localId)] ?? null }),
      ),
    [models.data, choices],
  )

  // The downloads read what is drawn.
  useEffect(() => {
    setPins(pins)
  }, [pins, setPins])
  useEffect(() => () => setPins([]), [setPins])

  const onRemove = useCallback(
    (pinId: string) => {
      const pin = pins.find((p) => p.id === pinId)
      if (!pin) return
      const base = picks.length ? picks : shownIds
      useDataset.getState().setMany([pin.annotationId], false)
      onChange(geneName, base.filter((id) => id !== pin.annotationId))
    },
    [pins, picks, shownIds, geneName, onChange],
  )
  const onSetTranscript = useCallback((id: string, tx: string | null) => setChoices((c) => ({ ...c, [id]: tx })), [])

  const zoomOut = useCallback(() => setZoom((z) => Math.max(ZOOM_MIN, Math.round((z / ZOOM_STEP) * 100) / 100)), [])
  const zoomIn = useCallback(() => setZoom((z) => Math.min(ZOOM_MAX, Math.round(z * ZOOM_STEP * 100) / 100)), [])

  if (!terms.length) {
    return (
      <GenesStateCard
        className={className}
        icon={<Dna />}
        title="Search a gene to compare it"
        hint="Compare draws one gene's structure in each annotation of the list."
      />
    )
  }

  const missing = models.data?.missing.length ?? 0
  const loading = models.isFetching && !models.data
  const note = [
    withGene.length > shown.length ? `Showing the first ${shown.length} of ${withGene.length.toLocaleString()} annotations` : null,
    missing ? `${missing} without a placed gene` : null,
    unknownPicks ? `${unknownPicks} chosen annotation${unknownPicks === 1 ? "" : "s"} not in the current list` : null,
  ].filter(Boolean)

  return (
    <section className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", className)} aria-label="Gene structures">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border py-2 text-sm">
        <span className="text-muted-foreground">Gene</span>
        <div role="group" aria-label="Gene to compare" className="flex flex-wrap gap-1">
          {terms.map((t) => {
            const active = t.termIndex === term?.termIndex
            return (
              <button
                key={t.termIndex}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(t.name, picks)}
                className={cn(
                  "rounded-md border px-2 py-0.5 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted/60",
                )}
              >
                {t.name}
              </button>
            )
          })}
        </div>
        {note.length ? <span className="text-xs text-muted-foreground">{note.join(" · ")}</span> : null}
        {picks.length ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto h-7 px-2 text-xs"
            title="Clear the chosen annotations and show the list again"
            onClick={() => {
              useDataset.getState().clear()
              onChange(geneName, [])
            }}
          >
            Use the list
          </Button>
        ) : onOpenAnnotations && shown.length ? (
          <span className="ml-auto text-xs text-muted-foreground">
            The first {shown.length.toLocaleString()} of the list.{" "}
            <button
              type="button"
              onClick={onOpenAnnotations}
              className="rounded text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Choose annotations
            </button>{" "}
            in the Annotations tab.
          </span>
        ) : null}
      </div>

      {!shown.length ? (
        <GenesStateCard
          className="flex-1"
          icon={<Dna />}
          title={`No annotation of the list has ${geneName}`}
          hint="Pick another gene above, or widen the list's filters."
        />
      ) : loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground" role="status">
          Placing {geneName} in {shown.length} annotation{shown.length === 1 ? "" : "s"}…
        </div>
      ) : (
        <>
          <GenesCompareToolbar
            pinCount={pins.length}
            grouping={grouping}
            onGroupingChange={setGrouping}
            featureMode={featureMode}
            onFeatureModeChange={setFeatureMode}
            view={view}
            onViewChange={setView}
            layout={layout}
            onLayoutChange={setLayout}
            zoom={zoom}
            zoomMin={ZOOM_MIN}
            zoomMax={ZOOM_MAX}
            onZoomOut={zoomOut}
            onZoomIn={zoomIn}
            download={download}
          />
          <GenesCompareTracks
            pins={models.data ? pins : NO_PINS}
            onSetTranscript={onSetTranscript}
            onRemovePin={onRemove}
            onResolvedTranscripts={setResolved}
            zoom={zoom}
            featureMode={featureMode}
            grouping={grouping}
            layout={layout}
            view={view}
          />
        </>
      )}
    </section>
  )
}
