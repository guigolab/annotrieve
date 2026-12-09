import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { hitsToTsv } from "@/lib/genes/coverage"
import { triggerBlobDownload } from "@/lib/genes/sequences-download"
import { GENES_TSV_DOWNLOAD_CAP } from "@/lib/genes/ui"

/** The annotations table as a TSV (first {@link GENES_TSV_DOWNLOAD_CAP} rows). */
export function annotationsTsv(
  pipeline: AnnotationsPipelineResult,
  adapter: GenesHitsAdapter,
): { tsv: string; rows: number; truncated: boolean } {
  const kept = pipeline.annotations.slice(0, GENES_TSV_DOWNLOAD_CAP)
  const tsv = hitsToTsv(
    kept.map((a) => a.row),
    adapter.terms,
    kept.map((a) => a.k),
  )
  return {
    tsv,
    rows: kept.length,
    truncated: pipeline.annotations.length > kept.length,
  }
}

export function downloadAnnotationsTsv(
  pipeline: AnnotationsPipelineResult,
  adapter: GenesHitsAdapter,
  /** Comment lines to open the file with (`tsvCommentHeader`). */
  header = "",
): void {
  const { tsv } = annotationsTsv(pipeline, adapter)
  triggerBlobDownload(
    new Blob([header + tsv], { type: "text/tab-separated-values" }),
    "genes-hits.tsv",
  )
}
