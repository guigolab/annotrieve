/**
 * Presence exports: the heatmap as shown ("All clades" and the clade rows on screen × the genes)
 * as an image, and as two tables. Tiles are a share of the clade's annotations (or species) whose
 * GFF carries gene names; the clade size under each name is "with gene names / in Annotrieve".
 */
import { cellBackground, cellTextIsDark, cellColorT, interpolateHeatmapBlue, type NodeNameCounts } from "@/lib/genes/heatmap"
import { formatShare } from "@/lib/genes/heatmap-layout"
import {
  ACCENT,
  BAND,
  drawRowLabel,
  escapeXml,
  fmt,
  INK,
  INK_FAINT,
  INK_SOFT,
  MONO,
  RULE,
  svgOpen,
  truncateLabel,
  tsvCell,
  type MatrixExportRow,
} from "@/lib/genes/svg-export"
import type { CountUnit } from "@/lib/genes/view"

export interface HeatmapExportInput {
  columns: { name: string }[]
  rows: MatrixExportRow[]
  /** Per row, in column order: found by symbol (`byName`) and alias only (`aliasByName`). */
  rowCounts: NodeNameCounts[]
  /** Per row: the tiles' denominator (named, or the clade's size without coverage). */
  bases: number[]
  unit: CountUnit
  title: string
  subtitle?: string
}

const TAXON_W = 240
const ROW_H = 34
const TILE_H = 28
const GAP = 4
const BAR_W = 360
const TOP = 104
const FOOT = 66

function noun(unit: CountUnit) {
  return unit === "species" ? "species" : "annotations"
}

/** The heatmap as an SVG: the same tiles and labels as the screen, each share printed. */
export function renderHeatmapSvg({ columns, rows, rowCounts, bases, unit, title, subtitle }: HeatmapExportInput): string {
  const single = columns.length === 1
  const longest = columns.reduce((m, c) => Math.max(m, c.name.length), 0)
  const cellW = single ? 0 : columns.length > 12 ? 44 : Math.min(120, Math.max(56, longest * 7 + 12))
  const rotate = !single && cellW < 56
  const headerH = rotate ? Math.min(124, Math.max(64, Math.min(longest, 18) * 7 + 24)) : 30
  const stride = cellW + GAP
  const gridW = TAXON_W + (single ? BAR_W : columns.length * stride)
  const width = Math.max(560, 40 + gridW)
  // One gene has no colour legend, so its header starts higher.
  const top = single ? 64 : TOP
  const bodyTop = top + headerH
  const height = bodyTop + rows.length * ROW_H + FOOT
  const x0 = 20
  const geneX = (ci: number) => x0 + TAXON_W + ci * stride
  const parts = svgOpen(width, height, title, subtitle)

  // Legend: the colour scale and the match states.
  const ly = 72
  if (!single) {
    parts.push(`<text x="${x0}" y="${ly}" font-size="11" fill="${INK_SOFT}">Tile: share of the clade's ${noun(unit)} whose GFF carries gene names</text>`)
    // A second line: a few genes make a narrow image, and one long line would be cut off.
    const sy = ly + 18
    const lx = x0
    ;[0.02, 0.1, 0.25, 0.5, 0.75, 1].forEach((f, i) => {
      parts.push(`<rect x="${lx + i * 16}" y="${sy - 9}" width="16" height="10" fill="${interpolateHeatmapBlue(cellColorT(f * 100, 100) ?? 0)}"/>`)
    })
    parts.push(`<text x="${lx + 104}" y="${sy}" font-size="11" fill="${INK_FAINT}">few → all · outline: alias only</text>`)
  }

  // Header
  parts.push(`<text x="${x0 + 4}" y="${bodyTop - 8}" font-size="11" fill="${INK_SOFT}">Clade · with gene names / in Annotrieve</text>`)
  columns.forEach((col, ci) => {
    if (single) return
    const label = truncateLabel(col.name.toUpperCase(), rotate ? 18 : Math.max(4, Math.floor((cellW - 4) / 7)))
    if (rotate) {
      const x = geneX(ci) + cellW / 2 + 4
      const y = bodyTop - 8
      parts.push(`<text x="${x}" y="${y}" font-family="${MONO}" font-size="11" font-weight="600" fill="${INK}" transform="rotate(-90 ${x} ${y})">${escapeXml(label)}</text>`)
    } else {
      parts.push(`<text x="${geneX(ci) + cellW / 2}" y="${bodyTop - 8}" font-family="${MONO}" font-size="11" font-weight="600" fill="${INK}" text-anchor="middle">${escapeXml(label)}</text>`)
    }
  })
  if (single) {
    parts.push(`<text x="${geneX(0) + 4}" y="${bodyTop - 8}" font-family="${MONO}" font-size="11" font-weight="600" fill="${INK}">${escapeXml(truncateLabel((columns[0]?.name ?? "").toUpperCase(), 32))}</text>`)
  }
  parts.push(`<line x1="${x0}" y1="${bodyTop}" x2="${x0 + gridW}" y2="${bodyTop}" stroke="${RULE}"/>`)

  rows.forEach((row, ri) => {
    const counts = rowCounts[ri] ?? { n: 0, byName: [] }
    const base = Math.max(bases[ri] ?? 0, 0)
    const y = bodyTop + ri * ROW_H
    const mid = y + ROW_H / 2
    if (row.summary) parts.push(`<rect x="${x0}" y="${y}" width="${gridW}" height="${ROW_H}" fill="${BAND}"/>`)
    else if (ri > 0) parts.push(`<line x1="${x0}" y1="${y}" x2="${x0 + gridW}" y2="${y}" stroke="${BAND}"/>`)
    parts.push(...drawRowLabel(row, x0, mid, TAXON_W))
    const unsearchable = row.counts.named === 0

    if (single) {
      const k = counts.byName[0] ?? 0
      const track = BAR_W - 120
      const fill = base > 0 && k > 0 ? Math.max(2, Math.round((track * k) / base)) : 0
      const bx = geneX(0) + 4
      parts.push(`<rect x="${bx}" y="${mid - 5}" width="${track}" height="10" rx="5" fill="${BAND}" stroke="${RULE}"/>`)
      if (fill) parts.push(`<rect x="${bx}" y="${mid - 5}" width="${fill}" height="10" rx="5" fill="${ACCENT}"/>`)
      parts.push(`<text x="${bx + track + 8}" y="${mid + 4}" font-size="11" fill="${INK_SOFT}"><tspan font-weight="600" fill="${INK}">${fmt(k)}</tspan> / ${fmt(base)} (${escapeXml(formatShare(k, base))})</text>`)
      return
    }
    columns.forEach((_, ci) => {
      const k = counts.byName[ci] ?? 0
      const alias = counts.aliasByName?.[ci] ?? 0
      const x = geneX(ci)
      const ty = y + (ROW_H - TILE_H) / 2
      if (k > 0) {
        parts.push(`<rect x="${x}" y="${ty}" width="${cellW}" height="${TILE_H}" rx="3" fill="${cellBackground(k, base) ?? BAND}"/>`)
        parts.push(`<text x="${x + cellW / 2}" y="${mid + 4}" font-size="10" font-weight="600" fill="${cellTextIsDark(k, base) ? INK : "#ffffff"}" text-anchor="middle">${escapeXml(formatShare(k, base))}</text>`)
      } else if (alias > 0) {
        parts.push(`<rect x="${x + 1}" y="${ty + 1}" width="${cellW - 2}" height="${TILE_H - 2}" rx="3" fill="none" stroke="${ACCENT}" stroke-width="2"/>`)
      } else if (unsearchable) {
        parts.push(`<rect x="${x}" y="${ty}" width="${cellW}" height="${TILE_H}" rx="3" fill="none" stroke="${RULE}" stroke-dasharray="3 3"/>`)
      } else {
        parts.push(`<circle cx="${x + cellW / 2}" cy="${mid}" r="1.75" fill="${INK_FAINT}"/>`)
      }
    })
  })

  const fy = bodyTop + rows.length * ROW_H + 22
  const notes = [
    "Name match, not orthology: symbols written in GFF files.",
    single ? `Bar: share of the clade's ${noun(unit)} whose GFF carries gene names.` : "Dot: not found as a symbol; dashed: no gene names in that clade's GFFs.",
  ]
  notes.forEach((note, i) => parts.push(`<text x="${x0}" y="${fy + i * 15}" font-size="11" fill="${INK_FAINT}">${escapeXml(note)}</text>`))
  parts.push(`</svg>`)
  return parts.join("")
}

