import type {
  DistributionBins,
  DistributionsResponse,
  DistributionSummaryRow,
} from "@/lib/api/xrefs-types"

/** The API accepts at most this many clade columns per request. */
export const LENGTHS_MAX_COLUMNS = 50

/** One (gene, clade) cell of `/distributions`. */
export interface LengthCell {
  /** Annotations of the clade that have the gene. */
  n: number
  /** Of those, annotations with several copies (their value is the copies' mean). */
  nMulti: number
  mean: number
  min: number
  p25: number
  median: number
  p75: number
  max: number
  /** Box-plot whiskers: the 5th and 95th percentile (min and max on servers that lack them). */
  p5: number
  p95: number
  hist: number[]
}

/** Length cells of one page of clades, looked up by gene id and clade id. */
export interface LengthsMatrix {
  bins: DistributionBins
  /** Annotations per clade in the request's scope, by clade id. */
  clade: Map<string, number>
  cells: Map<string, LengthCell>
}

export const DEFAULT_BINS: DistributionBins = {
  scale: "log10",
  min_bp: 100,
  max_bp: 10_000_000,
  n: 40,
}

export function cellKey(geneId: string, cladeId: string): string {
  return `${geneId}\u0000${cladeId}`
}

function toCell(row: DistributionSummaryRow): LengthCell {
  return {
    p5: row[11] ?? row[5],
    p95: row[12] ?? row[9],
    n: row[2],
    nMulti: row[3],
    mean: row[4],
    min: row[5],
    p25: row[6],
    median: row[7],
    p75: row[8],
    max: row[9],
    hist: row[10],
  }
}

/** Folds the answers of one or more `/distributions` calls into one lookup. */
export function buildLengthsMatrix(responses: DistributionsResponse[]): LengthsMatrix {
  const cells = new Map<string, LengthCell>()
  const clade = new Map<string, number>()
  let bins = DEFAULT_BINS
  for (const res of responses) {
    bins = res.bins ?? bins
    for (const col of res.columns) clade.set(col.id, col.n_annotations)
    for (const row of res.rows) {
      const gene = res.names[row[0]]
      const col = res.columns[row[1]]
      if (!gene || !col) continue
      cells.set(cellKey(gene.name.toLowerCase(), col.id), toCell(row))
    }
  }
  return { bins, clade, cells }
}

/** Splits clade ids into API-sized chunks, keeping order. */
export function chunkColumns<T>(items: T[], size = LENGTHS_MAX_COLUMNS): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** A request's clades from tree node ids (a node id is a taxid). */
export function columnsForNodes(
  nodeIds: string[],
): { id: string; taxids: number[] }[] {
  const out: { id: string; taxids: number[] }[] = []
  for (const id of nodeIds) {
    const taxid = Number(id)
    if (Number.isInteger(taxid) && taxid > 0) out.push({ id, taxids: [taxid] })
  }
  return out
}

/** Lower edge of bucket `i`, in bp. */
export function binStart(i: number, bins: DistributionBins = DEFAULT_BINS): number {
  const lo = Math.log10(bins.min_bp)
  const span = Math.log10(bins.max_bp) - lo
  return 10 ** (lo + (span * i) / bins.n)
}

/** Position of a length on a log axis between `lo` and `hi`, clamped to 0..1. */
export function logPosition(length: number, lo: number, hi: number): number {
  if (!(hi > lo) || !(length > 0)) return 0
  const t = (Math.log10(length) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))
  return Math.min(1, Math.max(0, t))
}

/** 850 bp, 4.2 kb, 1.3 Mb. */
export function formatBp(bp: number): string {
  if (!Number.isFinite(bp)) return "–"
  if (bp < 1000) return `${Math.round(bp)} bp`
  if (bp < 1_000_000) return `${trim(bp / 1000)} kb`
  return `${trim(bp / 1_000_000)} Mb`
}

