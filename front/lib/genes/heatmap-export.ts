import {
  cellBackground,
  cellTextIsDark,
  interpolateHeatmapBlue,
  cellColorT,
  type NodeNameCounts,
} from "@/lib/genes/heatmap"
import {
  fillLength,
  HEATMAP_BAR_LABEL_W,
  heatmapLayout,
  shadeBase,
  trackLength,
  type HeatmapShade,
} from "@/lib/genes/heatmap-layout"
import type { CountUnit } from "@/lib/genes/view"

/** Soft cap on PNG raster pixels (width×height×scale²) to avoid OOM. */
const MAX_PNG_PIXELS = 16_000_000

/** `matrix` is the wide gene-by-taxon TSV; `tsv` is one row per taxon and gene. */
export type HeatmapExportFormat = "svg" | "png" | "tsv" | "matrix"

export interface HeatmapExportColumn {
  name: string
  id: string
  /** Annotations carrying this gene in scope; sizes the bar under the name. */
  count?: number
}

export interface HeatmapExportRow {
  id: string
  label: string
  rank: string | null
}

export interface RenderHeatmapSvgInput {
  columns: HeatmapExportColumn[]
  activeColumnCount: number
  rows: HeatmapExportRow[]
  rowCounts: NodeNameCounts[]
  /** Every annotation (or species) in each row's clade. */
  rowTotals: number[]
  unit: CountUnit
  shade: HeatmapShade
  title?: string
  /** One line under the title: grouping, scope, anything the picture cannot show. */
  subtitle?: string
}

const INK = "#0f172a"
const INK_SOFT = "#64748b"
const INK_FAINT = "#94a3b8"
const RULE = "#e2e8f0"
const EMPTY_TILE = "#f1f5f9"
const BAR_FILL = "#1e40af"
const SANS = "system-ui,-apple-system,Segoe UI,sans-serif"
const MONO = "ui-monospace,SFMono-Regular,Menlo,monospace"

const MARGIN = 20
const TOP_BLOCK = 88
const FOOTER_H = 34
/** Width of the clade-bar column in exported files. */
const BAR_COL_W = 400

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`
}

/** Deterministic thousands separators, independent of the viewer's locale. */
function fmt(n: number): string {
  return n.toLocaleString("en-US")
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function heatmapExportFilename(format: HeatmapExportFormat): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)
  if (format === "matrix") return `genes-heatmap-matrix-${stamp}.tsv`
  return `genes-heatmap-${stamp}.${format}`
}

function legendLabel(shade: HeatmapShade, unit: CountUnit) {
  const noun = unit === "species" ? "species" : "annotations"
  return shade === "clade"
    ? `Tile colour = share of all ${noun} in the clade`
    : `Tile colour = share of the clade's matched ${noun}`
}

/**
 * Build an SVG string of the heatmap for all provided rows. It draws the same grammar as
 * the screen (a tile per gene, a clade bar on the right) with the count in every tile.
 */
