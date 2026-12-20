
export type HitsMatch = "any" | "all"

export interface XrefsErrorDetail {
  code: string
  message: string
  max?: number
  errors?: unknown
  [key: string]: unknown
}

/**
 * Compact /hits row: annotation_id, taxid, source, matched term indexes,
 * release_date, assembly_name, then (presence index) alias_only term indexes,
 * organism_name, assembly_accession, is_reference_genome (the assembly is a reference genome; planned, not
 * deployed yet). Use `fields` for the authoritative order.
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
  boolean?,
]

export type AliasMode = "off" | "suggest" | "include"

/**
 * A search term as the server resolved it. A trailing `*` makes a prefix term:
 * `names` lists what it expanded to (the server never expands silently), but only the first 200:
 * `n_names` is the real count and `truncated` says the list was cut. Page `GET /names` for all of them.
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
  /** True when `names` holds fewer than `n_names`. */
  truncated?: boolean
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
  /** All the names under the prefix; `results` is one page of them. */
  total: number
  limit?: number
  offset?: number
  /** Where the next page starts; null on the last page (absent on older servers). */
  next_offset?: number | null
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
  /** Gene rows of the names inside the scope (an upper bound); null when too many to count. */
  n_loci_upper_bound: number | null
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

/** One database among a gene's xrefs, over the whole gene (the filters do not change it). */
export interface GeneXrefNamespace {
  namespace: string
  slug: string
  kind: "database" | "name" | string
  count: number
  /** Rows per level: "0" gene, "1" transcript, "2" CDS. */
  by_level: Record<string, number>
}

export interface GeneXrefsResponse {
  total: number
  limit: number
  offset: number
  results: GeneXrefRow[]
  /** Per-database counts; missing on a server older than the namespace filter. */
  namespaces?: GeneXrefNamespace[]
}

/** What a download extracts (`POST /downloads`). */
export type SequenceAction = "cds" | "transcript" | "protein" | "genomic"

/** A gene by `annotation_id:local_id`, optionally pinned to one transcript. */
export interface SequencesLocus {
  locus_ref: string
  transcript_id?: string
}

/** Transcript choice per gene: a preset name (`longest`, `longest_cds`, `all`, ...). */
export type TranscriptPreset =
  | "longest"
  | "longest_spliced"
  | "longest_cds"
  | "shortest_cds"
  | "most_exons"
  | "fewest_exons"
  | "all"

/** Select genes by name instead of listing loci (same meaning as `/loci`). */
export interface SequencesQuery {
  names: string[]
  include_taxids?: number[]
  exclude_taxids?: number[]
  annotation_ids?: string[]
  alias?: AliasMode
}

export interface DownloadBody {
  action: SequenceAction
  /** Explicit genes; send either `loci` or `query`. */
  loci?: SequencesLocus[]
  query?: SequencesQuery
  transcript?: TranscriptPreset
  /** Genes taken at most (the server caps a download at `max_sequences`, 5,000 now). */
  max_genes?: number
  /** `skip` (default for query) | `fail` (default for loci): skipped genes are listed in the report. */
  on_error?: "skip" | "fail"
  buffer_bp?: number
  include_exon_coords?: boolean
}

/** `POST /downloads?dry_run=true`: what a request would cost, before it is queued. Uses no quota. */
export interface DownloadEstimate {
  id: string
  data_version: string
  /** Exact count, or null when the request matches more than `max_genes`. */
  n_genes: number | null
  n_genes_at_least: number
  complete: boolean
  /**
   * What the FASTA would hold, counted from the GFFs: sequences for the chosen transcript rule and
   * the genes skipped (`skip_reasons`: reason → genes). Null when not counted (many genes, readers
   * busy, or an older server that does not send them).
   */
  n_sequences?: number | null
  /** Sequences counted so far, a lower bound when `n_sequences` is null. */
  n_sequences_at_least?: number | null
  n_skipped?: number | null
  skip_reasons?: Record<string, number> | null
  est_bp_upper_bound: number
  /** The server's own words when it could not count (older servers do not send it). */
  note?: string | null
  max_genes: number
  max_sequences: number
  over_limit: boolean
  /** The same request is already prepared: it comes back at once and costs no quota. */
  cached: boolean
  terms?: HitTerm[]
}

/** The FASTA of a finished download (gzip). */
export interface SequencesDownload {
  blob: Blob
  sequenceCount: number
  skippedCount: number
  filename: string
  downloadId: string | null
  reportUrl: string | null
}

export type DownloadState = "queued" | "running" | "done" | "failed"

/** Status of a download: the `202` body of `POST /downloads` and `GET /downloads/{id}`. */
export interface DownloadStatus {
  id: string
  output: "fasta"
  state: DownloadState
  created_at: number | null
  /** Downloads ahead of this one; only while `queued`. */
  queue_position: number | null
  progress: { genes_done: number; genes_total: number | null }
  n_sequences: number | null
  n_genes: number | null
  n_skipped: number | null
  reasons: Record<string, number> | null
  size_bytes: number | null
  data_version: string | null
  error: { code?: string; message?: string; status?: number } | null
  links: { self: string; fasta?: string; report?: string }
  /** Unix seconds after which the stored file is deleted (only when `done`). */
  expires_at?: number
  /** It runs on the requester's own NCBI key (absent from older servers). */
  own_ncbi_key?: boolean
}

/** `GET /ncbi/status`, also `ncbi` in the quota: the answer is at most 30 s old. */
export interface NcbiStatus {
  /** `unknown`: not checked yet, show nothing. */
  status: "ok" | "degraded" | "down" | "unknown"
  /** timeout, connection, server_error, rate_limited, api_key_rejected, bad_response. */
  reason?: string | null
  checked_at?: number | null
  since?: number | null
  retry_after_s?: number | null
  affects?: string[]
}

/** `GET /downloads/quota`: this client's rolling 24-hour allowance. */
export interface DownloadQuota {
  limit: number
  used: number
  /** Null when the server has no daily limit. */
  remaining: number | null
  window_hours: number
  /** Unix seconds when a slot frees up (only when none is left). */
  resets_at: number | null
  active: number
  max_active: number
  /** A download of at most this many genes and sequences does not use the daily quota (0 = none). */
  free_max_genes?: number
  /** NCBI requests per second the server's key allows, shared by the `slots` downloads on it. */
  requests_per_s?: number | null
  slots?: number
  /** Whether NCBI is answering right now (absent on older servers). */
  ncbi?: NcbiStatus | null
  /** Downloads on a key the client brings (no daily quota). Absent: the server takes no keys. */
  own_key?: { active: number; max_active: number; slots: number; requests_per_s: number }
}

/** `[annotation_id, taxid, length, copies, via]` */
export type DistributionPointRow = [string, number, number, number, number]

export interface DistributionPointsResponse {
  data_version?: string
  taxid: number
  name: string
  n_annotations: number
  fields: string[]
  total: number
  rows: DistributionPointRow[]
}
