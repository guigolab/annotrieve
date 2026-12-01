import { DATABASE_COLORS } from "@/lib/constants/annotation-sources"

/** Source toggle pills on the Genes filter bar. */
export const SOURCE_DEFS = [
  { code: 1, label: "Ensembl", color: DATABASE_COLORS.Ensembl },
  { code: 3, label: "RefSeq", color: DATABASE_COLORS.RefSeq },
  { code: 2, label: "GenBank", color: DATABASE_COLORS.GenBank },
  // TOGA2 ortholog projections (Hiller Lab), Annotrieve's CommunityRegistry.
  { code: 4, label: "CommunityRegistry", color: DATABASE_COLORS.CommunityRegistry },
] as const

/** Soft cap for client-side hits TSV download. */
export const GENES_TSV_DOWNLOAD_CAP = 10_000

/** Example gene sets shown on the empty landing state. */
export const EXAMPLE_GENE_SETS: { label: string; names: string[] }[] = [
  { label: "Cancer genes", names: ["TP53", "BRCA1", "EGFR"] },
  { label: "Housekeeping", names: ["GAPDH", "ACTB", "RPL13A"] },
  { label: "Selenoproteins", names: ["seleno*"] },
]
