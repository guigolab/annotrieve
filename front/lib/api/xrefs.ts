import { getXrefsApiBase, joinUrl } from "@/lib/config/env"
import { buildQuery, type Query } from "@/lib/api/base"
import type { AliasMode, AnnotationGeneRow, AnnotationGenesResponse, GeneXrefsResponse, AnnotationNamespacesResponse,
  FeatureTypesResponse, NamespaceAccessionsResponse, HitsMatch, HitsResponse, LociResponse, NamesResponse, DownloadBody, DownloadEstimate, DownloadQuota, DownloadStatus, DistributionPointsResponse, DistributionsResponse, SequencesDownload, XrefsErrorDetail } from "@/lib/api/xrefs-types"
import {
  MAX_NAMES_GET,
  MAX_NAMES_POST,
} from "@/lib/genes/prefix"

export { MAX_NAMES_GET, MAX_NAMES_POST }

export class XrefsApiError extends Error {
  status: number
  detail: XrefsErrorDetail | null
  /** Seconds from `Retry-After` (429 / 503), when the server sent it. */
  retryAfter: number | null

  constructor(
    message: string,
    status: number,
    detail: XrefsErrorDetail | null = null,
    retryAfter: number | null = null,
  ) {
    super(message)
    this.name = "XrefsApiError"
    this.status = status
    this.detail = detail
    this.retryAfter = retryAfter
  }

  get code(): string | null {
    return this.detail?.code ?? null
  }
}

async function parseError(res: Response, path: string): Promise<XrefsApiError> {
  let detail: XrefsErrorDetail | null = null
  try {
    const body = await res.json()
    if (body?.detail && typeof body.detail === "object") {
      detail = body.detail as XrefsErrorDetail
    } else if (typeof body?.detail === "string") {
      detail = { code: "error", message: body.detail }
    }
  } catch {
    // ignore
  }
  // FastAPI validation errors carry a list in `detail`; keep a readable message.
  const message = detail?.message ?? `${res.status} ${path}`
  const retry = Number(res.headers.get("Retry-After"))
  return new XrefsApiError(
    message,
    res.status,
    detail,
    Number.isFinite(retry) && retry > 0 ? retry : null,
  )
}

async function xrefsGet<T>(path: string, params?: Query, init?: RequestInit): Promise<T> {
  const url = `${joinUrl(getXrefsApiBase(), path)}${buildQuery(params)}`
  const res = await fetch(url, {
    ...init,
    method: "GET",
    headers: { Accept: "application/json", ...(init?.headers || {}) },
  })
  if (!res.ok) throw await parseError(res, path)
  return res.json() as Promise<T>
}