function trim(x: number): string {
  return x >= 100 ? String(Math.round(x)) : x.toFixed(x >= 10 ? 1 : 2).replace(/\.?0+$/, "")
}

/**
 * The shared axis of one gene: the widest whisker range (5th to 95th percentile) across the
 * clades shown, so a few mis-annotated genes do not squeeze every box.
 */
export function geneAxis(cells: (LengthCell | undefined)[]): { lo: number; hi: number } | null {
  let lo = Infinity
  let hi = -Infinity
  for (const c of cells) {
    if (!c) continue
    lo = Math.min(lo, c.p5)
    hi = Math.max(hi, c.p95)
  }
  if (!Number.isFinite(lo)) return null
  if (hi <= lo) return { lo: lo / 1.5, hi: hi * 1.5 }
  // A little room so a whisker at the edge is not clipped.
  return { lo: lo / 1.15, hi: hi * 1.15 }
}

/**
 * True when the lengths form two separate groups: two peaks that each hold a good share of the
 * annotations, with a clear dip between them. Used to flag cells where the mean is misleading.
 */
export function isBimodal(hist: number[], minTotal = 10): boolean {
  const total = hist.reduce((a, b) => a + b, 0)
  if (total < minTotal) return false
  // Light smoothing so a single ragged peak is not read as two.
  const s = hist.map((_, i) => {
    const a = hist[i - 1] ?? hist[i]!
    const b = hist[i]!
    const c = hist[i + 1] ?? hist[i]!
    return (a + 2 * b + c) / 4
  })
  const peaks: number[] = []
  for (let i = 0; i < s.length; i++) {
    const left = s[i - 1] ?? -1
    const right = s[i + 1] ?? -1
    if (s[i]! > 0 && s[i]! >= left && s[i]! > right) peaks.push(i)
  }
  if (peaks.length < 2) return false
  peaks.sort((a, b) => s[b]! - s[a]!)
  const [p1, p2] = [peaks[0]!, peaks[1]!]
  const [a, b] = p1 < p2 ? [p1, p2] : [p2, p1]
  if (b - a < 3) return false
  let valley = Infinity
  for (let i = a; i <= b; i++) valley = Math.min(valley, s[i]!)
  const lower = Math.min(s[a]!, s[b]!)
  if (valley > lower * 0.5) return false
  // Mass on each side of the deepest dip must be a real share of the annotations.
  let split = a
  for (let i = a; i <= b; i++) if (s[i]! === valley) split = i
  const left = hist.slice(0, split + 1).reduce((x, y) => x + y, 0)
  const right = total - left
  return Math.min(left, right) / total >= 0.2
}

/** Plain-language summary of a cell for tooltips. */
/** Under this many annotations a violin would invent a shape: draw the median and range only. */
export const VIOLIN_MIN_N = 5

/**
 * The outline of a violin: the smoothed histogram between the axis ends, mirrored around `mid`,
 * as an SVG path (empty when there is nothing to draw). Shared by the screen and the image export.
 */
export function violinPath(
  hist: number[],
  axis: { lo: number; hi: number },
  left: number,
  plotW: number,
  mid: number,
  half: number,
): string {
  const heights = ridgeHeights(hist, binCoord(axis.lo), binCoord(axis.hi), 3, 0.9)
  if (heights.length < 2) return ""
  const step = plotW / (heights.length - 1)
  const top = heights.map((h, i) => `${(left + i * step).toFixed(1)},${(mid - h * half).toFixed(1)}`)
  const bottom = heights
    .map((h, i) => `${(left + i * step).toFixed(1)},${(mid + h * half).toFixed(1)}`)
    .reverse()
  return `M${top.join("L")}L${bottom.join("L")}Z`
}

// --- gene × clade grid ------------------------------------------------------------------------

/** Bucket coordinate of a length: bucket `i` spans `[i, i + 1]`. */
export function binCoord(length: number, bins: DistributionBins = DEFAULT_BINS): number {
  const lo = Math.log10(bins.min_bp)
  const span = Math.log10(bins.max_bp) - lo
  return ((Math.log10(Math.max(length, 1)) - lo) / span) * bins.n
}

