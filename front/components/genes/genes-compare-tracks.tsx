"use client"

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertTriangle, ArrowLeft, ArrowRight, Loader2, X } from "lucide-react"

import {
  GenesCompareLegend,
  type CompareFeatureMode,
} from "@/components/genes/genes-compare-legend"
import { GenesCompareTranscriptPicker } from "@/components/genes/genes-compare-transcript-picker"
import { Button } from "@/components/ui/button"
import type { TranscriptPin } from "@/lib/genes/compare-store"
import { streamAnnotationGff } from "@/lib/api/annotations"
import { legendContent, trackCategory } from "@/lib/genes/compare-legend"
import { categoryTint, GENE_CATEGORY_STYLE, type GeneCategory } from "@/lib/genes/gene-category"
import {
  findTranscriptById,
  parseGff,
  pickLongestTranscript,
  transcriptSpan,
  type GffModel,
  type GffTranscript,
} from "@/lib/genes/gff"
import { formatBp, formatTick, niceTicks } from "@/lib/genes/format"
import { useVariableVirtualWindow } from "@/lib/genes/virtual"
import {
  codingSummary,
  featureCard,
  frameWarning,
  layoutTranscript,
  structureScale,
  type StructureLayoutOptions,
  type StructureScale,
  type TrackFeature,
} from "@/lib/genes/structure-layout"
import { GeneGlyph } from "@/components/genes/genes-glyph"
import { cn } from "@/lib/utils"

export type { CompareFeatureMode }

/** How the models are listed: one gene's models together, or annotation by annotation. */
export type CompareGrouping = "gene" | "annotation"

const TRACK_H = 32
const EXON_H = 14
const PAD_X = 12
const RULER_H = 28
const TICK_MIN_GAP = 48
const LABEL_GUTTER_W = 12
/** Heights of the rows the list draws: a gene heading, a track (label, drawing, rules). */
const HEAD_H = 32
const ROW_H = 57

interface GenesCompareTracksProps {
  pins: TranscriptPin[]
  onSetTranscript: (pinId: string, transcriptId: string | null) => void
  onRemovePin: (pinId: string) => void
  /** The transcript drawn for each track whose slice has loaded, so a download sends what was drawn. */
  onResolvedTranscripts?: (map: Record<string, string | null>) => void
  /** The genes searched, lowercased, in the order typed: the order of the gene groups. */
  geneOrder?: string[]
  zoom?: number
  featureMode?: CompareFeatureMode
  grouping?: CompareGrouping
  layout?: StructureLayoutOptions
  className?: string
}

/**
 * One stable `select` per pin object, so react-query reuses the parsed model instead of
 * re-parsing the GFF text on every render.
 */
const gffSelectors = new WeakMap<TranscriptPin, (text: string) => GffModel | null>()

function gffSelectorFor(pin: TranscriptPin): (text: string) => GffModel | null {
  let select = gffSelectors.get(pin)
  if (!select) {
    const { sourceGeneId, geneStart, geneEnd } = pin
    select = (text) =>
      sourceGeneId
        ? parseGff(text, { start: geneStart, end: geneEnd }, sourceGeneId)
        : null
    gffSelectors.set(pin, select)
  }
  return select
}

/** The GFF slice of one gene model; shared with the cache the gene rows of the banner use. */
function gffSliceQuery(pin: TranscriptPin) {
  return {
    queryKey: ["genes-gff", pin.annotationId, pin.seqid, pin.geneStart, pin.geneEnd] as const,
    enabled: Boolean(pin.seqid),
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }: { signal?: AbortSignal }) => {
      const response = await streamAnnotationGff(
        pin.annotationId,
        { region: pin.seqid, start: Math.max(0, pin.geneStart - 1), end: pin.geneEnd + 1 },
        { signal },
      )
      if (!response.ok) throw new Error(`GFF request failed (${response.status})`)
      return response.text()
    },
  }
}

/**
 * A track's model, read while its row is mounted: the list draws only the rows on screen, so
 * only their slices are requested, and a row scrolled away abandons a slice still in flight.
 */
