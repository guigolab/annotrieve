import { listAnnotationGenes } from "@/lib/api/xrefs"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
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

/** What the Compare tab found for one gene across a set of annotations. */
export interface CompareModelsResult {
  /** One model per annotation that has the gene (the first when several carry the name). */
  models: PinGeneInput[]
  /** Annotation ids with no gene of that name, or none with a locus. */
  missing: string[]
  /** Annotations where the name matched more than one gene. */
  ambiguous: number
}

export interface CompareTarget {
  annotationId: string
  species: string
  source: number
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
 * The gene in each annotation, a couple of requests at a time. `lookup` fetches one annotation's
 * genes and is where a cache sits; one that still fails after the retries counts as missing.
 */
export async function resolveCompareModels(
  targets: readonly CompareTarget[],
  gene: string,
  lookup: (annotationId: string, name: string) => Promise<ResolveGenesForNamesResult> = (id, name) =>
    resolveGenesForNames(id, [name]),
  wait: (ms: number) => Promise<void> = sleep,
): Promise<CompareModelsResult> {
  const name = gene.trim().toLowerCase()
  const slots: (PinGeneInput | "missing" | "ambiguous")[] = new Array(targets.length)
  const flags = new Array<boolean>(targets.length).fill(false)
  let next = 0
  const workers = Array.from({ length: Math.min(COMPARE_CONCURRENCY, targets.length) }, async () => {
    while (true) {
      const i = next++
      if (i >= targets.length) return
      const t = targets[i]!
      try {
        const r = await withRetry(() => lookup(t.annotationId, name), wait)
        const g = r.byName.get(name)
        const input = g ? pinInputFromGene(t.annotationId, t.species, t.source, g, name) : null
        slots[i] = input ?? "missing"
        flags[i] = r.ambiguousNames.includes(name)
      } catch {
        slots[i] = "missing"
      }
    }
  })
  await Promise.all(workers)
  const models: PinGeneInput[] = []
  const missing: string[] = []
  let ambiguous = 0
  slots.forEach((s, i) => {
    if (s === "missing" || s == null) missing.push(targets[i]!.annotationId)
    else if (typeof s === "object") {
      models.push(s)
      if (flags[i]) ambiguous += 1
    }
  })
  return { models, missing, ambiguous }
}