/**
 * Heights (0..1, the cell's own maximum is 1) of a smoothed histogram sampled between the
 * bucket coordinates `from` and `to`, for drawing a ridge. A Gaussian of `sigma` buckets is laid
 * on each bucket so a handful of annotations still reads as a curve.
 */
export function ridgeHeights(
  hist: number[],
  from: number,
  to: number,
  samplesPerBin = 3,
  sigma = 0.9,
): number[] {
  const steps = Math.max(1, Math.round((to - from) * samplesPerBin))
  const out: number[] = []
  let peak = 0
  for (let s = 0; s <= steps; s++) {
    const x = from + ((to - from) * s) / steps
    let d = 0
    for (let j = Math.max(0, Math.floor(from) - 3); j <= Math.min(hist.length - 1, Math.ceil(to) + 3); j++) {
      const n = hist[j]!
      if (n <= 0) continue
      const z = (x - (j + 0.5)) / sigma
      d += n * Math.exp(-0.5 * z * z)
    }
    out.push(d)
    peak = Math.max(peak, d)
  }
  return peak > 0 ? out.map((d) => d / peak) : out
}

/** Tick values (1, 2, 5 per decade) inside a log axis, for the labels under a dot plot. */
export function logTicks(lo: number, hi: number): number[] {
  const out: number[] = []
  const start = Math.floor(Math.log10(lo))
  const end = Math.ceil(Math.log10(hi))
  for (let e = start; e <= end; e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e
      if (v >= lo && v <= hi) out.push(v)
    }
  }
  // Too many ticks crowd the labels: fall back to powers of ten.
  return out.length > 9 ? out.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9) : out
}

/**
 * A few tick values for a column header: powers of ten when the axis spans several decades,
 * otherwise 1-2-5 steps, thinned to at most `max` so the labels fit.
 */
export function axisTicks(lo: number, hi: number, max = 3): number[] {
  const all = logTicks(lo, hi)
  const decades = all.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9)
  const pool = decades.length >= 2 ? decades : all
  if (pool.length <= max) return pool
  const out: number[] = []
  for (let i = 0; i < max; i++) out.push(pool[Math.round((i * (pool.length - 1)) / (max - 1))]!)
  return [...new Set(out)]
}

// --- how the genes' axes relate ---------------------------------------------------------------

/**
 * `span`: every gene's axis is as wide (in decades) as the widest one, centred on its own data,
 * so a box means the same spread in every column. `own`: each axis fitted to its gene. `common`:
 * one axis for all genes, which makes lengths comparable across genes but crushes narrow ones.
 */
export const AXIS_MODES = ["span", "own", "common"] as const
export type AxisMode = (typeof AXIS_MODES)[number]
export const DEFAULT_AXIS_MODE: AxisMode = "span"

/** One line of help per axis mode, shown under the Length tab's toolbar. */
export const AXIS_MODE_HINT: Record<AxisMode, string> = {
  span: "Every gene's log scale is as wide as the widest one, so equal widths mean equal spread. Positions still differ between genes: read each scale under the name.",
  own: "Each gene's log scale is fitted to its own lengths, so every violin uses its full column.",
  common: "One log scale for all genes: lengths line up across columns, but genes with a narrow range look squeezed.",
}

type Axis = { lo: number; hi: number }

export function harmonizeAxes(axes: (Axis | null)[], mode: AxisMode): (Axis | null)[] {
  const present = axes.filter((a): a is Axis => a !== null)
  if (!present.length || mode === "own") return axes
  if (mode === "common") {
    const lo = Math.min(...present.map((a) => a.lo))
    const hi = Math.max(...present.map((a) => a.hi))
    return axes.map((a) => (a ? { lo, hi } : null))
  }
  const width = Math.max(...present.map((a) => Math.log10(a.hi / a.lo)))
  return axes.map((a) => {
    if (!a) return null
    const mid = (Math.log10(a.lo) + Math.log10(a.hi)) / 2
    let lo = mid - width / 2
    // Never run below 10 bp: shift the window up instead of shrinking it.
    if (lo < 1) lo = 1
    return { lo: 10 ** lo, hi: 10 ** (lo + width) }
  })
}