async function xrefsPost<T>(path: string, body: unknown, init?: RequestInit): Promise<T> {
  const url = joinUrl(getXrefsApiBase(), path)
  const res = await fetch(url, {
    ...init,
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await parseError(res, path)
  return res.json() as Promise<T>
}

/** Canonical CSV for nginx cache keys: lowercase, sorted, unique. */
export function canonicalNameCsv(names: string[]): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of names) {
    const id = raw.trim().toLowerCase()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  out.sort()
  return out.join(",")
}

export function canonicalTaxidCsv(taxids: number[] | null | undefined): string | undefined {
  if (!taxids?.length) return undefined
  return [...new Set(taxids.filter((n) => Number.isFinite(n) && n > 0))]
    .sort((a, b) => a - b)
    .join(",")
}

export interface HitsSearchParams {
  /** Exact names, or prefix terms ending in `*` (3+ characters, expanded by the server). */
  names: string[]
  include_taxids?: number[] | null
  exclude_taxids?: number[] | null
  /** Ensembl, GenBank and/or RefSeq; omit for all. */
  sources?: string[] | null
  /** Keep annotations that match at least this many terms. */
  min_matched?: number | null
  alias?: AliasMode
}

/** Canonical, deduplicated source list for cache keys; undefined when empty. */
export function canonicalSourcesCsv(sources: string[] | null | undefined): string | undefined {
  if (!sources?.length) return undefined
  const seen = [...new Set(sources.map((x) => x.trim()).filter(Boolean))].sort()
  return seen.length ? seen.join(",") : undefined
}

function nameHitsBody(params: HitsSearchParams) {
  return {
    names: params.names.map((n) => n.trim().toLowerCase()).filter(Boolean),
    include_taxids: params.include_taxids?.length
      ? [...params.include_taxids].sort((a, b) => a - b)
      : undefined,
    exclude_taxids: params.exclude_taxids?.length
      ? [...params.exclude_taxids].sort((a, b) => a - b)
      : undefined,
    sources: params.sources?.length ? [...params.sources] : undefined,
    min_matched: params.min_matched ?? undefined,
    alias: params.alias,
  }
}

/** Prefer POST when the canonical names CSV would blow typical proxy URL limits. */
const HITS_GET_NAMES_CSV_MAX = 1500

/** Gene-name presence search (`GET|POST /hits`). Canonicalizes the GET URL for nginx cache. */
export function searchHits(params: HitsSearchParams, init?: RequestInit) {
  const csv = canonicalNameCsv(params.names)
  if (
    params.names.length > MAX_NAMES_GET ||
    csv.length > HITS_GET_NAMES_CSV_MAX
  ) {
    return xrefsPost<HitsResponse>("/hits", nameHitsBody(params), init)
  }
  return xrefsGet<HitsResponse>(
    "/hits",
    {
      names: csv,
      include_taxids: canonicalTaxidCsv(params.include_taxids),
      exclude_taxids: canonicalTaxidCsv(params.exclude_taxids),
      sources: canonicalSourcesCsv(params.sources),
      min_matched: params.min_matched ?? undefined,
      alias: params.alias,
    },
    init,
  )
}

export interface DistributionsParams {
  names: string[]
  /** Clades to group by (at most 50); none gives one column with everything. */
  columns?: { id: string; taxids: number[] }[]
  include_taxids?: number[] | null
  exclude_taxids?: number[] | null
  sources?: string[] | null
  alias?: AliasMode
}

/** Gene length per clade (`POST /distributions`): one summary row per (gene, clade). */
export function searchDistributions(params: DistributionsParams, init?: RequestInit) {
  return xrefsPost<DistributionsResponse>(
    "/distributions",
    {
      names: params.names,
      columns: params.columns?.length ? params.columns : undefined,
      include_taxids: params.include_taxids?.length ? params.include_taxids : undefined,
      exclude_taxids: params.exclude_taxids?.length ? params.exclude_taxids : undefined,
      sources: params.sources?.length ? params.sources : undefined,
      alias: params.alias,
    },
    init,
  )
}

/** One dot per annotation of one clade for one exact gene (`GET /distributions/{taxid}/points`). */
export function getDistributionPoints(
  taxid: number,
  params: { name: string; alias?: AliasMode; sources?: string[] | null },
  init?: RequestInit,
) {
  return xrefsGet<DistributionPointsResponse>(
    `/distributions/${taxid}/points`,
    {
      name: params.name,
      alias: params.alias,
      sources: canonicalSourcesCsv(params.sources),
    },
    init,
  )
}

export interface NamesSearchParams {
  prefix: string
  include_taxids?: number[] | null
  exclude_taxids?: number[] | null
  /** Count only annotations from these sources. */
  sources?: string[] | null
  alias?: AliasMode
}

/** Prefix discovery (`GET /names`). */
export function searchNames(params: NamesSearchParams, init?: RequestInit) {
  return xrefsGet<NamesResponse>(
    "/names",
    {
      prefix: params.prefix.trim().toLowerCase(),
      include_taxids: canonicalTaxidCsv(params.include_taxids),
      exclude_taxids: canonicalTaxidCsv(params.exclude_taxids),
      sources: canonicalSourcesCsv(params.sources),
      alias: params.alias,
    },
    init,
  )
}

export interface LociSearchParams {
  names: string[]
  include_taxids?: number[] | null
  exclude_taxids?: number[] | null
  annotation_ids?: string[] | null
  alias?: AliasMode
  flank_bp?: number
  limit?: number
  cursor?: string | null
  /** Counts only (`n_annotations`, `n_loci_upper_bound`), no rows. */
  dry_run?: boolean
}

function lociQuery(params: LociSearchParams, format: string): Query {
  return {
    names: canonicalNameCsv(params.names),
    include_taxids: canonicalTaxidCsv(params.include_taxids),
    exclude_taxids: canonicalTaxidCsv(params.exclude_taxids),
    annotation_ids: params.annotation_ids?.length ? [...params.annotation_ids].sort().join(",") : undefined,
    alias: params.alias,
    flank_bp: params.flank_bp || undefined,
    format,
    limit: params.limit,
    cursor: params.cursor ?? undefined,
    dry_run: params.dry_run ? "true" : undefined,
  }
}

/** Gene coordinates (`GET /loci`, JSON page). Use `dry_run` to size an export first. */
export function searchLoci(params: LociSearchParams, init?: RequestInit) {
  // Up to thousands of annotation ids do not fit in a URL: the proxy drops the request and
  // the browser reports "NetworkError". Send those as a POST body instead.
  if (params.annotation_ids?.length) {
    return xrefsPost<LociResponse>(
      "/loci",
      {
        names: [...new Set(params.names.map((n) => n.trim().toLowerCase()).filter(Boolean))].sort(),
        include_taxids: params.include_taxids?.length ? params.include_taxids : undefined,
        exclude_taxids: params.exclude_taxids?.length ? params.exclude_taxids : undefined,
        annotation_ids: params.annotation_ids,
        alias: params.alias,
        flank_bp: params.flank_bp || undefined,
        format: "json",
        limit: params.limit,
        cursor: params.cursor ?? undefined,
        dry_run: params.dry_run || undefined,
      },
      init,
    )
  }
  return xrefsGet<LociResponse>("/loci", lociQuery(params, "json"), init)
}

/**
 * Plain link to a streamed loci export (`tsv` | `ndjson`) for an `<a href>` download.
 * The query goes in the URL, so keep it to GET-sized name lists.
 */
export function lociExportUrl(
  params: Omit<LociSearchParams, "cursor" | "dry_run">,
  format: "tsv" | "ndjson",
): string {
  return `${joinUrl(getXrefsApiBase(), "/loci")}${buildQuery(lociQuery(params, format))}`
}

export function listAnnotationGenes(
  annotationId: string,
  params?: {
    names?: string[] | string | null
    /** One stem (3+ characters, no `*`): genes whose symbol or alias starts with it. */
    prefix?: string | null
    /** Identifiers (`ns:accession`) the genes carry; instead of names or a prefix. */
    curies?: string[] | null
    match?: HitsMatch
    /** Feature types to keep (`gene`, `pseudogene`…); needs a server that has the filter. */
    featureTypes?: string[] | null
    limit?: number
    offset?: number
  },
  init?: RequestInit,
) {
  const names = Array.isArray(params?.names)
    ? canonicalNameCsv(params.names) || undefined
    : params?.names
      ? canonicalNameCsv(
          String(params.names)
            .split(",")
            .map((n) => n.trim())
            .filter(Boolean),
        ) || undefined
      : undefined
  // A prefix term (`seleno*`) is only understood by /loci; the per-annotation route takes exact names.
  if (names?.split(",").some((n) => n.includes("*"))) {
    return listAnnotationGenesByLoci(annotationId, names.split(","), params, init)
  }
  return xrefsGet<AnnotationGenesResponse>(
    `/annotations/${encodeURIComponent(annotationId)}/genes`,
    {
      names,
      curies: params?.curies?.length ? params.curies.join(",") : undefined,
      prefix: params?.prefix || undefined,
      match: params?.match,
      feature_type: params?.featureTypes?.length ? params.featureTypes.join(",") : undefined,
      limit: params?.limit,
      offset: params?.offset,
    },
    init,
  )
}

/** The feature types of one annotation's gene list, with their row counts. */
export function listFeatureTypes(annotationId: string, init?: RequestInit) {
  return xrefsGet<FeatureTypesResponse>(`/annotations/${encodeURIComponent(annotationId)}/feature-types`, undefined, init)
}

/**
 * Genes of one annotation for names that include prefix terms, through `/loci`.
 * Rows are shaped like the per-annotation route's, with `matches[].input` set to the term that
 * hit (`seleno*`), so callers can group by what the user typed.
 */
async function listAnnotationGenesByLoci(
  annotationId: string,
  names: string[],
  params?: { limit?: number; offset?: number },
  init?: RequestInit,
): Promise<AnnotationGenesResponse> {
  const limit = params?.limit ?? 50
  const offset = params?.offset ?? 0
  const res = await xrefsGet<LociResponse>(
    "/loci",
    {
      names: canonicalNameCsv(names),
      annotation_ids: annotationId,
      format: "json",
      limit: limit + offset,
    },
    init,
  )
  const rows = (res.rows ?? []).slice(offset, offset + limit)
  return {
    total: res.n_loci_upper_bound,
    limit,
    offset,
    results: rows.map((r) => ({
      local_id: r.local_id,
      source_gene_id: r.gene_id,
      feature_type: r.feature_type ?? "gene",
      seqid: r.seqid,
      start: r.start,
      end: r.end,
      strand: r.strand,
      biotype: r.biotype,
      primary_name: r.primary_name,
      matches: r.terms.map((ti, i) => ({
        input: res.terms[ti]?.input ?? "",
        name: r.matched_names[i] ?? r.matched_names[0] ?? r.symbol,
        ns: r.matched_via,
      })),
      annotation_id: r.annotation_id,
      organism_name: r.organism_name ?? undefined,
      assembly_accession: r.assembly_accession ?? undefined,
    })),
  }
}

export function getAnnotationGene(
  annotationId: string,
  localId: number,
  init?: RequestInit,
) {
  return xrefsGet<AnnotationGeneRow>(
    `/annotations/${encodeURIComponent(annotationId)}/genes/${localId}`,
    undefined,
    init,
  )
}

export function listGeneXrefs(
  annotationId: string,
  localId: number,
  params?: {
    limit?: number
    offset?: number
    /** Only this database (slug or stored name). */
    namespace?: string
    /** Only this level: 0 gene, 1 transcript, 2 CDS. */
    level?: 0 | 1 | 2
  },
  init?: RequestInit,
) {
  return xrefsGet<GeneXrefsResponse>(
    `/annotations/${encodeURIComponent(annotationId)}/genes/${localId}/xrefs`,
    {
      limit: params?.limit,
      offset: params?.offset,
      namespace: params?.namespace,
      level: params?.level,
    },
    init,
  )
}

/** The databases one annotation has identifiers from, with their accession counts. */
export function listAnnotationNamespaces(annotationId: string, init?: RequestInit) {
  return xrefsGet<AnnotationNamespacesResponse>(
    `/annotations/${encodeURIComponent(annotationId)}/namespaces`,
    undefined,
    init,
  )
}

/** Accessions of one database in one annotation; `prefix` needs 3+ characters. */
export function listNamespaceAccessions(
  annotationId: string,
  namespace: string,
  params?: { prefix?: string; limit?: number; offset?: number },
  init?: RequestInit,
) {
  return xrefsGet<NamespaceAccessionsResponse>(
    `/annotations/${encodeURIComponent(annotationId)}/namespaces/${encodeURIComponent(namespace)}/accessions`,
    { prefix: params?.prefix || undefined, limit: params?.limit, offset: params?.offset },
    init,
  )
}

function filenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (utf?.[1]) {
    try {
      return decodeURIComponent(utf[1].trim().replace(/^"|"$/g, ""))
    } catch {
      return utf[1].trim().replace(/^"|"$/g, "")
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1]?.trim() || null
}

export interface RequestDownloadOptions {
  /** Called with every status the server reports: queue position first, then genes done. */
  onProgress?: (status: DownloadStatus) => void
  /** Aborting cancels the download on the server (it leaves the queue or stops). */
  signal?: AbortSignal
  /** Poll interval in ms (default 2000). */
  pollMs?: number
  /** Called once the job is done and the file starts to be fetched. */
  onFetching?: () => void
  /** The user's own NCBI API key, sent with the request only. */
  ncbiKey?: string | null
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"))
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t)
        reject(new DOMException("Aborted", "AbortError"))
      },
      { once: true },
    )
  })
}

