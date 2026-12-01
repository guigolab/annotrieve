import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { ScoredAnnotation } from "@/lib/genes/keep"

/** The banner lists at most this many genes of one annotation. */
export const BANNER_GENES_MAX = 200

/** The searched genes this annotation has: by symbol or as an alias. */
export function termsOfAnnotation(item: ScoredAnnotation, terms: readonly ResolvedTerm[]): ResolvedTerm[] {
  const matched = new Set(item.row.matchedTerms)
  const alias = new Set(item.row.aliasTerms ?? [])
  return terms.filter((t) => matched.has(t.termIndex) || alias.has(t.termIndex))
}

/** The searched name a gene row answers to (the Compare tab's gene chips use these names). */
export function termOfGene(gene: AnnotationGeneRow, terms: readonly ResolvedTerm[]): ResolvedTerm | null {
  const byName = new Map(terms.map((t) => [t.name.toLowerCase(), t]))
  for (const m of gene.matches ?? []) {
    const t = byName.get(m.input.toLowerCase())
    if (t) return t
  }
  const own = gene.primary_name ? byName.get(gene.primary_name.toLowerCase()) : undefined
  return own ?? null
}

/** Genes in the order the search was typed, then by position. */
export function orderBannerGenes(genes: readonly AnnotationGeneRow[], terms: readonly ResolvedTerm[]): AnnotationGeneRow[] {
  const rank = new Map(terms.map((t, i) => [t.name.toLowerCase(), i]))
  const key = (g: AnnotationGeneRow) => {
    const t = termOfGene(g, terms)
    return t ? (rank.get(t.name.toLowerCase()) ?? terms.length) : terms.length
  }
  return [...genes].sort((a, b) => key(a) - key(b) || a.seqid.localeCompare(b.seqid) || a.start - b.start)
}

/** Ensembl descriptions end with "[Source:HGNC Symbol;Acc:…]", which only adds noise. */
export function cleanProse(prose: string | null | undefined): string {
  return prose ? prose.replace(/\s*\[Source:.*$/i, "").trim() : ""
}
