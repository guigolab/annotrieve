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
import { COMPARE_MAX, selectCompare } from "@/lib/genes/compare"
import { resolveCompareModels, type CompareTarget } from "@/lib/genes/compare-models"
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
  /** The names as typed: they set the order of the genes. */
  queryNames: string[]
  /** Annotations chosen (from the URL); empty = the ticked rows, else the list's first rows. */
  picks: string[]
  onChange: (picks: string[]) => void
  /** Back to the Annotations tab, where annotations are added. */
  onOpenAnnotations?: () => void
  /** This tab's Download button. */
  download?: ReactNode
  className?: string
}

/**
 * Compare: every searched gene, drawn in each chosen annotation ("Gene structures"). The
 * annotations are the ones in the link, else the ticked rows, else the first rows of the list.
 * Genes are placed for all annotations; the gene slices are read only for the tracks on screen.
 */
export function GenesCompareView({ pipeline, terms: found, queryNames, picks, onChange, onOpenAnnotations, download, className }: GenesCompareViewProps) {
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

  // The genes in the order typed.
  const terms = useMemo(() => {
    const order = new Map(queryNames.map((n, i) => [n.toLowerCase(), i]))
    const spelled = new Map(queryNames.map((n) => [n.toLowerCase(), n]))
    return found
      .map((t) => ({ ...t, name: spelled.get(t.name.toLowerCase()) ?? t.name }))
      .sort((a, b) => (order.get(a.name.toLowerCase()) ?? 99) - (order.get(b.name.toLowerCase()) ?? 99))
  }, [found, queryNames])
  const termIndexes = useMemo(() => terms.map((t) => t.termIndex), [terms])
  const geneNames = useMemo(() => terms.map((t) => t.name), [terms])
  const geneOrder = useMemo(() => geneNames.map((n) => n.toLowerCase()), [geneNames])

  const listed = pipeline?.annotations ?? NO_ITEMS
  const pool = useMemo(() => poolOf(listed, pipeline?.othersBySpecies ?? NO_OTHERS), [listed, pipeline?.othersBySpecies])
  const sel = useMemo(
    () => selectCompare({ pool, listed, picks, ticked, termIndexes }),
    [pool, listed, picks, ticked, termIndexes],
  )
  const { shown, unknownPicks } = sel
  const shownIds = useMemo(() => shown.map((i) => i.row.annotationId), [shown])

  // Ticked rows are the comparison: on arrival they replace the link's picks (removing a track
  // here unticks it, so the two stay one set).
  const adopted = useRef(false)
  useEffect(() => {
    if (adopted.current || !pipeline) return
    adopted.current = true
    const ids = pool.filter((i) => ticked.has(i.row.annotationId)).map((i) => i.row.annotationId).slice(0, COMPARE_MAX)
    if (ids.length && ids.join(",") !== picks.join(",")) onChange(ids)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipeline])

  const models = useQuery({
    queryKey: ["genes-compare-models", geneOrder.join(","), shownIds.join(",")],
    enabled: geneNames.length > 0 && shown.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: () => {
      const targets: CompareTarget[] = shown.map((i) => ({
        annotationId: i.row.annotationId,
        species: i.speciesLabel,
        source: i.row.source,
      }))
      return resolveCompareModels(targets, geneNames)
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
      onChange(base.filter((id) => id !== pin.annotationId))
    },
    [pins, picks, shownIds, onChange],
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
        hint="Compare draws each searched gene's structure in each chosen annotation."
      />
    )
  }

  const missing = models.data?.missing.length ?? 0
  const loading = models.isFetching && !models.data
  const note = [
    sel.withGenes > shown.length ? `Showing the first ${shown.length} of ${sel.withGenes.toLocaleString()} annotations` : null,
    missing ? `${missing} without a placed gene` : null,
    unknownPicks ? `${unknownPicks} chosen annotation${unknownPicks === 1 ? "" : "s"} not in the current list` : null,
  ].filter(Boolean)

  return (
    <section className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", className)} aria-label="Gene structures">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border py-2 text-sm">
        <span className="tabular-nums text-muted-foreground" role="status">
          {terms.length.toLocaleString()} gene{terms.length === 1 ? "" : "s"} · {shown.length.toLocaleString()} annotation
          {shown.length === 1 ? "" : "s"}
        </span>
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
              onChange([])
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
          title="No chosen annotation has any of your genes"
          hint="Choose other annotations, or widen the list's filters."
        />
      ) : loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground" role="status">
          Placing your genes in {shown.length} annotation{shown.length === 1 ? "" : "s"}…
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
            geneOrder={geneOrder}
            layout={layout}
            view={view}
          />
        </>
      )}
    </section>
  )
}