function useTrackModel(pin: TranscriptPin) {
  const q = useQuery({ ...gffSliceQuery(pin), select: gffSelectorFor(pin) })
  const model = (q.data as GffModel | null | undefined) ?? null
  const transcripts = model?.transcripts ?? []
  const selected = useMemo(
    () => findTranscriptById(transcripts, pin.transcriptId) ?? pickLongestTranscript(transcripts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, pin.transcriptId],
  )
  return { query: q, transcripts, selected }
}

interface HoverState {
  x: number
  y: number
  title: string
  lines: string[]
}

export interface TrackTooltipHandle {
  show: (state: HoverState) => void
  hide: () => void
}

/**
 * The feature card. It owns its state, so pointer moves re-render this card only, not the tracks.
 */
export const TrackTooltip = forwardRef<TrackTooltipHandle>(function TrackTooltip(_props, ref) {
  const [hover, setHover] = useState<HoverState | null>(null)
  useImperativeHandle(ref, () => ({ show: setHover, hide: () => setHover(null) }), [])
  if (!hover) return null
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 max-w-[18rem] rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
      style={{ left: hover.x + 12, top: hover.y + 12 }}
    >
      <div className="font-medium">{hover.title}</div>
      <ul className="mt-0.5 space-y-0.5 text-muted-foreground">
        {hover.lines.map((line) => (
          <li key={line} className="tabular-nums">
            {line}
          </li>
        ))}
      </ul>
    </div>
  )
})

export const StructureTrack = memo(function StructureTrack({
  transcript,
  category,
  scale,
  width,
  featureMode,
  layout,
  label,
  tipRef,
}: {
  transcript: GffTranscript
  category: GeneCategory
  scale: StructureScale
  width: number
  featureMode: CompareFeatureMode
  layout: StructureLayoutOptions
  /** "Homo sapiens · EGFR", for the screen reader. */
  label: string
  tipRef: RefObject<TrackTooltipHandle | null>
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [focusIdx, setFocusIdx] = useState<number | null>(null)
  const token = GENE_CATEGORY_STYLE[category].token
  const lineColor = categoryTint(token, 65)
  const exonFill =
    transcript.cds.length || transcript.utrs.length ? categoryTint(token, 22) : token
  const utrFill = categoryTint(token, 55)
  const geo = useMemo(() => layoutTranscript(transcript, scale, layout), [transcript, scale, layout])
  const mid = TRACK_H / 2
  const exonTop = mid - EXON_H / 2
  const showExons = featureMode === "all" || featureMode === "exons"
  const showUtrCds = featureMode === "all"
  const showCdsOnly = featureMode === "cds"

  const show = useCallback(
    (f: TrackFeature, clientX: number, clientY: number) => {
      const card = featureCard(f, transcript, { numbered: true })
      tipRef.current?.show({ x: clientX, y: clientY, ...card })
    },
    [tipRef, transcript],
  )

  const showAt = useCallback(
    (f: TrackFeature) => {
      const rect = svgRef.current?.getBoundingClientRect()
      if (!rect) return
      show(f, rect.left + (f.x0 + f.x1) / 2, rect.top + TRACK_H)
    },
    [show],
  )

  const hoverProps = (f: TrackFeature) => ({
    onPointerEnter: (e: React.PointerEvent) => show(f, e.clientX, e.clientY),
    onPointerMove: (e: React.PointerEvent) => show(f, e.clientX, e.clientY),
    onPointerLeave: () => tipRef.current?.hide(),
  })

  // One tab stop per track; ← → step through its exons and introns, the card follows.
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const list = geo.ordered
    if (!list.length) return
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault()
      const cur = focusIdx ?? (e.key === "ArrowRight" ? -1 : list.length)
      const next = Math.max(0, Math.min(list.length - 1, cur + (e.key === "ArrowRight" ? 1 : -1)))
      setFocusIdx(next)
      showAt(list[next]!)
    } else if (e.key === "Escape") {
      setFocusIdx(null)
      tipRef.current?.hide()
    }
  }
  const hl = focusIdx != null ? geo.ordered[focusIdx] ?? null : null

  const rect = (f: TrackFeature, key: string, y: number, h: number, fill: string, extra?: Record<string, unknown>) => (
    <rect
      key={key}
      x={f.x0}
      y={y}
      width={Math.max(1, f.x1 - f.x0)}
      height={h}
      rx={1.5}
      fill={fill}
      className="cursor-crosshair"
      {...hoverProps(f)}
      {...extra}
    />
  )

  return (
    <svg
      ref={svgRef}
      width={width}
      height={TRACK_H}
      viewBox={`0 0 ${width} ${TRACK_H}`}
      className="block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      role="img"
      tabIndex={0}
      aria-label={`${label}: ${geo.exons.length} exons. Use the left and right arrow keys to read each exon and intron.`}
      onKeyDown={onKeyDown}
      onBlur={() => {
        setFocusIdx(null)
        tipRef.current?.hide()
      }}
    >
      <line x1={geo.x0} x2={geo.x1} y1={mid} y2={mid} stroke={lineColor} strokeWidth={1.5} />
      {/* Introns: a wide transparent hit area over the backbone. */}
      {geo.introns.map((f, i) => (
        <g key={`in-${i}`}>
          {layout.compressIntrons ? (
            <path
              d={`M${(f.x0 + f.x1) / 2 - 2},${mid - 4}L${(f.x0 + f.x1) / 2 + 2},${mid + 4}`}
              stroke={lineColor}
              strokeWidth={1.5}
              aria-hidden
            />
          ) : null}
          <rect
            x={f.x0}
            y={mid - 6}
            width={Math.max(2, f.x1 - f.x0)}
            height={12}
            fill="transparent"
            className="cursor-crosshair"
            {...hoverProps(f)}
          />
        </g>
      ))}
      {showExons ? geo.exons.map((f, i) => rect(f, `ex-${i}`, exonTop, EXON_H, exonFill, { stroke: token, strokeWidth: 1 })) : null}
      {showUtrCds ? geo.utrs.map((f, i) => rect(f, `utr-${i}`, exonTop + 1, EXON_H - 2, utrFill, { opacity: 0.85 })) : null}
      {showUtrCds || showCdsOnly ? geo.cds.map((f, i) => rect(f, `cds-${i}`, exonTop + 1, EXON_H - 2, token)) : null}
      {hl ? (
        <rect
          x={hl.x0 - 1.5}
          y={exonTop - 2}
          width={Math.max(3, hl.x1 - hl.x0 + 3)}
          height={EXON_H + 4}
          rx={2}
          fill="none"
          stroke="var(--foreground)"
          strokeWidth={1.5}
          pointerEvents="none"
        />
      ) : null}
    </svg>
  )
})

