/**
 * One dot per annotation for one gene in one clade (`/distributions/{taxid}/points`), named from
 * the annotations already loaded on the page (`/hits`): species, assembly, source, release date.
 */
import type { DistributionPointsResponse } from "@/lib/api/xrefs-types"
import type { DecodedHitRow } from "@/lib/genes/hits"
import { SOURCE_DEFS } from "@/lib/genes/ui"

/** One annotation's value: the gene's span (the mean when it has several copies). */
export interface RawPoint {
  length: number
  copies: number
  /** 0 = gene symbol, 1 = alias only. */
  via: number
}

/** A dot of the points card: the value and who it belongs to. */
export interface CardPoint extends RawPoint {
  annotationId: string
  taxid: number
  organism: string
  assemblyName: string | null
  accession: string | null
  /** Source code (1 Ensembl, 2 GenBank, 3 RefSeq). */
  source: number
  releaseDate: string | null
}

/** Merge points responses (one per taxid) by annotation id. */
export function parsePoints(responses: readonly DistributionPointsResponse[]): Map<string, RawPoint> {
  const out = new Map<string, RawPoint>()
  for (const res of responses) {
    const at = (f: string) => res.fields.indexOf(f)
    const [iId, iLen, iCopies, iVia] = [at("annotation_id"), at("length"), at("copies"), at("via")]
    for (const row of res.rows) {
      out.set(String(row[iId]), {
        length: Number(row[iLen]),
        copies: Number(row[iCopies] ?? 1),
        via: Number(row[iVia] ?? 0),
      })
    }
  }
  return out
}

/**
 * Name each point from the loaded annotations. A point whose annotation is not in the page's
 * results (an excluded clade: the points API takes no exclusions) is dropped, so the card always
 * matches the tile. Only gene-symbol points are kept (the tile's count).
 */
export function namePoints(raw: Map<string, RawPoint>, rows: ReadonlyMap<string, DecodedHitRow>): CardPoint[] {
  const out: CardPoint[] = []
  for (const [id, p] of raw) {
    if (p.via !== 0 || !(p.length > 0)) continue
    const row = rows.get(id)
    if (!row) continue
    out.push({
      ...p,
      annotationId: id,
      taxid: row.taxid,
      organism: row.organismName ?? `taxid ${row.taxid}`,
      assemblyName: row.assemblyName,
      accession: row.assemblyAccession ?? null,
      source: row.source,
      releaseDate: row.releaseDate,
    })
  }
  return out.sort((a, b) => a.length - b.length)
}

export interface PointsSummary {
  n: number
  median: number
  p25: number
  p75: number
}

function quantile(sorted: readonly number[], q: number): number {
  if (!sorted.length) return 0
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo)
}

/** Exact median and middle half of the points (sorted by length). */
export function pointsSummary(points: readonly CardPoint[]): PointsSummary {
  const v = points.map((p) => p.length)
  return { n: v.length, median: quantile(v, 0.5), p25: quantile(v, 0.25), p75: quantile(v, 0.75) }
}

/** The plot's log axis: every point, with a little room on both sides. */
export function pointsAxis(points: readonly CardPoint[]): { lo: number; hi: number } | null {
  if (!points.length) return null
  const lo = points[0]!.length
  const hi = points[points.length - 1]!.length
  if (hi <= lo) return { lo: lo / 1.5, hi: hi * 1.5 }
  return { lo: lo / 1.1, hi: hi * 1.1 }
}

/** How many points fall in [min, max]. */
export function countInRange(points: readonly CardPoint[], range: { min: number; max: number }): number {
  let n = 0
  for (const p of points) if (p.length >= range.min && p.length <= range.max) n++
  return n
}

/** A stable 0..1 from an id: a dot's vertical place, the same on every draw. */
export function hash01(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 10007) / 10007
}

const SOURCE_BY_CODE = new Map<number, { label: string; color: string }>(
  SOURCE_DEFS.map((s) => [s.code, { label: s.label, color: s.color }]),
)

export function sourceOf(code: number): { label: string; color: string } {
  return SOURCE_BY_CODE.get(code) ?? { label: "Other", color: "#94a3b8" }
}