/** Size of a download request (`POST /downloads?dry_run=true`): counts only, nothing is queued. */
export function estimateDownload(body: DownloadBody, init?: RequestInit) {
  return xrefsPost<DownloadEstimate>("/downloads?dry_run=true", body, init)
}

export interface XrefsHealth {
  status: string
  data_version?: string
  /** Annotations indexed and those whose GFF carries at least one gene name (newer builds). */
  corpus?: { n_annotations: number; n_annotations_with_names: number }
}

/** Readiness of the published index; `corpus` says how much of it a name search can reach. */
export function getXrefsHealth(init?: RequestInit) {
  return xrefsGet<XrefsHealth>("/health", undefined, init)
}

export interface CladeCoverage {
  taxid: number
  n_annotations: number
  n_annotations_with_names: number
  n_organisms: number
  n_organisms_with_names: number
}

/** Per clade: annotations and organisms in the index, and how many carry gene names. */
export function getCoverage(taxids: number[], init?: RequestInit) {
  return xrefsGet<{ available: boolean; data_version?: string; results: CladeCoverage[] }>(
    "/coverage",
    { taxids: [...taxids].sort((a, b) => a - b).join(",") },
    init,
  )
}

/** New downloads this client has used and has left in the last 24 hours. */
export function getDownloadQuota(init?: RequestInit) {
  return xrefsGet<DownloadQuota>("/downloads/quota", undefined, init)
}

