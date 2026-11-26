/**
 * What the Presence and Length image/table exports share: the row model, text helpers, the
 * light palette (files are always light) and the download plumbing.
 */
import { cladeSizeText, type CladeCounts } from "@/lib/genes/clade-counts"

/** One clade row of an export, in the order shown on screen ("All clades" first). */
export interface MatrixExportRow {
  id: string
  label: string
  rank: string | null
  /** Indent level in the tree (0 for roots and "All clades"). */
  depth: number
  counts: CladeCounts
  /** The "All clades" row. */
  summary?: boolean
}

export const INK = "#0f172a"
export const INK_SOFT = "#64748b"
export const INK_FAINT = "#94a3b8"
export const RULE = "#e2e8f0"
export const BAND = "#f1f5f9"
export const ACCENT = "#2563eb"
export const AMBER = "#d97706"
export const SANS = "system-ui,-apple-system,Segoe UI,sans-serif"
export const MONO = "ui-monospace,SFMono-Regular,Menlo,monospace"

/** Soft cap on PNG raster pixels (width×height×scale²) to avoid running out of memory. */
const MAX_PNG_PIXELS = 16_000_000

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

export function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`
}

/** Deterministic thousands separators, independent of the viewer's locale. */
export function fmt(n: number): string {
  return n.toLocaleString("en-US")
}

export function tsvCell(text: string): string {
  return text.replace(/[\t\r\n]+/g, " ")
}

/** "kingdom · 5,696 / 8,956", the second line of a clade label. */
export function rowSubline(row: MatrixExportRow): string {
  const size = cladeSizeText(row.counts)
  return row.rank && !row.summary ? `${row.rank} · ${size}` : size
}

/** The clade column of an image export: name (indented), then rank · size. */
export function drawRowLabel(row: MatrixExportRow, x: number, midY: number, width: number): string[] {
  const indent = Math.min(row.depth, 8) * 12
  const name = truncateLabel(row.label, Math.max(8, Math.floor((width - indent - 12) / 6.6)))
  return [
    `<text x="${x + 4 + indent}" y="${midY - 2}" font-size="12" font-weight="600" fill="${INK}">${escapeXml(name)}</text>`,
    `<text x="${x + 4 + indent}" y="${midY + 11}" font-size="10" fill="${INK_SOFT}">${escapeXml(rowSubline(row))}</text>`,
  ]
}

/** `genes-<kind>-2026-11-26T10-04-00.<ext>` */
export function exportFilename(kind: string, ext: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)
  return `genes-${kind}-${stamp}.${ext}`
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

export function downloadSvg(svg: string, filename: string) {
  triggerDownload(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), filename)
}

export function downloadTsv(tsv: string, filename: string, header = ""): void {
  triggerDownload(new Blob([header + tsv], { type: "text/tab-separated-values;charset=utf-8" }), filename)
}

/** Cap the raster scale so huge images still export; SVG stays full-fidelity. */
export function pngExportScale(width: number, height: number, requested = 2): number {
  const area = Math.max(1, width) * Math.max(1, height)
  if (area >= MAX_PNG_PIXELS) return 1
  const maxScale = Math.sqrt(MAX_PNG_PIXELS / area)
  return Math.max(1, Math.min(requested, maxScale))
}

export async function downloadPng(svg: string, filename: string, scale = 2): Promise<void> {
  const match = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
  const width = match ? Number(match[1]) : 800
  const height = match ? Number(match[2]) : 600
  const effectiveScale = pngExportScale(width, height, scale)
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }))
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error("Failed to load the SVG"))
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
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encode failed"))), "image/png")
    })
    triggerDownload(png, filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Open an SVG document with a white page, a title and a one-line subtitle. */
export function svgOpen(width: number, height: number, title: string, subtitle?: string): string[] {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${SANS}">`,
    `<title>${escapeXml(title)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    `<text x="20" y="30" font-size="15" font-weight="600" fill="${INK}">${escapeXml(title)}</text>`,
    subtitle ? `<text x="20" y="50" font-size="11" fill="${INK_SOFT}">${escapeXml(subtitle)}</text>` : "",
  ]
}
