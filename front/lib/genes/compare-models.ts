import { listAnnotationGenes, searchLoci } from "@/lib/api/xrefs"
import type { AnnotationGeneRow, LocusRow } from "@/lib/api/xrefs-types"
import type { PinGeneInput } from "@/lib/genes/compare-store"

function uniqueLower(names: Iterable<string>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of names) {
    const id = raw.trim().toLowerCase()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export function pinInputFromGene(
  annotationId: string,
  species: string,
  source: number,
  gene: AnnotationGeneRow,
  fallbackName: string,
): PinGeneInput | null {
  if (!gene.seqid) return null
  const geneName = gene.primary_name || fallbackName
  const queryNames = uniqueLower([
    ...(gene.matches?.map((m) => m.input) ?? []),
    geneName,
    fallbackName,
  ])
  return {
    annotationId,
    localId: gene.local_id,
    species,
    source,
    geneName,
    queryNames,
    seqid: gene.seqid,
    geneStart: gene.start,
    geneEnd: gene.end,
    strand: gene.strand ?? ".",
    sourceGeneId: gene.source_gene_id ?? null,
    featureType: gene.feature_type,
    biotype: gene.biotype,
    // Matched only through an alias: no match came from the symbol namespace.
    viaAlias: Boolean(gene.matches?.length) && gene.matches!.every((m) => m.ns === "alias"),
  }
}

export interface ResolveGenesForNamesResult {
  /** First gene with a locus, keyed by lowercased queried name. */
  byName: Map<string, AnnotationGeneRow>
  /** Queried names that matched more than one gene. */
  ambiguousNames: string[]
  /** Queried names with no match (or no seqid). */
  missingNames: string[]
}

/**
 * Resolve many gene names in one annotation with a single request.
 * Groups rows by matches[].input so aliases map back to the queried name.
 */
export async function resolveGenesForNames(
  annotationId: string,
  names: string[],
  init?: RequestInit,
): Promise<ResolveGenesForNamesResult> {
  const unique = uniqueLower(names)
  const byName = new Map<string, AnnotationGeneRow>()
  const ambiguousNames: string[] = []
  const missingNames: string[] = []
  if (!unique.length) {
    return { byName, ambiguousNames, missingNames }
  }

  const res = await listAnnotationGenes(
    annotationId,
    {
      names: unique,
      limit: Math.min(200, Math.max(unique.length * 10, unique.length)),
      offset: 0,
    },
    init,
  )

  const groups = new Map<string, AnnotationGeneRow[]>()
  for (const gene of res.results) {
    const inputs = uniqueLower([
      ...(gene.matches?.map((m) => m.input) ?? []),
      gene.primary_name ?? "",
    ])
    for (const input of inputs) {
      if (!unique.includes(input)) continue
      const list = groups.get(input) ?? []
      list.push(gene)
      groups.set(input, list)
    }
  }

  for (const name of unique) {
    const rows = groups.get(name) ?? []
    const withLocus = rows.filter((g) => Boolean(g.seqid))
    if (!withLocus.length) {
      missingNames.push(name)
      continue
    }
    if (withLocus.length > 1) ambiguousNames.push(name)
    byName.set(name, withLocus[0]!)
  }

  return { byName, ambiguousNames, missingNames }
}

/** What the Compare tab found for the searched genes across a set of annotations. */
export interface CompareModelsResult {
  /** One model per gene found in each annotation (the first when several carry the name). */
  models: PinGeneInput[]
  /** Annotation ids with none of the genes placed (or whose lookup failed). */
  missing: string[]
  /** Gene names that matched more than one gene in an annotation. */
  ambiguous: number
}

export interface CompareTarget {
  annotationId: string
  species: string
  source: number
}

/** A locus row of `/loci` as a model to draw. */
export function pinInputFromLocus(t: CompareTarget, row: LocusRow, fallbackName: string): PinGeneInput | null {
  if (!row.seqid) return null
  const geneName = row.primary_name || row.symbol || fallbackName
  return {
    annotationId: row.annotation_id,
    localId: row.local_id,
    species: t.species,
    source: t.source,
    geneName,
    queryNames: uniqueLower([...(row.matched_names ?? []), geneName, fallbackName]),
    seqid: row.seqid,
    geneStart: row.start,
    geneEnd: row.end,
    strand: row.strand || ".",
    sourceGeneId: row.gene_id ?? null,
    featureType: row.feature_type,
    biotype: row.biotype,
    viaAlias: row.matched_via === "alias",
  }
}

/** Annotations asked about in one `/loci` request. */
const LOCI_CHUNK = 100
/** Rows per `/loci` page. */
const LOCI_PAGE = 1000

/** Every locus of these genes in these annotations: one request (more only when the rows run over a page). */
export async function fetchLociFor(annotationIds: string[], names: string[]): Promise<LocusRow[]> {
  const rows: LocusRow[] = []
  let cursor: string | null = null
  do {
    const page = await searchLoci({ names, annotation_ids: annotationIds, alias: "include", limit: LOCI_PAGE, cursor })
    rows.push(...(page.rows ?? []))
    cursor = page.next_cursor ?? null
  } while (cursor)
  return rows
}

/** Lookups in flight at once: the server serves 3 annotation requests at a time and refuses the rest. */
export const COMPARE_CONCURRENCY = 2

const RETRIES = 4

/** A lookup tried again, a little later each time, when the server is busy or the network blips. */
async function withRetry<T>(run: () => Promise<T>, wait: (ms: number) => Promise<void>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run()
    } catch (err) {
      if (attempt >= RETRIES) throw err
      await wait(600 * (attempt + 1))
    }
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Every searched gene in each annotation, from one `/loci` request per hundred annotations.
 * Models come annotation by annotation (the order of `targets`), genes in the order given. When
 * a name reaches several genes in one annotation the first is drawn and the name is counted as
 * ambiguous. A chunk that still fails after the retries leaves its annotations missing.
 */
export async function resolveCompareModels(
  targets: readonly CompareTarget[],
  genes: readonly string[],
  fetchLoci: (annotationIds: string[], names: string[]) => Promise<LocusRow[]> = fetchLociFor,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<CompareModelsResult> {
  const names = uniqueLower(genes)
  const rank = new Map(names.map((n, i) => [n, i]))
  const rowsByAnnotation = new Map<string, LocusRow[]>()
  const chunks: CompareTarget[][] = []
  for (let i = 0; i < targets.length; i += LOCI_CHUNK) chunks.push(targets.slice(i, i + LOCI_CHUNK))
  let next = 0
  const workers = Array.from({ length: Math.min(COMPARE_CONCURRENCY, chunks.length) }, async () => {
    while (true) {
      const c = next++
      if (c >= chunks.length) return
      const ids = chunks[c]!.map((t) => t.annotationId)
      try {
        const rows = await withRetry(() => fetchLoci(ids, names), wait)
        for (const row of rows) {
          const list = rowsByAnnotation.get(row.annotation_id) ?? []
          list.push(row)
          rowsByAnnotation.set(row.annotation_id, list)
        }
      } catch {
        // These annotations get no rows, so they count as missing below.
      }
    }
  })
  await Promise.all(workers)

  const models: PinGeneInput[] = []
  const missing: string[] = []
  let ambiguous = 0
  for (const t of targets) {
    const found: { input: PinGeneInput; order: number }[] = []
    const seenName = new Set<string>()
    const seenGene = new Set<number>()
    const rows = [...(rowsByAnnotation.get(t.annotationId) ?? [])].sort((a, b) => a.start - b.start)
    for (const row of rows) {
      const matched = (row.matched_names ?? []).map((n) => n.toLowerCase()).filter((n) => rank.has(n))
      if (!matched.length || seenGene.has(row.local_id)) continue
      const name = [...matched].sort((x, y) => rank.get(x)! - rank.get(y)!)[0]!
      if (seenName.has(name)) {
        ambiguous += 1
        continue
      }
      const input = pinInputFromLocus(t, row, name)
      if (!input) continue
      for (const n of matched) seenName.add(n)
      seenGene.add(row.local_id)
      found.push({ input, order: rank.get(name)! })
    }
    if (!found.length) missing.push(t.annotationId)
    else models.push(...found.sort((x, y) => x.order - y.order).map((f) => f.input))
  }
  return { models, missing, ambiguous }
}
