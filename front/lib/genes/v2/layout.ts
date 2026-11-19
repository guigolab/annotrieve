import type { LociSearchParams } from "@/lib/api/xrefs"
import type {
  SequenceAction,
  SequencesQueryBody,
} from "@/lib/api/xrefs-types"

/**
 * How the v2 results screen is arranged, by the number of genes in the query.
 * Few genes need little heatmap width, so the freed space shows the annotations list.
 */
export type ResultsLayout = "single" | "few" | "many" | "wide"

export const FEW_GENES_MAX = 5
export const MANY_GENES_MAX = 12

export function resultsLayout(termCount: number): ResultsLayout {
  if (termCount <= 1) return "single"
  if (termCount <= FEW_GENES_MAX) return "few"
  if (termCount <= MANY_GENES_MAX) return "many"
  return "wide"
}

/** Taxon label column of the heatmap, kept in sync with `genes-heatmap-table.tsx`. */
const TAXON_COL_PX = 260
const GENE_COL_PX = 60
const PANE_PADDING_PX = 24

/** Width in px of the overview pane; `null` means it takes the remaining space. */
export function overviewPaneWidth(termCount: number): number | null {
  const layout = resultsLayout(termCount)
  if (layout === "wide") return null
  if (layout === "single") return TAXON_COL_PX + 180
  return TAXON_COL_PX + termCount * GENE_COL_PX + PANE_PADDING_PX
}

/** With a handful of genes the list is always shown; with more it opens on selection. */
export function listAlwaysVisible(termCount: number): boolean {
  const layout = resultsLayout(termCount)
  return layout === "single" || layout === "few"
}

/** NCBI efetch budget the API shares across requests (requests per second). */
export const NCBI_REQUESTS_PER_SECOND = 10

/** Lower bound of the time a FASTA export takes: about one NCBI request per gene. */
export function exportSeconds(
  nGenes: number,
  rps: number = NCBI_REQUESTS_PER_SECOND,
): number {
  if (nGenes <= 0 || rps <= 0) return 0
  return Math.ceil(nGenes / rps)
}

export function formatDuration(seconds: number): string {
  if (seconds < 5) return "a few seconds"
  if (seconds < 90) return `about ${Math.round(seconds)} s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 90) return `about ${minutes} min`
  const hours = seconds / 3600
  return `about ${hours < 10 ? hours.toFixed(1) : Math.round(hours)} h`
}

/** `/sequences` body for every gene that matches the current query and kept annotations. */
export function sequencesQueryBody(
  params: LociSearchParams,
  action: SequenceAction,
): SequencesQueryBody {
  return {
    action,
    on_error: "skip",
    query: {
      names: params.names,
      include_taxids: params.include_taxids ?? null,
      exclude_taxids: params.exclude_taxids ?? null,
      alias: params.alias,
      annotation_ids: params.annotation_ids ?? null,
    },
  }
}
