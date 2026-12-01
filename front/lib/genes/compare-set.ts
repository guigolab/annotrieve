/**
 * What Compare draws, as the user built it: whole annotations (every searched gene in them, the
 * ticked rows) and single genes of other annotations (`annotationId:localId`, from the banner).
 */
export interface CompareSet {
  /** Annotations taken whole. */
  ticked: ReadonlySet<string>
  /** Single genes, as `annotationId:localId`, of annotations not taken whole. */
  genes: ReadonlySet<string>
}

export const EMPTY_SET: CompareSet = { ticked: new Set(), genes: new Set() }

export const locusRef = (annotationId: string, localId: number) => `${annotationId}:${localId}`
export const annotationOfRef = (ref: string) => ref.slice(0, ref.lastIndexOf(":"))

/** Is this gene in the set, on its own or through its annotation? */
export function hasGene(set: CompareSet, annotationId: string, localId: number): boolean {
  return set.ticked.has(annotationId) || set.genes.has(locusRef(annotationId, localId))
}

/** How many of an annotation's genes are in: all (ticked), some, or none. */
export function stateOf(set: CompareSet, annotationId: string): "all" | "some" | "none" {
  if (set.ticked.has(annotationId)) return "all"
  for (const ref of set.genes) if (annotationOfRef(ref) === annotationId) return "some"
  return "none"
}

function dropGenesOf(genes: ReadonlySet<string>, annotationId: string): Set<string> {
  const next = new Set<string>()
  for (const ref of genes) if (annotationOfRef(ref) !== annotationId) next.add(ref)
  return next
}

/** Take an annotation whole (its single genes fold into it), or drop it entirely. */
export function setAnnotation(set: CompareSet, annotationId: string, on: boolean): CompareSet {
  const ticked = new Set(set.ticked)
  if (on) ticked.add(annotationId)
  else ticked.delete(annotationId)
  return { ticked, genes: dropGenesOf(set.genes, annotationId) }
}

/**
 * Add or remove one gene. Removing it from a whole annotation keeps the annotation's other genes
 * (`siblings`, the local ids of the annotation's searched genes) as single genes.
 */
export function toggleGene(set: CompareSet, annotationId: string, localId: number, siblings: readonly number[]): CompareSet {
  const ref = locusRef(annotationId, localId)
  if (set.ticked.has(annotationId)) {
    const ticked = new Set(set.ticked)
    ticked.delete(annotationId)
    const genes = new Set(set.genes)
    for (const s of siblings) if (s !== localId) genes.add(locusRef(annotationId, s))
    return { ticked, genes }
  }
  const genes = new Set(set.genes)
  if (genes.has(ref)) genes.delete(ref)
  else genes.add(ref)
  return { ticked: set.ticked, genes }
}

/** The set as the link carries it: whole annotations, then single genes. */
export function toTokens(set: CompareSet): string[] {
  return [...set.ticked, ...[...set.genes].filter((ref) => !set.ticked.has(annotationOfRef(ref)))]
}

/** The reverse of `toTokens`. */
export function fromTokens(tokens: readonly string[]): CompareSet {
  const ticked = new Set<string>()
  const refs: string[] = []
  for (const t of tokens) {
    if (t.includes(":")) refs.push(t)
    else ticked.add(t)
  }
  return { ticked, genes: new Set(refs.filter((r) => !ticked.has(annotationOfRef(r)))) }
}

export const isEmpty = (set: CompareSet) => set.ticked.size === 0 && set.genes.size === 0
