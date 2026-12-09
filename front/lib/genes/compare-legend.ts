/**
 * What the Compare legend lists, read off the models in the view: the categories of every chosen
 * model and the shapes its drawn transcripts have.
 */
import { geneCategoryOf, type GeneCategory } from "@/lib/genes/gene-category"
import type { GffTranscript } from "@/lib/genes/gff"

/** What the search says about a gene, before its GFF slice is read. */
export interface GeneHint {
  featureType?: string | null
  biotype?: string | null
}

const NON_CODING_RNA = /(nc|lnc|linc|mi|pi|sn|sno|sca|r|t|y|vault)_?rna|antisense|ribozyme/i

const isPseudo = (gene: GeneHint) => geneCategoryOf({ feature_type: gene.featureType, biotype: gene.biotype }) === "pseudogene"

/** A drawn track: pseudogene when its gene or transcript says so, else what the transcript is. */
export function trackCategory(gene: GeneHint, transcript: GffTranscript): GeneCategory {
  if (isPseudo(gene)) return "pseudogene"
  return geneCategoryOf({ feature_type: transcript.type, biotype: transcript.biotype, hasCds: transcript.cds.length > 0 })
}

/** The category of a model not read yet; null when the gene's own record does not settle it. */
export function hintedCategory(gene: GeneHint): GeneCategory | null {
  if (isPseudo(gene)) return "pseudogene"
  if (/protein_coding/i.test(gene.biotype ?? "")) return "coding"
  if (NON_CODING_RNA.test(`${gene.featureType ?? ""} ${gene.biotype ?? ""}`)) return "non_coding"
  return null
}

export interface LegendContent {
  categories: GeneCategory[]
  intron: boolean
  exon: boolean
  utr: boolean
  cds: boolean
  /** Some exons are outlined (their transcript has CDS or UTR); otherwise they are drawn solid. */
  outlinedExons: boolean
}

const ORDER: GeneCategory[] = ["coding", "non_coding", "pseudogene"]

/**
 * Every model counts: one whose slice was read by what is drawn for it (nothing, if it has no
 * transcript), one not read yet by its gene's record. Shapes are known only once read.
 */
export function legendContent(
  models: readonly (GeneHint & { id: string })[],
  read: ReadonlyMap<string, GffTranscript | null>,
): LegendContent {
  const seen = new Set<GeneCategory>()
  const out = { intron: false, exon: false, utr: false, cds: false, outlinedExons: false }
  for (const model of models) {
    if (!read.has(model.id)) {
      const hint = hintedCategory(model)
      if (hint) seen.add(hint)
      continue
    }
    const t = read.get(model.id)
    if (!t) continue
    seen.add(trackCategory(model, t))
    if (t.introns.length || t.exons.length > 1) out.intron = true
    if (t.exons.length) out.exon = true
    if (t.utrs.length) out.utr = true
    if (t.cds.length) out.cds = true
    if (t.exons.length && (t.cds.length || t.utrs.length)) out.outlinedExons = true
  }
  return { categories: ORDER.filter((c) => seen.has(c)), ...out }
}