interface TsvInput {
  columns: { name: string }[]
  rows: MatrixExportRow[]
  rowCounts: NodeNameCounts[]
  bases: number[]
  unit: CountUnit
}

const num = (v: number | null) => (v == null ? "" : String(v))

/** Long table: one row per clade and gene. */
export function renderHeatmapTsv({ columns, rows, rowCounts, bases, unit }: TsvInput): string {
  const lines = [
    ["taxon_id", "taxon", "rank", "unit", "gene", "found", "alias_only", "with_gene_names", "in_annotrieve", "share"].join("\t"),
  ]
  rows.forEach((row, i) => {
    const counts = rowCounts[i]
    const base = bases[i] ?? 0
    columns.forEach((col, j) => {
      const k = counts?.byName[j] ?? 0
      lines.push(
        [
          row.id,
          tsvCell(row.label),
          tsvCell(row.rank ?? ""),
          unit,
          tsvCell(col.name),
          k,
          counts?.aliasByName?.[j] ?? 0,
          num(row.counts.named),
          row.counts.catalogue,
          base > 0 ? (k / base).toFixed(4) : "",
        ].join("\t"),
      )
    })
  })
  return `${lines.join("\n")}\n`
}

/** Wide table: one row per clade, one column per gene (found as a symbol). */
export function renderHeatmapMatrixTsv({ columns, rows, rowCounts, unit }: TsvInput): string {
  const lines = [
    ["taxon_id", "taxon", "rank", "unit", "with_gene_names", "in_annotrieve", ...columns.map((c) => tsvCell(c.name))].join("\t"),
  ]
  rows.forEach((row, i) => {
    const counts = rowCounts[i]
    lines.push(
      [
        row.id,
        tsvCell(row.label),
        tsvCell(row.rank ?? ""),
        unit,
        num(row.counts.named),
        row.counts.catalogue,
        ...columns.map((_, j) => counts?.byName[j] ?? 0),
      ].join("\t"),
    )
  })
  return `${lines.join("\n")}\n`
}
