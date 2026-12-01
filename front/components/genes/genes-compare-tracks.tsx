"use client"

import { forwardRef, Fragment, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, ArrowLeft, ArrowRight, Copy, Loader2, X } from "lucide-react"
import { toast } from "sonner"

import {
  GenesCompareLegend,
  type CompareFeatureMode,
} from "@/components/genes/genes-compare-legend"
import { GenesCompareTranscriptPicker } from "@/components/genes/genes-compare-transcript-picker"
import { Button } from "@/components/ui/button"
import type { TranscriptPin } from "@/lib/genes/compare-store"
import { streamAnnotationGff } from "@/lib/api/annotations"
import {
  categoryTint,
  geneCategoryOf,
  GENE_CATEGORY_STYLE,
} from "@/lib/genes/gene-category"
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
/** Heights of the rows the list draws: a gene heading, a track (label, drawing, rules), a table row. */
const HEAD_H = 32
const ROW_H = 57
const TABLE_ROW_H = 33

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
  /** Table instead of tracks: the same models, one row each. */
  view?: "tracks" | "table"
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

interface TrackTooltipHandle {
  show: (state: HoverState) => void
  hide: () => void
}

/**
 * The feature card. It owns its state, so pointer moves re-render this card only, not the tracks.
 */
const TrackTooltip = forwardRef<TrackTooltipHandle>(function TrackTooltip(_props, ref) {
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

const StructureTrack = memo(function StructureTrack({
  transcript,
  scale,
  width,
  featureMode,
  layout,
  label,
  tipRef,
}: {
  transcript: GffTranscript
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
  const cat = geneCategoryOf({
    feature_type: transcript.type,
    biotype: transcript.biotype,
    hasCds: transcript.cds.length > 0,
  })
  const token = GENE_CATEGORY_STYLE[cat].token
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

/** One TSV row per model, for the Table view's copy button. */
function tableTsv(rows: { pin: TranscriptPin; selected: GffTranscript | null }[]): string {
  const head = ["species", "annotation_id", "gene", "transcript", "strand", "span_bp", "exons", "cds_bp", "aa", "whole_codons"]
  const lines = rows.map(({ pin, selected }) => {
    const c = selected ? codingSummary(selected) : null
    return [
      pin.species,
      pin.annotationId,
      pin.geneName,
      selected?.id ?? "",
      selected?.strand ?? pin.strand,
      selected ? transcriptSpan(selected) : "",
      selected?.exons.length ?? "",
      c?.cdsBp ?? "",
      c && c.cdsBp ? c.aa : "",
      c && c.cdsBp ? (c.frameOk ? "yes" : "no") : "",
    ].join("\t")
  })
  return [head.join("\t"), ...lines].join("\n") + "\n"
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
            {c && c.cdsBp > 0 && !c.frameOk ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-label="CDS is not a whole number of codons" />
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

/** One row of the Table view; like a track, it reads its slice only while on screen. */
const TableRow = memo(function TableRow({
  pin,
  onLoaded,
}: {
  pin: TranscriptPin
  onLoaded: (pinId: string, transcript: GffTranscript | null) => void
}) {
  const { query, selected } = useTrackModel(pin)
  useEffect(() => {
    if (!query.isLoading) onLoaded(pin.id, selected)
  }, [pin.id, selected, query.isLoading, onLoaded])
  const c = selected ? codingSummary(selected) : null
  return (
    <tr className="border-b border-border/40 hover:bg-muted/40" style={{ height: TABLE_ROW_H }}>
      <td className="px-2 italic">{pin.species}</td>
      <td className="px-2 font-mono text-xs font-semibold uppercase">{pin.geneName}</td>
      <td className="px-2 font-mono text-xs">{selected?.id ?? (query.isLoading ? "…" : "—")}</td>
      <td className="px-2">{selected?.strand ?? pin.strand}</td>
      <td className="px-2 text-right tabular-nums">{selected ? formatBp(transcriptSpan(selected)) : "—"}</td>
      <td className="px-2 text-right tabular-nums">{selected?.exons.length ?? "—"}</td>
      <td className="px-2 text-right tabular-nums">{c?.cdsBp ? formatBp(c.cdsBp) : "—"}</td>
      <td className="px-2 text-right tabular-nums">
        {c?.cdsBp ? (
          <span className="inline-flex items-center gap-1">
            {c.aa.toLocaleString()} aa
            {!c.frameOk ? <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-label="CDS is not a whole number of codons" /> : null}
          </span>
        ) : (
          "—"
        )}
      </td>
    </tr>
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
  view = "tracks",
  className,
}: GenesCompareTracksProps) {
  const queryClient = useQueryClient()
  const viewportRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLDivElement>(null)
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
  }, [view])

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

  const legendCategories = useMemo(() => {
    const seen = new Set<"coding" | "non_coding" | "pseudogene">()
    for (const { transcript } of loaded) {
      if (!transcript) continue
      seen.add(
        geneCategoryOf({ feature_type: transcript.type, biotype: transcript.biotype, hasCds: transcript.cds.length > 0 }) as
          | "coding"
          | "non_coding"
          | "pseudogene",
      )
    }
    const order = ["coding", "non_coding", "pseudogene"] as const
    return order.filter((c) => seen.has(c) || c !== "pseudogene")
  }, [loaded])

  const items = useMemo(() => buildItems(pins, grouping, geneOrder), [pins, grouping, geneOrder])
  const getItemHeight = useCallback((i: number) => itemHeight(items[i]), [items])
  const win = useVariableVirtualWindow(viewportRef, view === "tracks" ? items.length : 0, getItemHeight, 6)

  const tablePins = useMemo(() => items.flatMap((i) => (i.kind === "track" ? [i.pin] : [])), [items])
  const getTableHeight = useCallback(() => TABLE_ROW_H, [])
  const tableWin = useVariableVirtualWindow(tableRef, view === "table" ? tablePins.length : 0, getTableHeight, 8)

  // Copy as TSV reads every model, not just the rows on screen: fetch what is missing, 3 at a time.
  const copyTsv = async () => {
    try {
      const rows: { pin: TranscriptPin; selected: GffTranscript | null }[] = new Array(tablePins.length)
      let next = 0
      const worker = async () => {
        while (true) {
          const i = next++
          if (i >= tablePins.length) return
          const pin = tablePins[i]!
          let model: GffModel | null = null
          try {
            const text = await queryClient.fetchQuery(gffSliceQuery(pin))
            model = gffSelectorFor(pin)(text)
          } catch {
            model = null
          }
          const t = model?.transcripts ?? []
          rows[i] = { pin, selected: findTranscriptById(t, pin.transcriptId) ?? pickLongestTranscript(t) }
        }
      }
      if (tablePins.length > 12) toast.message(`Reading ${tablePins.length} gene models…`)
      await Promise.all(Array.from({ length: 3 }, worker))
      await navigator.clipboard.writeText(tableTsv(rows))
      toast.message("Table copied as TSV")
    } catch {
      toast.error("Could not copy to the clipboard")
    }
  }

  if (view === "table") {
    const bottom = Math.max(0, tableWin.totalHeight - (tableWin.offsetForIndex(tableWin.end) ?? 0))
    return (
      <div ref={tableRef} className={cn("flex min-h-0 flex-1 flex-col overflow-auto", className)}>
        <div className="flex items-center justify-end py-2">
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => void copyTsv()}>
            <Copy className="h-3.5 w-3.5" /> Copy as TSV
          </Button>
        </div>
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-background text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-2 py-2 font-medium">Organism</th>
              <th className="px-2 py-2 font-medium">Gene</th>
              <th className="px-2 py-2 font-medium">Transcript</th>
              <th className="px-2 py-2 font-medium">Strand</th>
              <th className="px-2 py-2 text-right font-medium">Span</th>
              <th className="px-2 py-2 text-right font-medium">Exons</th>
              <th className="px-2 py-2 text-right font-medium">CDS</th>
              <th className="px-2 py-2 text-right font-medium">Protein</th>
            </tr>
          </thead>
          <tbody>
            {tableWin.offsetY > 0 ? <tr aria-hidden style={{ height: tableWin.offsetY }} /> : null}
            {tableWin.visibleIndexes.map((i) => (
              <TableRow key={tablePins[i]!.id} pin={tablePins[i]!} onLoaded={onLoaded} />
            ))}
            {bottom > 0 ? <tr aria-hidden style={{ height: bottom }} /> : null}
          </tbody>
        </table>
      </div>
    )
  }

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
          categories={legendCategories}
          className="mt-auto"
          style={{ width: baseWidth + LABEL_GUTTER_W }}
        />
      </div>

      <TrackTooltip ref={tipRef} />
    </div>
  )
}