/** Take a download out of the queue, stop it, or delete its file. Only the asker may. */
export async function cancelDownload(id: string): Promise<void> {
  const path = `/downloads/${encodeURIComponent(id)}`
  const res = await fetch(joinUrl(getXrefsApiBase(), path), { method: "DELETE" })
  if (!res.ok && res.status !== 404) throw await parseError(res, path)
}

/** Link to the gzipped FASTA of a finished download (the server sends it as an attachment). */
export function downloadFastaUrl(id: string): string {
  return joinUrl(getXrefsApiBase(), `/downloads/${encodeURIComponent(id)}/fasta`)
}

/** `GET /downloads/{id}`: the status of a download this client asked for earlier. */
export function getDownloadStatus(id: string, init?: RequestInit): Promise<DownloadStatus> {
  return xrefsGet<DownloadStatus>(`/downloads/${encodeURIComponent(id)}`, undefined, init)
}

/** A failure that says nothing about the download itself: the network, or a busy server. */
function isTransient(err: unknown): boolean {
  if (err instanceof XrefsApiError) return [429, 502, 503, 504].includes(err.status)
  // A busy server's 503 carries no CORS headers, so the browser reports it as a network error.
  return err instanceof TypeError
}

/**
 * The status, asked again when the network or a busy server fails it: a download that takes
 * minutes must not be lost to one hiccup of the polling. A 404 or a failed download still throws.
 */
