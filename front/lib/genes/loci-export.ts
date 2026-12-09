import type { LociSearchParams } from "@/lib/api/xrefs"

/** The server accepts at most this many `annotation_ids` per request. */
export const LOCI_MAX_ANNOTATION_IDS = 5000

export interface LociExportPlan {
  params: LociSearchParams
  /** The table is narrowed by source/coverage/keep/search/taxon and the ids are sent. */
  restrictedToVisible: boolean
  /**
   * The table is narrowed but has more rows than the server takes ids for, so the export
   * covers the whole gene set and scope instead.
   */
  filtersDropped: boolean
  /** `get` streams as a plain link; `post` carries the ids and is read into memory. */
  method: "get" | "post"
}

/**
 * Decide what a locus export should ask for. The export follows the table: the active gene
 * terms (prefix terms included) and the taxon scope, restricted to the annotations currently
 * shown when the table is narrowed.
 */
export function planLociExport(opts: {
  /** Active (non-excluded) terms; a prefix term is `seleno*`. */
  names: string[]
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Annotation ids in the table right now. */
  visibleIds: string[]
  /** Annotations that match the active terms in the current taxon scope, before table filters. */
  scopeTotal: number
  /** off drops genes reached only through an alias. */
  alias?: "off" | "suggest" | "include"
  flankBp?: number
}): LociExportPlan {
  const visible = new Set(opts.visibleIds)
  const narrowed = visible.size > 0 && visible.size < opts.scopeTotal
  const tooMany = narrowed && visible.size > LOCI_MAX_ANNOTATION_IDS
  const restricted = narrowed && !tooMany
  const params: LociSearchParams = {
    names: opts.names,
    include_taxids: opts.includeTaxids.length ? opts.includeTaxids : null,
    exclude_taxids: opts.excludeTaxids.length ? opts.excludeTaxids : null,
    alias: opts.alias,
    flank_bp: opts.flankBp,
    annotation_ids: restricted ? [...visible] : null,
  }
  return {
    params,
    restrictedToVisible: restricted,
    filtersDropped: tooMany,
    method: restricted ? "post" : "get",
  }
}
