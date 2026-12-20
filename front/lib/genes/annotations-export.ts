import type { HitTerm } from "@/lib/api/xrefs-types"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import type { ScoredAnnotation } from "@/lib/genes/keep"
import { triggerBlobDownload } from "@/lib/genes/sequences-download"
import { termLabel } from "@/lib/genes/term-id"
import { GENES_TSV_DOWNLOAD_CAP, SOURCE_DEFS } from "@/lib/genes/ui"

/** Species, source label and date as the page shows them; genes in the order they were typed. */
function hitsToTsv(
  annotations: ScoredAnnotation[],
  hitTerms: HitTerm[],
  /** The active genes, in typed order: a switched-off gene is not named in any row. */
  genes: ResolvedTerm[],
): string {
  const header =
    "annotation_id\tspecies\ttaxid\tassembly_name\tsource\trelease_date\tn_matched\tmatched_names\talias_only_names"
  const names = (indexes: number[] | undefined) => [
    ...new Set(
      genes
        .filter((g) => indexes?.includes(g.termIndex))
        .map((g) => (hitTerms[g.termIndex] ? termLabel(hitTerms[g.termIndex]!) : g.id)),
    ),
  ]
  const lines = annotations.map(({ row, k, speciesLabel }) =>
    [
      row.annotationId,
      speciesLabel,
      String(row.taxid),
      row.assemblyName ?? "",
      SOURCE_DEFS.find((s) => s.code === row.source)?.label ?? String(row.source),
      row.releaseDate?.slice(0, 10) ?? "",
      String(k),
      names(row.matchedTerms).join(","),
      names(row.aliasTerms).join(","),
    ].join("\t"),
  )
  return [header, ...lines].join("\n")
}

/** The annotations table as a TSV (first {@link GENES_TSV_DOWNLOAD_CAP} rows). */
export function annotationsTsv(
  pipeline: AnnotationsPipelineResult,
  adapter: GenesHitsAdapter,
  genes: ResolvedTerm[],
): { tsv: string; rows: number; truncated: boolean } {
  const kept = pipeline.annotations.slice(0, GENES_TSV_DOWNLOAD_CAP)
  return {
    tsv: hitsToTsv(kept, adapter.terms, genes),
    rows: kept.length,
    truncated: pipeline.annotations.length > kept.length,
  }
}

export function downloadAnnotationsTsv(
  pipeline: AnnotationsPipelineResult,
  adapter: GenesHitsAdapter,
  genes: ResolvedTerm[],
  /** Comment lines to open the file with (`tsvCommentHeader`). */
  header = "",
): void {
  const { tsv } = annotationsTsv(pipeline, adapter, genes)
  triggerBlobDownload(
    new Blob([header + tsv], { type: "text/tab-separated-values" }),
    "genes-hits.tsv",
  )
}