/** A query term as the length views need it: a plain name, or a prefix spelled out into names. */
export interface GeneTermLike {
  id: string
  name: string
  isPrefix?: boolean
  names?: string[]
}

/** A Length column: one name, or a prefix term (`seleno*`) pooling the names it covers. */
export interface LengthColumn {
  id: string
  name: string
  /** Names whose lengths the column pools (lowercased); a plain name is its own member. */
  members: string[]
}

/** One column per term, in term order: a prefix stays one column, pooling its names. */
export function lengthColumnsOfTerms(terms: readonly GeneTermLike[]): LengthColumn[] {
  const seen = new Set<string>()
  const out: LengthColumn[] = []
  for (const t of terms) {
    if (seen.has(t.id)) continue
    seen.add(t.id)
    const members = t.isPrefix ? (t.names ?? []).map((n) => n.toLowerCase()) : [t.id]
    if (members.length) out.push({ id: t.id, name: t.name, members })
  }
  return out
}

/** Every name the columns need from `/distributions`, once each. */
export function memberNames(columns: readonly LengthColumn[]): string[] {
  return [...new Set(columns.flatMap((c) => c.members))]
}

/** The value below which a share `q` of the histogram falls, at the bucket's log-midpoint. */
function histQuantile(hist: number[], q: number, bins: DistributionBins): number {
  const total = hist.reduce((a, b) => a + b, 0)
  if (total <= 0) return 0
  const target = q * total
  let cum = 0
  for (let i = 0; i < hist.length; i++) {
    cum += hist[i]!
    if (cum >= target) return Math.sqrt(binStart(i, bins) * binStart(i + 1, bins))
  }
  return binStart(hist.length, bins)
}

/**
 * Pool several cells (the names of a prefix term) into one. Counts and histograms add, exactly
 * (every cell uses the same buckets); quantiles are read off the pooled histogram, so they are
 * good to one bucket (40 per 5 decades), and min, max and mean stay exact.
 */
export function mergeLengthCells(
  cells: readonly (LengthCell | undefined)[],
  bins: DistributionBins = DEFAULT_BINS,
): LengthCell | undefined {
  const present = cells.filter((c): c is LengthCell => c != null && c.n > 0)
  if (!present.length) return undefined
  if (present.length === 1) return present[0]
  const hist = new Array(present[0]!.hist.length).fill(0)
  let n = 0
  let nMulti = 0
  let sum = 0
  for (const c of present) {
    n += c.n
    nMulti += c.nMulti
    sum += c.mean * c.n
    c.hist.forEach((v, i) => (hist[i] += v))
  }
  const q = (p: number) => histQuantile(hist, p, bins)
  return {
    n,
    nMulti,
    mean: sum / n,
    min: Math.min(...present.map((c) => c.min)),
    max: Math.max(...present.map((c) => c.max)),
    p5: q(0.05),
    p25: q(0.25),
    median: q(0.5),
    p75: q(0.75),
    p95: q(0.95),
    hist,
  }
}

/** The cell of a Length column in one clade: its own cell, or its members pooled. */
export function columnCell(
  matrix: LengthsMatrix | null | undefined,
  column: LengthColumn,
  cladeId: string,
): LengthCell | undefined {
  if (!matrix) return undefined
  if (column.members.length === 1) return matrix.cells.get(cellKey(column.members[0]!, cladeId))
  return mergeLengthCells(column.members.map((m) => matrix.cells.get(cellKey(m, cladeId))), matrix.bins)
}
