export type AccessionSort = "n_genes" | "n_annotations" | "accession"
export type SortOrder = "asc" | "desc"
export type HitsMatch = "any" | "all"

export interface XrefsPageToken {
  next: string | null
  previous: string | null
}

export interface XrefsErrorDetail {
  code: string
  message: string
  max?: number
  errors?: unknown
  [key: string]: unknown
}

export interface XrefsErrorEntry {
  curie?: string
  code?: string
  message?: string
  [key: string]: unknown
}

export interface NamespaceRow {
  namespace: string
  accession_count: number
}

export interface NamespacesResponse extends XrefsPageToken {
  total: number
  limit: number
  results: NamespaceRow[]
}

export interface AccessionRow {
  namespace: string
  accession: string
  n_annotations: number
  n_genes: number
}

export interface AccessionsResponse extends XrefsPageToken {
  total?: number
  limit: number
  results: AccessionRow[]
}

/**
 * Compact /hits row: annotation_id, taxid, source, matched term indexes,
 * release_date, assembly_name, then (presence index) alias_only term indexes,
 * organism_name, assembly_accession. Use `fields` for the authoritative order.
 */
export type HitsRow = [
  string,
  number,
  number,
  number[],
  (string | null)?,
  (string | null)?,
  number[]?,
  (string | null)?,
  (string | null)?,
]

export type AliasMode = "off" | "suggest" | "include"

/**
 * A search term as the server resolved it. A trailing `*` makes a prefix term:
 * `names` lists what it expanded to (the server never expands silently).
 */
export interface HitTerm {
  input: string
  name: string
  namespaces: string[]
  n_hits: number
  index?: number
  kind?: "exact" | "prefix"
  names?: string[]
  n_names?: number
  found?: boolean
  from_prefix?: string
  /** Annotations reachable only through an alias (alias=suggest). */
  n_alias_extra?: number
}

export interface HitsFacets {
  source: Record<string, number>
}

/** Live gene-name presence search (`GET|POST /hits`). */
export interface HitsResponse {
  terms: HitTerm[]
  sources: Record<string, { label: string }>
  include_taxids: number[]
  exclude_taxids: number[]
  total: number
  fields: string[]
  rows: HitsRow[]
  alias?: AliasMode
  source_filter?: string[]
  min_matched?: number | null
  facets?: HitsFacets
  data_version?: string
}

export type NameCategory =
  | "pseudogene"
  | "numbered"
  | "homeolog"
  | "predicted"
  | "exact"
  | "other"

export interface NameSuggestion {
  name: string
  category: NameCategory
  n_annotations: number
  n_alias_extra?: number
  /** Gene rows in the same scope; absent when the loci index is not published. */
  n_loci?: number
}

/** Prefix discovery (`GET /names`). */
export interface NamesResponse {
  prefix: string
  include_taxids: number[]
  exclude_taxids: number[]
  total: number
  results: NameSuggestion[]
  alias?: AliasMode
  source_filter?: string[]
  data_version?: string
}

/** One gene row of `GET|POST /loci` (one row per gene, several terms may hit it). */
export interface LocusRow {
  annotation_id: string
  locus_ref: string
  local_id: number
  gene_id: string | null
  symbol: string
  primary_name: string | null
  terms: number[]
  matched_names: string[]
  matched_via: "symbol" | "alias"
  organism_name: string | null
  assembly_accession: string | null
  source: string
  seqid: string
  start: number
  end: number
  strand: string
  feature_type: string | null
  biotype: string | null
  gff_url: string
}

export interface LociResponse {
  terms: HitTerm[]
  alias: AliasMode
  include_taxids: number[]
  exclude_taxids: number[]
  data_version: string
  n_annotations: number
  n_loci_upper_bound: number
  rows?: LocusRow[]
  next_cursor?: string | null
}

export interface GeneMatch {
  input: string
  name: string
  ns: string
}

export interface AnnotationGeneRow {
  local_id: number
  source_gene_id?: string | null
  feature_type: string
  seqid: string
  start: number
  end: number
  strand: string | null
  biotype: string | null
  primary_name: string | null
  prose?: string | null
  prose_kind?: string | null
  matches?: GeneMatch[]
  annotation_id?: string
  taxid?: number
  assembly_accession?: string
  organism_name?: string
  source_database?: string
}

export interface AnnotationGenesResponse {
  total: number
  limit: number
  offset: number
  results: AnnotationGeneRow[]
}

export interface GeneXrefRow {
  namespace: string
  accession: string
  display?: string | null
  origin?: string | null
  via_level?: number
}

export interface GeneXrefsResponse {
  total: number
  limit: number
  offset: number
  results: GeneXrefRow[]
}

/** POST /sequences (bulk transcript FASTA export). */
export type SequenceAction = "cds" | "transcript" | "protein"

/** A gene by `annotation_id:local_id`, optionally pinned to one transcript. */
export interface SequencesLocus {
  locus_ref: string
  transcript_id?: string
}

export interface SequencesBody {
  action: SequenceAction
  loci: SequencesLocus[]
  /** `skip` (default for loci is `fail`): skipped genes are listed in the manifest. */
  on_error?: "skip" | "fail"
  buffer_bp?: number
  include_exon_coords?: boolean
}

/** The `/loci` query fields, as a source of genes for `/sequences` and `/sequence-estimates`. */
export interface SequencesQuery {
  names: string[]
  include_taxids?: number[] | null
  exclude_taxids?: number[] | null
  alias?: "off" | "suggest" | "include"
  /** Restrict to these annotations (the table rows the user kept). */
  annotation_ids?: string[] | null
}

/** Every gene matching a query, instead of an explicit list of loci. */
export interface SequencesQueryBody {
  action: SequenceAction
  query: SequencesQuery
  on_error?: "skip" | "fail"
  buffer_bp?: number
  include_exon_coords?: boolean
}

/** `POST /sequence-estimates`: a cheap preview that reads only the index. */
export interface SequenceEstimate {
  data_version: string
  result_id: string
  n_genes: number | null
  n_genes_at_least: number
  complete: boolean
  est_bp_upper_bound: number
  max_genes: number
  over_limit: boolean
  mode: "sync" | "job"
  sync_max_genes: number
  cached: boolean
}

export interface SequencesDownload {
  blob: Blob
  sequenceCount: number
  skippedCount: number
  filename: string
  resultId: string | null
  manifestUrl: string | null
}

export type SequenceJobState = "queued" | "running" | "done" | "failed"

/** `202` body of `POST /sequences` and `GET /sequence-jobs/{id}`. */
export interface SequenceJob {
  job_id: string
  result_id: string
  status_url: string
  result_url: string
  manifest_url: string
  state: SequenceJobState
  done?: number | null
  total?: number | null
  n_ok?: number | null
  n_skipped?: number | null
  n_sequences?: number | null
  reasons?: Record<string, number> | null
  error?: { code?: string; message?: string } | null
}