export function renderHeatmapSvg({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  rowTotals,
  unit,
  shade,
  title,
  subtitle,
}: RenderHeatmapSvgInput): string {
  const geneCount = columns.length
  const unitNoun = unit === "species" ? "species" : "annotations"

  let maxK = 0
  let maxTotal = 0
  rows.forEach((_, i) => {
    const counts = rowCounts[i]
    maxTotal = Math.max(maxTotal, rowTotals[i] ?? 0, counts?.n ?? 0)
    for (const k of counts?.byName ?? []) maxK = Math.max(maxK, k)
  })
  const maxCountChars = fmt(maxK).length
  const longestName = columns.reduce((m, c) => Math.max(m, c.name.length), 0)

  const base = heatmapLayout({ geneCount, viewW: 0, longestName, maxCountChars })
  const single = base.density === "single"
  // Every tile carries its number, so tiles are never narrower than that number.
  const digitsW = Math.ceil(maxCountChars * 6.4) + 10
  const cellW = single
    ? 0
    : Math.max(
        base.cellW,
        digitsW,
        base.density === "comfortable" ? 64 : 0,
        base.density === "dense" ? 26 : 0,
      )
  const { taxonW, rowH, gap, tileH, radius, rotateHeaders, showRank } = base
  const stride = cellW + gap
  const heatW = single ? 0 : geneCount * stride
  const barGap = single ? 0 : 16
  const barColW = BAR_COL_W
  const trackMax = barColW - HEATMAP_BAR_LABEL_W - 12
  const headerH = base.headerH

  const gridW = taxonW + heatW + barGap + barColW
  const width = Math.max(MARGIN * 2 + gridW, 560)
  const bodyTop = TOP_BLOCK + headerH
  const height = bodyTop + rows.length * rowH + FOOTER_H + MARGIN
  const gridX = MARGIN
  const geneX = (ci: number) => gridX + taxonW + ci * stride
  const barX = gridX + taxonW + heatW + barGap

  const maxGeneCount = columns.reduce((m, c) => Math.max(m, c.count ?? 0), 0)

  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${SANS}">`,
  )
  if (title) parts.push(`<title>${escapeXml(title)}</title>`)
  parts.push(`<rect width="100%" height="100%" fill="#ffffff"/>`)

  // Title block
  parts.push(
    `<text x="${MARGIN}" y="30" font-size="15" font-weight="600" fill="${INK}">${escapeXml(
      title ?? "Gene distribution heatmap",
    )}</text>`,
  )
  if (subtitle) {
    parts.push(
      `<text x="${MARGIN}" y="50" font-size="11" fill="${INK_SOFT}">${escapeXml(subtitle)}</text>`,
    )
  }

  // Legend: tile swatches (when there are tiles) and the bar key
  const legendY = 72
  let legendX = MARGIN
  if (!single) {
    const label = legendLabel(shade, unit)
    parts.push(
      `<text x="${legendX}" y="${legendY}" font-size="11" fill="${INK_SOFT}">${escapeXml(label)}</text>`,
    )
    legendX += Math.ceil(label.length * 5.7) + 14
    const stops = [0.02, 0.1, 0.25, 0.5, 0.75, 1]
    stops.forEach((frac, i) => {
      const t = cellColorT(frac * 100, 100) ?? 0
      parts.push(
        `<rect x="${legendX + i * 16}" y="${legendY - 9}" width="16" height="10" fill="${interpolateHeatmapBlue(t)}"/>`,
      )
    })
    legendX += stops.length * 16 + 8
    parts.push(
      `<text x="${legendX}" y="${legendY}" font-size="11" fill="${INK_FAINT}">few → all</text>`,
    )
    legendX += 64
  }
  parts.push(
    `<rect x="${legendX}" y="${legendY - 8}" width="40" height="8" rx="4" fill="${EMPTY_TILE}"/>`,
    `<rect x="${legendX}" y="${legendY - 8}" width="22" height="8" rx="4" fill="${BAR_FILL}"/>`,
    `<text x="${legendX + 48}" y="${legendY}" font-size="11" fill="${INK_SOFT}">Bar = clade total, fill = ${single ? "matches the gene" : "matches any gene"}</text>`,
  )

  // Header: corner label, gene names with a prevalence bar, clade-bar heading
  const headBase = TOP_BLOCK + headerH
  parts.push(
    `<text x="${gridX + 4}" y="${headBase - 8}" font-size="11" fill="${INK_SOFT}">Clade</text>`,
  )
  columns.forEach((col, ci) => {
    if (single) return
    const x0 = geneX(ci)
    const barW = maxGeneCount > 0
      ? Math.max(2, Math.round(((col.count ?? 0) / maxGeneCount) * (cellW - 4)))
      : 0
    const barY = headBase - 6
    if (barW > 0 && col.count != null) {
      parts.push(
        `<rect x="${x0 + 2}" y="${barY}" width="${barW}" height="3" rx="1.5" fill="${INK_FAINT}"/>`,
      )
    }
    // Same casing as the on-screen header.
    const label = truncateLabel(
      col.name.toUpperCase(),
      rotateHeaders ? 18 : Math.max(4, Math.floor((cellW - 4) / 7)),
    )
    if (rotateHeaders) {
      const x = x0 + cellW / 2 + 4
      const y = barY - 6
      parts.push(
        `<text x="${x}" y="${y}" font-family="${MONO}" font-size="11" font-weight="600" fill="${INK}" transform="rotate(-90 ${x} ${y})">${escapeXml(label)}</text>`,
      )
    } else {
      parts.push(
        `<text x="${x0 + cellW / 2}" y="${barY - 8}" font-family="${MONO}" font-size="11" font-weight="600" fill="${INK}" text-anchor="middle">${escapeXml(label)}</text>`,
      )
    }
  })
  if (single) {
    parts.push(
      `<text x="${barX + 4}" y="${headBase - 22}" font-family="${MONO}" font-size="11" font-weight="600" fill="${INK}">${escapeXml(
        truncateLabel((columns[0]?.name ?? "").toUpperCase(), 32),
      )}</text>`,
    )
  }
  parts.push(
    `<text x="${barX + 4}" y="${headBase - 8}" font-size="11" fill="${INK_SOFT}">${single ? "" : "Matched of clade total · "}${unitNoun}</text>`,
  )
  parts.push(
    `<line x1="${gridX}" y1="${bodyTop}" x2="${gridX + gridW}" y2="${bodyTop}" stroke="${RULE}"/>`,
  )

  // Rows
  rows.forEach((row, ri) => {
    const counts = rowCounts[ri] ?? { n: 0, byName: [] }
    const total = Math.max(rowTotals[ri] ?? 0, counts.n)
    const colourBase = shadeBase(shade, counts.n, total)
    const y0 = bodyTop + ri * rowH
    const tileY = y0 + gap / 2
    const midY = y0 + rowH / 2

    if (ri > 0) {
      parts.push(
        `<line x1="${gridX}" y1="${y0}" x2="${gridX + gridW}" y2="${y0}" stroke="#f1f5f9"/>`,
      )
    }

    const nameChars = Math.floor((taxonW - 16) / 6.6)
    const name = truncateLabel(row.label, Math.max(8, nameChars))
    if (showRank && row.rank) {
      parts.push(
        `<text x="${gridX + 4}" y="${midY - 2}" font-size="12" font-weight="600" fill="${INK}">${escapeXml(name)}</text>`,
        `<text x="${gridX + 4}" y="${midY + 12}" font-size="11" fill="${INK_SOFT}">${escapeXml(row.rank)}</text>`,
      )
    } else {
      parts.push(
        `<text x="${gridX + 4}" y="${midY + 4}" font-size="12" font-weight="600" fill="${INK}">${escapeXml(name)}</text>`,
      )
    }

    if (!single) {
      columns.forEach((_, ci) => {
        const idx = ci < activeColumnCount ? ci : -1
        const k = idx >= 0 ? (counts.byName[idx] ?? 0) : 0
        const x = geneX(ci)
        const hasValue = k > 0
        const bg = hasValue ? (cellBackground(k, colourBase) ?? EMPTY_TILE) : EMPTY_TILE
        parts.push(
          `<rect x="${x}" y="${tileY}" width="${cellW}" height="${tileH}" rx="${radius}" fill="${bg}"/>`,
        )
        // The count goes in every tile, including the zeros, so the file stands alone.
        const textFill = hasValue
          ? cellTextIsDark(k, colourBase)
            ? INK
            : "#ffffff"
          : INK_FAINT
        parts.push(
          `<text x="${x + cellW / 2}" y="${tileY + tileH / 2 + 3.5}" font-size="${base.density === "dense" ? 10 : 11}" font-weight="${hasValue ? 600 : 400}" fill="${textFill}" text-anchor="middle">${fmt(k)}</text>`,
        )
      })
    }

    // Clade bar: track = clade size against the biggest clade, fill = matched
    const track = trackLength(total, maxTotal, trackMax)
    const fill = fillLength(counts.n, total, track)
    parts.push(
      `<rect x="${barX + 4}" y="${midY - 5}" width="${track}" height="10" rx="5" fill="${EMPTY_TILE}"/>`,
    )
    if (fill > 0) {
      parts.push(
        `<rect x="${barX + 4}" y="${midY - 5}" width="${fill}" height="10" rx="5" fill="${BAR_FILL}"/>`,
      )
    }
    parts.push(
      `<text x="${barX + 4 + track + 10}" y="${midY + 4}" font-size="12" fill="${INK_SOFT}"><tspan font-weight="600" fill="${INK}">${fmt(counts.n)}</tspan> / ${fmt(total)}</text>`,
    )
  })

  // Footer
  const footY = bodyTop + rows.length * rowH + 22
  parts.push(
    `<text x="${MARGIN}" y="${footY}" font-size="11" fill="${INK_FAINT}">${escapeXml(
      single
        ? `Each row: ${unitNoun} with the gene, of all ${unitNoun} in the clade.`
        : `Each tile: ${unitNoun} with that gene. Bar: ${unitNoun} matching any gene, of all ${unitNoun} in the clade.`,
    )}</text>`,
  )

  parts.push(`</svg>`)
  return parts.join("")
}