export async function getDownloadStatusPatient(id: string, signal?: AbortSignal, tries = 8): Promise<DownloadStatus> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await getDownloadStatus(id, { signal })
    } catch (err) {
      if ((err as { name?: string }).name === "AbortError" || !isTransient(err) || attempt >= tries) throw err
      const wait = err instanceof XrefsApiError && err.retryAfter ? err.retryAfter * 1000 : Math.min(2000 * attempt, 10000)
      await sleep(wait, signal)
    }
  }
}

/** The header that carries the user's own NCBI API key with a download request. */
export const NCBI_KEY_HEADER = "X-NCBI-API-Key"

function withNcbiKey(init: RequestInit | undefined, key: string | null | undefined): RequestInit | undefined {
  return key ? { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), [NCBI_KEY_HEADER]: key } } : init
}

/** `POST /downloads`: ask for a download. An equal request returns the one that exists. */
export function submitDownload(body: DownloadBody, init?: RequestInit, ncbiKey?: string | null): Promise<DownloadStatus> {
  return xrefsPost<DownloadStatus>("/downloads", body, withNcbiKey(init, ncbiKey))
}

/**
 * Follow a download that already exists (queued or running, perhaps started on an earlier visit)
 * until it is done. Does not fetch the file. A failed download throws, like {@link requestDownload};
 * one the server no longer has throws a 404.
 */
export async function watchDownload(
  id: string,
  options: Pick<RequestDownloadOptions, "onProgress" | "signal" | "pollMs"> = {},
): Promise<DownloadStatus> {
  const { signal, onProgress, pollMs = 2000 } = options
  let status = await getDownloadStatusPatient(id, signal)
  onProgress?.(status)
  while (status.state === "queued" || status.state === "running") {
    await sleep(pollMs, signal)
    status = await getDownloadStatusPatient(id, signal)
    onProgress?.(status)
  }
  if (status.state === "failed") {
    const e = status.error
    throw new XrefsApiError(e?.message ?? "Download failed", e?.status ?? 500, {
      code: e?.code ?? "download_failed",
      message: e?.message ?? "Download failed",
    })
  }
  return status
}