function ScaleRuler({
  axisMax,
  width,
  ticks,
  exonic,
}: {
  axisMax: number
  width: number
  ticks: number[]
  exonic: boolean
}) {
  const drawW = Math.max(40, width - PAD_X * 2)
  const xOf = (relBp: number) => PAD_X + (relBp / Math.max(1, axisMax)) * drawW

  return (
    <svg width={width} height={RULER_H} viewBox={`0 0 ${width} ${RULER_H}`} className="block text-muted-foreground" aria-hidden>
      <line x1={PAD_X} x2={PAD_X + drawW} y1={RULER_H - 8} y2={RULER_H - 8} stroke="currentColor" strokeOpacity={0.35} strokeWidth={1} />
      {ticks.map((t) => {
        const x = xOf(t)
        const isEdge = t === 0 || t === axisMax
        return (
          <g key={`tick-${t}`}>
            <line x1={x} x2={x} y1={RULER_H - 14} y2={RULER_H - 8} stroke="currentColor" strokeOpacity={0.45} strokeWidth={1} />
            <text
              x={x}
              y={12}
              textAnchor={t === 0 ? "start" : t === axisMax ? "end" : "middle"}
              className="fill-current"
              fontSize={10}
              fontFamily="ui-monospace, monospace"
              opacity={isEdge ? 0.9 : 0.7}
            >
              {formatTick(t, axisMax)}
              {t === axisMax && exonic ? " exonic" : ""}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

type ListItem = { kind: "head"; key: string; gene: string; count: number } | { kind: "track"; pin: TranscriptPin }

const itemHeight = (item: ListItem | undefined) => (item?.kind === "head" ? HEAD_H : ROW_H)

/** Which searched gene a model answers to: its place in the order typed, else its own symbol. */
function typedKeyOf(pin: TranscriptPin, geneOrder: readonly string[]): string {
  return geneOrder.find((n) => pin.queryNames.includes(n)) ?? pin.geneName.toLowerCase()
}

/** The list of rows: tracks as given, or under a heading per gene (genes in the order typed). */
function buildItems(pins: readonly TranscriptPin[], grouping: CompareGrouping, geneOrder: readonly string[]): ListItem[] {
  if (grouping === "annotation") return pins.map((pin) => ({ kind: "track", pin }))
  const byGene = new Map<string, TranscriptPin[]>()
  for (const pin of pins) {
    const key = typedKeyOf(pin, geneOrder)
    const list = byGene.get(key) ?? []
    list.push(pin)
    byGene.set(key, list)
  }
  const rank = (k: string) => {
    const i = geneOrder.indexOf(k)
    return i < 0 ? geneOrder.length : i
  }
  const out: ListItem[] = []
  for (const [key, list] of [...byGene.entries()].sort((a, b) => rank(a[0]) - rank(b[0]))) {
    out.push({ kind: "head", key, gene: list[0]!.geneName, count: list.length })
    for (const pin of list) out.push({ kind: "track", pin })
  }
  return out
}

interface TrackRowProps {
  pin: TranscriptPin
  top: number
  scale: StructureScale
  plotWidth: number
  baseWidth: number
  featureMode: CompareFeatureMode
  grouping: CompareGrouping
  layout: StructureLayoutOptions
  tipRef: RefObject<TrackTooltipHandle | null>
  onSetTranscript: (pinId: string, transcriptId: string | null) => void
  onRemovePin: (pinId: string) => void
  onLoaded: (pinId: string, transcript: GffTranscript | null) => void
}

/** One track: its label line, transcript picker and drawing. Mounted only while on screen. */
const TrackRow = memo(function TrackRow({
  pin,
  top,
  scale,
  plotWidth,
  baseWidth,
  featureMode,
  grouping,
  layout,
  tipRef,
  onSetTranscript,
  onRemovePin,
  onLoaded,
}: TrackRowProps) {
  const { query, transcripts, selected } = useTrackModel(pin)
  useEffect(() => {
    if (!query.isLoading) onLoaded(pin.id, selected)
  }, [pin.id, selected, query.isLoading, onLoaded])
  const c = selected ? codingSummary(selected) : null
  const strand = selected?.strand ?? pin.strand
  const warning = selected ? frameWarning(selected) : null
  const showWarning = (x: number, y: number) => {
    if (warning) tipRef.current?.show({ x, y, ...warning })
  }
  const showWarningAt = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    showWarning(rect.left, rect.bottom - 8)
  }
  const meta = selected
    ? `${formatBp(transcriptSpan(selected))} · ${selected.exons.length} exon${selected.exons.length === 1 ? "" : "s"}${
        c && c.cdsBp > 0 ? ` · ${formatBp(c.cdsBp)} CDS · ${c.aa.toLocaleString()} aa` : ""
      }`
    : query.isLoading
      ? "Loading…"
      : query.isError
        ? "Load failed"
        : !pin.sourceGeneId
          ? "No source gene id"
          : "No transcripts"
  return (
    <div className="absolute inset-x-0 flex border-b border-border/40 py-0.5" style={{ top, height: ROW_H }}>
      <div className="shrink-0" style={{ width: LABEL_GUTTER_W }} aria-hidden />
      <div className="min-w-0 flex-1" style={{ width: plotWidth }}>
        <div className="sticky left-0 z-[2] flex h-5 items-center gap-2 px-2" style={{ width: baseWidth }}>
          <p className="flex min-w-0 flex-1 items-center gap-1 truncate text-xs leading-none">
            {pin.viaAlias ? <GeneGlyph kind="alias" label="This gene has the name only as an alias" /> : null}
            <span className="italic text-foreground">{pin.species}</span>
            {grouping === "annotation" ? (
              <>
                <span className="text-muted-foreground">·</span>
                <span className="font-mono font-medium">{pin.geneName}</span>
              </>
            ) : null}
            <span className="ml-1 tabular-nums text-muted-foreground">{meta}</span>
            {warning ? (
              <button
                type="button"
                className="shrink-0 cursor-help rounded-sm text-amber-600 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-400"
                aria-label={`Warning: ${warning.title}. ${warning.lines.join(" ")}`}
                onPointerEnter={(e) => showWarning(e.clientX, e.clientY)}
                onPointerLeave={() => tipRef.current?.hide()}
                onFocus={(e) => showWarningAt(e.currentTarget)}
                onClick={(e) => showWarningAt(e.currentTarget)}
                onBlur={() => tipRef.current?.hide()}
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
              </button>
            ) : null}
            <span className="shrink-0 text-muted-foreground" title={strand === "-" ? "Minus strand" : "Plus strand"}>
              {strand === "-" ? <ArrowLeft className="h-3 w-3" aria-label="minus strand" /> : <ArrowRight className="h-3 w-3" aria-label="plus strand" />}
            </span>
          </p>
          <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-background/90">
            <GenesCompareTranscriptPicker
              geneName={pin.geneName}
              species={pin.species}
              transcripts={transcripts}
              selected={selected}
              pinnedTranscriptId={pin.transcriptId}
              onSelect={(id) => onSetTranscript(pin.id, id)}
              onUseLongest={() => onSetTranscript(pin.id, null)}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
              aria-label={`Remove ${pin.geneName} in ${pin.species}`}
              onClick={() => onRemovePin(pin.id)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="w-full overflow-hidden">
          {query.isLoading ? (
            <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground" style={{ height: TRACK_H, width: plotWidth }}>
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading…
            </div>
          ) : selected ? (
            <StructureTrack
              transcript={selected}
              category={trackCategory(pin, selected)}
              scale={scale}
              width={plotWidth}
              featureMode={featureMode}
              layout={layout}
              label={`${pin.species} · ${pin.geneName}`}
              tipRef={tipRef}
            />
          ) : (
            <div className="flex items-center justify-center text-xs text-muted-foreground" style={{ height: TRACK_H, width: plotWidth }}>
              —
            </div>
          )}
        </div>
      </div>
    </div>
  )
})

export function GenesCompareTracks({
  pins,
  onSetTranscript,
  onRemovePin,
  onResolvedTranscripts,
  geneOrder = [],
  zoom = 1,
  featureMode = "all",
  grouping = "gene",
  layout = { orient: "tx", compressIntrons: false },
  className,
}: GenesCompareTracksProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [baseWidth, setBaseWidth] = useState(480)
  const tipRef = useRef<TrackTooltipHandle | null>(null)

  useEffect(() => {
    const el = viewportRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const measure = () => setBaseWidth(Math.max(280, Math.floor(el.clientWidth - LABEL_GUTTER_W)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const plotWidth = Math.max(280, Math.round(baseWidth * zoom))
  const drawW = Math.max(40, plotWidth - PAD_X * 2)

  // What the loaded slices say: the transcript drawn for each, gathered as rows report in (a
  // short delay batches a scroll's worth), for the downloads, the legend and the compressed axis.
  const loadedRef = useRef(new Map<string, GffTranscript | null>())
  const [loadedVersion, setLoadedVersion] = useState(0)
  const flushTimer = useRef<number | null>(null)
  const onLoaded = useCallback((id: string, transcript: GffTranscript | null) => {
    if (loadedRef.current.has(id) && loadedRef.current.get(id) === transcript) return
    loadedRef.current.set(id, transcript)
    if (flushTimer.current == null) {
      flushTimer.current = window.setTimeout(() => {
        flushTimer.current = null
        setLoadedVersion((v) => v + 1)
      }, 150)
    }
  }, [])
  useEffect(
    () => () => {
      if (flushTimer.current != null) window.clearTimeout(flushTimer.current)
    },
    [],
  )
  const loaded = useMemo(() => {
    const out: { pin: TranscriptPin; transcript: GffTranscript | null }[] = []
    for (const pin of pins) if (loadedRef.current.has(pin.id)) out.push({ pin, transcript: loadedRef.current.get(pin.id) ?? null })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, loadedVersion])

  const resolvedMap = useMemo(() => {
    const map: Record<string, string | null> = {}
    for (const { pin, transcript } of loaded) map[pin.id] = transcript?.id ?? null
    return map
  }, [loaded])
  useEffect(() => {
    onResolvedTranscripts?.(resolvedMap)
  }, [resolvedMap, onResolvedTranscripts])

  // One shared axis. True length: the longest placed gene, known before any slice loads, so the
  // axis holds still while scrolling. Compressed: the longest exonic length loaded so far.
  const scale = useMemo((): StructureScale => {
    if (layout.compressIntrons) {
      return structureScale(loaded.map((l) => l.transcript).filter((t): t is GffTranscript => t != null), drawW, PAD_X, layout)
    }
    const axisMax = Math.max(1, ...pins.map((p) => p.geneEnd - p.geneStart + 1))
    return { pxPerBp: drawW / axisMax, pad: PAD_X, axisMax }
  }, [pins, loaded, drawW, layout])
  const axisMax = scale.axisMax

  const ticks = useMemo(() => {
    const xOf = (relBp: number) => PAD_X + (relBp / Math.max(1, axisMax)) * drawW
    const out: number[] = []
    for (const tick of niceTicks(0, axisMax, 6)) {
      if (out.length && Math.abs(xOf(tick) - xOf(out[out.length - 1]!)) < TICK_MIN_GAP && tick !== axisMax) continue
      out.push(tick)
    }
    if (!out.includes(0)) out.unshift(0)
    if (!out.includes(axisMax)) out.push(axisMax)
    return out
  }, [axisMax, drawW])

  // The legend speaks for every model in the view, read or not.
  const legend = useMemo(
    () => legendContent(pins, loadedRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pins, loadedVersion],
  )

  const items = useMemo(() => buildItems(pins, grouping, geneOrder), [pins, grouping, geneOrder])
  const getItemHeight = useCallback((i: number) => itemHeight(items[i]), [items])
  const win = useVariableVirtualWindow(viewportRef, items.length, getItemHeight, 6)

  return (
    <div ref={viewportRef} className={cn("relative flex min-h-0 flex-1 flex-col overflow-auto", className)}>
      <div className="flex min-h-full flex-1 flex-col" style={{ minWidth: plotWidth + LABEL_GUTTER_W }}>
        <div className="sticky top-0 z-10 flex border-b border-border/60 bg-background/90 backdrop-blur">
          <div className="shrink-0" style={{ width: LABEL_GUTTER_W }} aria-hidden />
          <div className="min-w-0 flex-1">
            <ScaleRuler axisMax={axisMax} width={plotWidth} ticks={ticks} exonic={layout.compressIntrons} />
          </div>
        </div>

        <div className="relative shrink-0" style={{ height: win.totalHeight }} role="list" aria-label="Gene models">
          {win.visibleIndexes.map((index) => {
            const item = items[index]!
            const top = win.offsetForIndex(index)
            if (item.kind === "head") {
              return (
                <div
                  key={`h-${item.key}`}
                  className="absolute inset-x-0 flex items-end"
                  style={{ top, height: HEAD_H }}
                >
                  <div className="sticky left-0 flex items-baseline gap-2 px-3 pb-1 text-xs" style={{ width: baseWidth }}>
                    <span className="font-mono font-semibold uppercase">{item.gene}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {item.count.toLocaleString()} model{item.count === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
              )
            }
            return (
              <TrackRow
                key={item.pin.id}
                pin={item.pin}
                top={top}
                scale={scale}
                plotWidth={plotWidth}
                baseWidth={baseWidth}
                featureMode={featureMode}
                grouping={grouping}
                layout={layout}
                tipRef={tipRef}
                onSetTranscript={onSetTranscript}
                onRemovePin={onRemovePin}
                onLoaded={onLoaded}
              />
            )
          })}
        </div>

        <GenesCompareLegend
          featureMode={featureMode}
          content={legend}
          className="mt-auto"
          style={{ width: baseWidth + LABEL_GUTTER_W }}
        />
      </div>

      <TrackTooltip ref={tipRef} />
    </div>
  )
}