export function downloadHeatmapSvg(svg: string, filename: string) {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
  triggerDownload(blob, filename)
}

/** Cap raster scale so huge heatmaps still export without OOM; SVG stays full-fidelity. */
export function heatmapPngExportScale(
  width: number,
  height: number,
  requested = 2,
): number {
  const area = Math.max(1, width) * Math.max(1, height)
  if (area >= MAX_PNG_PIXELS) return 1
  const maxScale = Math.sqrt(MAX_PNG_PIXELS / area)
  return Math.max(1, Math.min(requested, maxScale))
}

export async function downloadHeatmapPng(
  svg: string,
  filename: string,
  scale = 2,
): Promise<void> {
  const match = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
  const width = match ? Number(match[1]) : 800
  const height = match ? Number(match[2]) : 600
  const effectiveScale = heatmapPngExportScale(width, height, scale)

  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
  const url = URL.createObjectURL(blob)

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error("Failed to load heatmap SVG"))
      image.src = url
    })

    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(width * effectiveScale))
    canvas.height = Math.max(1, Math.round(height * effectiveScale))
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas unavailable")
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG encode failed"))),
        "image/png",
      )
    })
    triggerDownload(pngBlob, filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}

interface TsvInput {
  columns: { name: string }[]
  rows: HeatmapExportRow[]
  rowCounts: NodeNameCounts[]
  rowTotals: number[]
  unit: CountUnit
}