/** Link to the per-gene outcome table (tsv) of a finished download. */
export function downloadReportUrl(id: string): string {
  return joinUrl(getXrefsApiBase(), `/downloads/${encodeURIComponent(id)}/report`)
}

/**
 * FASTA export. `POST /downloads` queues the request (an equal one returns the download that
 * exists, at no cost in quota); the status is polled until it is `done`, then the gzipped FASTA
 * (`/downloads/{id}/fasta`) is fetched. A few downloads run at once on the server, so a busy
 * server shows a `queue_position` first. With `ncbiKey` the download spends the user's own key. Aborting `signal` cancels the download.
 */
export async function requestDownload(
  body: DownloadBody,
  options: RequestDownloadOptions = {},
  init?: RequestInit,
): Promise<SequencesDownload> {
  const { signal, onProgress, pollMs = 2000, onFetching } = options
  const base = getXrefsApiBase()
  let status = await submitDownload(body, { ...init, signal }, options.ncbiKey)
  const id = status.id
  onProgress?.(status)
  try {
    while (status.state === "queued" || status.state === "running") {
      await sleep(pollMs, signal)
      status = await getDownloadStatusPatient(id, signal)
      onProgress?.(status)
    }
  } catch (err) {
    if ((err as { name?: string }).name === "AbortError") {
      cancelDownload(id).catch(() => {})
    }
    throw err
  }
  if (status.state === "failed") {
    const e = status.error
    const detail = { code: e?.code ?? "download_failed", message: e?.message ?? "Download failed" }
    throw new XrefsApiError(detail.message, e?.status ?? 500, detail)
  }

  onFetching?.()
  const fastaPath = `/downloads/${encodeURIComponent(id)}/fasta`
  const out = await fetch(joinUrl(base, fastaPath), { signal })
  if (!out.ok) throw await parseError(out, fastaPath)
  const count = Number(out.headers.get("X-Sequence-Count"))
  const skipped = Number(out.headers.get("X-Skipped-Count"))
  return {
    blob: await out.blob(),
    sequenceCount: Number.isFinite(count) ? count : (status.n_sequences ?? 0),
    skippedCount: Number.isFinite(skipped) ? skipped : (status.n_skipped ?? 0),
    filename:
      filenameFromContentDisposition(out.headers.get("Content-Disposition")) ||
      `annotrieve-${id.slice(0, 8)}.fa.gz`,
    downloadId: id,
    reportUrl: status.links.report ? downloadReportUrl(id) : null,
  }
}

export interface LociDownload {
  blob: Blob
  filename: string
}

/**
 * Loci export read into memory (`POST /loci`), for requests that carry `annotation_ids` and so
 * do not fit in a URL. Without ids prefer {@link lociExportUrl}, which streams.
 */
export async function downloadLoci(
  params: Omit<LociSearchParams, "cursor" | "dry_run">,
  format: "tsv" | "ndjson",
  init?: RequestInit,
): Promise<LociDownload> {
  const path = "/loci"
  const res = await fetch(joinUrl(getXrefsApiBase(), path), {
    ...init,
    method: "POST",
    headers: {
      Accept: "text/plain, application/json",
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    body: JSON.stringify({
      names: [...new Set(params.names.map((n) => n.trim().toLowerCase()).filter(Boolean))].sort(),
      include_taxids: params.include_taxids?.length ? params.include_taxids : undefined,
      exclude_taxids: params.exclude_taxids?.length ? params.exclude_taxids : undefined,
      annotation_ids: params.annotation_ids?.length ? params.annotation_ids : undefined,
      alias: params.alias,
      flank_bp: params.flank_bp || undefined,
      format,
    }),
  })
  if (!res.ok) throw await parseError(res, path)
  return {
    blob: await res.blob(),
    filename:
      filenameFromContentDisposition(res.headers.get("Content-Disposition")) ||
      `annotrieve-loci.${format}`,
  }
}

/** One user-facing message for any error thrown by the xrefs client or react-query. */
export function xrefsErrorMessage(error: unknown): string | null {
  if (!error) return null
  if (error instanceof XrefsApiError) return error.detail?.message ?? error.message
  if (error instanceof Error) return error.message
  return String(error)
}
