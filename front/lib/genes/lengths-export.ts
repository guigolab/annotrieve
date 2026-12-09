/**
 * Length exports: the violin grid as shown ("All clades" and the clade rows on screen × the
 * genes) as an image, and its summary numbers as a table.
 */
import {
  axisTicks,
  formatBp,
  logPosition,
  violinPath,
  VIOLIN_MIN_N,
  type LengthCell,
} from "@/lib/genes/lengths"
import {
  ACCENT,
  BAND,
  drawRowLabel,
  escapeXml,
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

type Axis = { lo: number; hi: number }

export interface LengthsExportInput {
  columns: { name: string }[]
  rows: MatrixExportRow[]
  /** `cells[row][column]`; undefined where the gene has no length in that clade. */
  cells: (LengthCell | undefined)[][]
}

const num = (v: number) => String(Math.round(v))

/** One row per clade and gene: every summary of the violin. */
export function renderLengthsTsv({ columns, rows, cells }: LengthsExportInput): string {
  const lines = [
    [
      "taxon_id", "taxon", "rank", "gene", "n_annotations", "p5", "p25", "median", "p75", "p95", "min", "max", "mean",
      "share_several_copies",
    ].join("\t"),
  ]
  rows.forEach((row, ri) => {
    columns.forEach((col, ci) => {
      const c = cells[ri]?.[ci]
      const head = [row.id, tsvCell(row.label), tsvCell(row.rank ?? ""), tsvCell(col.name)]
      if (!c) {
        lines.push([...head, "0", "", "", "", "", "", "", "", "", ""].join("\t"))
        return
      }
      lines.push(
        [
          ...head,
          c.n,
          num(c.p5), num(c.p25), num(c.median), num(c.p75), num(c.p95), num(c.min), num(c.max), num(c.mean),
          c.n > 0 ? (c.nMulti / c.n).toFixed(4) : "0",
        ].join("\t"),
      )
    })
  })
  return `${lines.join("\n")}\n`
}

const TAXON_W = 240
const CELL_W = 170
const GAP = 6
const ROW_H = 40
const TOP = 70
const HEAD_H = 46
const FOOT = 66
const PAD = 8

/** The violin grid as an SVG, each column on its gene's axis (as the Scale set it). */
export function renderLengthsSvg({
  columns,
  rows,
  cells,
  axes,
  title,
  subtitle,
}: LengthsExportInput & { axes: (Axis | null)[]; title: string; subtitle?: string }): string {
  const stride = CELL_W + GAP
  const gridW = TAXON_W + columns.length * stride
  const width = Math.max(560, 40 + gridW)
  const bodyTop = TOP + HEAD_H
  const height = bodyTop + rows.length * ROW_H + FOOT
  const x0 = 20
  const colX = (ci: number) => x0 + TAXON_W + ci * stride
  const plotW = CELL_W - PAD * 2
  const parts = svgOpen(width, height, title, subtitle)

  parts.push(`<text x="${x0 + 4}" y="${bodyTop - 8}" font-size="11" fill="${INK_SOFT}">Clade · with gene names / in Annotrieve</text>`)
  columns.forEach((col, ci) => {
    const x = colX(ci)
    parts.push(`<text x="${x + CELL_W / 2}" y="${TOP + 14}" font-family="${MONO}" font-size="11" font-weight="600" fill="${INK}" text-anchor="middle">${escapeXml(truncateLabel(col.name.toUpperCase(), 22))}</text>`)
    const axis = axes[ci]
    if (!axis) return
    const ay = bodyTop - 14
    parts.push(`<line x1="${x + PAD}" y1="${ay}" x2="${x + CELL_W - PAD}" y2="${ay}" stroke="${INK_FAINT}"/>`)
    for (const t of axisTicks(axis.lo, axis.hi, 4)) {
      const tx = x + PAD + logPosition(t, axis.lo, axis.hi) * plotW
      parts.push(
        `<line x1="${tx}" y1="${ay}" x2="${tx}" y2="${ay + 4}" stroke="${INK_FAINT}"/>`,
        `<text x="${tx}" y="${ay + 12}" font-size="9" fill="${INK_SOFT}" text-anchor="middle">${escapeXml(formatBp(t))}</text>`,
      )
    }
  })
  parts.push(`<line x1="${x0}" y1="${bodyTop}" x2="${x0 + gridW}" y2="${bodyTop}" stroke="${RULE}"/>`)

  rows.forEach((row, ri) => {
    const y = bodyTop + ri * ROW_H
    const mid = y + ROW_H / 2
    if (row.summary) parts.push(`<rect x="${x0}" y="${y}" width="${gridW}" height="${ROW_H}" fill="${BAND}"/>`)
    else if (ri > 0) parts.push(`<line x1="${x0}" y1="${y}" x2="${x0 + gridW}" y2="${y}" stroke="${BAND}"/>`)
    parts.push(...drawRowLabel(row, x0, mid, TAXON_W))
    columns.forEach((_, ci) => {
      const c = cells[ri]?.[ci]
      const axis = axes[ci]
      const left = colX(ci) + PAD
      if (!c || !axis) {
        parts.push(`<circle cx="${colX(ci) + CELL_W / 2}" cy="${mid}" r="1.75" fill="${INK_FAINT}"/>`)
        return
      }
      const color = ACCENT
      const x = (v: number) => (left + logPosition(v, axis.lo, axis.hi) * plotW).toFixed(1)
      if (c.n < VIOLIN_MIN_N) {
        parts.push(
          `<line x1="${x(c.min)}" y1="${mid}" x2="${x(c.max)}" y2="${mid}" stroke="${color}" stroke-width="1.5"/>`,
          `<line x1="${x(c.median)}" y1="${mid - 6}" x2="${x(c.median)}" y2="${mid + 6}" stroke="${color}" stroke-width="2.5"/>`,
        )
        return
      }
      const d = violinPath(c.hist, axis, left, plotW, mid, ROW_H / 2 - 5)
      if (d) parts.push(`<path d="${d}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.2"/>`)
      const x25 = Number(x(c.p25))
      parts.push(
        `<line x1="${x(c.p5)}" y1="${mid}" x2="${x(c.p95)}" y2="${mid}" stroke="${color}"/>`,
        `<rect x="${x25}" y="${mid - 2.5}" width="${Math.max(2, Number(x(c.p75)) - x25).toFixed(1)}" height="5" rx="1.5" fill="${color}"/>`,
        `<line x1="${x(c.median)}" y1="${mid - 3.5}" x2="${x(c.median)}" y2="${mid + 3.5}" stroke="#ffffff" stroke-width="2"/>`,
      )
    })
  })

  const fy = bodyTop + rows.length * ROW_H + 22
  // Short lines: one gene makes a narrow image, and a long line would be cut off.
  const notes = [
    "Log scale. Outline: shape of the lengths; bar: middle half; white tick: median;",
    "line: 5th–95th percentile. Under 5 annotations: median and range.",
  ]
  notes.forEach((note, i) => parts.push(`<text x="${x0}" y="${fy + i * 15}" font-size="11" fill="${INK_FAINT}">${escapeXml(note)}</text>`))
  parts.push(`</svg>`)
  return parts.join("")
}