function tsvCell(text: string): string {
  return text.replace(/[\t\r\n]+/g, " ")
}

function ratio(part: number, whole: number): string {
  return whole > 0 ? (part / whole).toFixed(4) : "0"
}

/**
 * Long-form TSV, one row per taxon and gene: loads straight into R or pandas.
 * `clade_total` is every annotation (or species) in the clade, `matched_any` those that
 * match at least one gene in the set, `k` those that match this gene.
 */
export function renderHeatmapTsv(opts: TsvInput): string {
  const lines = [
    [
      "taxon_id",
      "taxon",
      "rank",
      "unit",
      "clade_total",
      "matched_any",
      "gene",
      "k",
      "frac_clade",
      "frac_matched",
    ].join("\t"),
  ]
  opts.rows.forEach((row, i) => {
    const counts = opts.rowCounts[i]
    const matchedAny = counts?.n ?? 0
    const total = Math.max(opts.rowTotals[i] ?? 0, matchedAny)
    opts.columns.forEach((col, j) => {
      const k = counts?.byName[j] ?? 0
      lines.push(
        [
          row.id,
          tsvCell(row.label),
          tsvCell(row.rank ?? ""),
          opts.unit,
          total,
          matchedAny,
          tsvCell(col.name),
          k,
          ratio(k, total),
          ratio(k, matchedAny),
        ].join("\t"),
      )
    })
  })
  return `${lines.join("\n")}\n`
}

/** Wide TSV: one row per taxon, one column per gene (the matrix as drawn). */
export function renderHeatmapMatrixTsv(opts: TsvInput): string {
  const header = [
    "taxon_id",
    "taxon",
    "rank",
    "unit",
    "clade_total",
    "matched_any",
    ...opts.columns.map((c) => tsvCell(c.name)),
  ]
  const lines = [header.join("\t")]
  opts.rows.forEach((row, i) => {
    const counts = opts.rowCounts[i]
    const matchedAny = counts?.n ?? 0
    const total = Math.max(opts.rowTotals[i] ?? 0, matchedAny)
    lines.push(
      [
        row.id,
        tsvCell(row.label),
        tsvCell(row.rank ?? ""),
        opts.unit,
        total,
        matchedAny,
        ...opts.columns.map((_, j) => counts?.byName[j] ?? 0),
      ].join("\t"),
    )
  })
  return `${lines.join("\n")}\n`
}

export function downloadHeatmapTsv(tsv: string, filename: string, header = ""): void {
  const blob = new Blob([header + tsv], { type: "text/tab-separated-values;charset=utf-8" })
  triggerDownload(blob, filename)
}
