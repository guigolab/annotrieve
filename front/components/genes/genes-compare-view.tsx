"use client"

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ArrowLeft, Dna, GitCompareArrows } from "lucide-react"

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
import { firstWithGene, selectCompare } from "@/lib/genes/compare"
import { EMPTY_SET, isEmpty, tickedAnnotations, type CompareSet } from "@/lib/genes/compare-set"
import { resolveCompareModels, type CompareTarget } from "@/lib/genes/compare-models"
import { pinIdFor, toPin, useCompareStore, type TranscriptPin } from "@/lib/genes/compare-store"
import { poolOf, withTicked } from "@/lib/genes/dataset"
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
  /** The empty state's way to the Annotations tab, where rows are ticked. */
  onGoToAnnotations?: () => void
  /** This tab's Download button. */
  download?: ReactNode
  /** Draw the page's header (back to the results, title, counts) in the toolbar's row. */
  onBack?: () => void
  className?: string
}

/**
 * Compare: every searched gene, drawn in each chosen annotation ("Gene structures"). The
 * annotations are the ones chosen (the link, the ticked rows, the banner's genes); with none
 * chosen it stays empty and offers a shortcut.
 * Genes are placed for all annotations; the gene slices are read only for the tracks on screen.
 */
export function GenesCompareView({ pipeline, terms: found, queryNames, onGoToAnnotations, download, onBack, className }: GenesCompareViewProps) {
  const setPins = useCompareStore((s) => s.setPins)
  const setResolved = useCompareStore((s) => s.setResolved)
  const storedTicked = useDataset((s) => s.selected)
  const storedGenes = useDataset((s) => s.genes)

  const [zoom, setZoom] = useState(1)
  const [featureMode, setFeatureMode] = useState<CompareFeatureMode>("all")
  const [grouping, setGrouping] = useState<CompareGrouping>("gene")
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
  // What is chosen lives in the dataset store; the link (see use-genes-url-sync) follows it.
  const set = useMemo<CompareSet>(() => ({ ticked: storedTicked, genes: storedGenes }), [storedTicked, storedGenes])

  const sel = useMemo(
    () => selectCompare({ pool: withTicked(pool, tickedAnnotations(set), pipeline?.find), set, termIndexes }),
    [pool, pipeline?.find, set, termIndexes],
  )
  // The shortcut of an empty Compare. Nothing is added until it is clicked.
  const starter = useMemo(() => firstWithGene(listed, termIndexes), [listed, termIndexes])
  const loadStarter = () => useDataset.getState().setSet({ ticked: new Set(starter.map((i) => i.row.annotationId)), genes: EMPTY_SET.genes })
  const nothingChosen = isEmpty(set)
  const { shown, onlyGenes } = sel
  const shownIds = useMemo(() => shown.map((i) => i.row.annotationId), [shown])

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

  // Annotations chosen gene by gene keep only those genes.
  const pins = useMemo(
    () =>
      (models.data?.models ?? [])
        .filter((m) => {
          const only = onlyGenes.get(m.annotationId)
          return !only || only.has(m.localId)
        })
        .map((m) => toPin({ ...m, transcriptId: choices[pinIdFor(m.annotationId, m.localId)] ?? null })),
    [models.data, choices, onlyGenes],
  )

  // The downloads read what is drawn.
  useEffect(() => {
    setPins(pins)
  }, [pins, setPins])
  useEffect(() => () => setPins([]), [setPins])

  // Removing a track takes that gene out of the set (the rest of its annotation stays).
  const onRemove = useCallback(
    (pinId: string) => {
      const pin = pins.find((p) => p.id === pinId)
      if (!pin) return
      const store = useDataset.getState()
      const siblings = (models.data?.models ?? []).filter((m) => m.annotationId === pin.annotationId).map((m) => m.localId)
      store.toggleGene(pin.annotationId, pin.localId, siblings)
    },
    [pins, models.data],
  )
  const onSetTranscript = useCallback((id: string, tx: string | null) => setChoices((c) => ({ ...c, [id]: tx })), [])

  const zoomOut = useCallback(() => setZoom((z) => Math.max(ZOOM_MIN, Math.round((z / ZOOM_STEP) * 100) / 100)), [])
  const zoomIn = useCallback(() => setZoom((z) => Math.min(ZOOM_MAX, Math.round(z * ZOOM_STEP * 100) / 100)), [])

  const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`
  const drawing = !nothingChosen && shown.length > 0 && !(models.isFetching && !models.data)
  const leading = onBack ? (
    <div className="flex min-w-0 items-center gap-3">
      <Button type="button" variant="outline" className="h-10 gap-1.5 px-3" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Results
      </Button>
      <h1 className="text-lg font-semibold tracking-tight lg:text-2xl">Compare</h1>
      {drawing && terms.length ? (
        <span className="truncate text-sm tabular-nums text-muted-foreground max-md:hidden">
          {plural(terms.length, "gene")} · {plural(shown.length, "annotation")} · {plural(pins.length, "model")}
        </span>
      ) : null}
    </div>
  ) : null
  const bareHeader = leading ? <header className="flex shrink-0 items-center py-2.5">{leading}</header> : null

  if (!terms.length) {
    return (
      <>
      {bareHeader}
      <GenesStateCard
        className={className}
        icon={<Dna />}
        title="Search a gene to compare it"
        hint="Compare draws each searched gene's structure in each chosen annotation."
      />
      </>
    )
  }

  const loading = models.isFetching && !models.data

  return (
    <section className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", className)} aria-label="Gene structures">
      {drawing ? null : bareHeader}
      {nothingChosen ? (
        <GenesStateCard
          className="flex-1"
          icon={<Dna />}
          title="Compare gene structures"
          hint="Tick rows in Annotations, or start from the top of the list."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {onGoToAnnotations ? (
                <Button type="button" size="sm" onClick={onGoToAnnotations}>
                  Go to Annotations
                </Button>
              ) : null}
              {starter.length ? (
                <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={loadStarter}>
                  <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
                  Load the first {starter.length.toLocaleString()}
                </Button>
              ) : null}
            </div>
          }
        />
      ) : !shown.length ? (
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
            layout={layout}
            onLayoutChange={setLayout}
            zoom={zoom}
            zoomMin={ZOOM_MIN}
            zoomMax={ZOOM_MAX}
            onZoomOut={zoomOut}
            onZoomIn={zoomIn}
            download={download}
            leading={leading ?? undefined}
            className={leading ? "py-2.5" : undefined}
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
          />
        </>
      )}
    </section>
  )
}
