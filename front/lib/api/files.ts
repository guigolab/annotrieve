import { getApiBase, getFilesBase, joinUrl } from '@/lib/config/env'
import { apiGet } from './base'

export async function headFile(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD' })
    return response.ok
  } catch {
    return false
  }
}

export function chromosomesFileUrl(taxid: string, assemblyAccession: string): string {
  return joinUrl(getFilesBase(), `${taxid}/${assemblyAccession}/chromosomes.json`)
}

export function chrAliasesFileUrl(taxid: string, assemblyAccession: string): string {
  return joinUrl(getFilesBase(), `${taxid}/${assemblyAccession}/chr_aliases.tsv`)
}

export function contigsFileUrl(bgzippedPath: string): string {
  const rel = bgzippedPath.startsWith('/') ? bgzippedPath : `/${bgzippedPath}`
  return joinUrl(getFilesBase(), `${rel}.contigs.txt`)
}

export interface ChromosomeFileRow {
  canonical_id?: string
  chr_name?: string
  sequence_name?: string
  ucsc_style_name?: string
  genbank_accession?: string
  refseq_accession?: string
  sequence_role?: string
  length?: number
  /** Name the browser and the alias file use (set by /assemblies/{acc}/sequences). */
  ref_name?: string
}

/**
 * The name the genome browser shows for a sequence, and the first column of its alias line. Same
 * order as the server's alias writer (assembly_sequence_files._ref_name_for_aliases): a name
 * (chromosome name, else the report's sequence name) before the UCSC name, and accessions only
 * when the report gives no name at all. If the two ever disagree the aliases map to a reference
 * name that does not exist and the GFF tracks stay empty.
 */
export function browserRefName(row: ChromosomeFileRow): string {
  const pick = (...values: Array<string | undefined>) =>
    values.map((v) => (v ?? '').trim()).find((v) => v) ?? ''
  return (
    pick(row.ref_name) ||
    pick(row.chr_name, row.sequence_name) ||
    pick(row.ucsc_style_name, row.genbank_accession, row.refseq_accession)
  )
}

/** Every name and accession a sequence row is known by (ref name first). */
export function sequenceIdentifiers(row: ChromosomeFileRow): string[] {
  const values = [
    browserRefName(row),
    row.chr_name,
    row.sequence_name,
    row.ucsc_style_name,
    row.genbank_accession,
    row.refseq_accession,
  ]
  return Array.from(new Set(values.map((v) => (v ?? '').trim()).filter(Boolean)))
}

const withoutVersion = (id: string) => id.toLowerCase().replace(/\.\d+$/, '')

/**
 * The row a GFF seqid names: exact identifier (case-insensitive) first, else the same accession
 * with another version. Undefined when no row, or more than one, matches.
 */
export function findSequenceRow<T extends ChromosomeFileRow>(rows: T[], seqid: string): T | undefined {
  const wanted = seqid.trim().toLowerCase()
  if (!wanted) return undefined
  const exact = rows.filter((r) => sequenceIdentifiers(r).some((id) => id.toLowerCase() === wanted))
  if (exact.length) return exact.length === 1 ? exact[0] : undefined
  const bare = withoutVersion(wanted)
  const loose = rows.filter((r) => sequenceIdentifiers(r).some((id) => withoutVersion(id) === bare))
  return loose.length === 1 ? loose[0] : undefined
}

export async function fetchChromosomesFromFiles(
  taxid: string,
  assemblyAccession: string,
  pairedAccession?: string | null,
): Promise<ChromosomeFileRow[]> {
  const primaryUrl = chromosomesFileUrl(taxid, assemblyAccession)
  let response = await fetch(primaryUrl)
  if (!response.ok && pairedAccession) {
    response = await fetch(chromosomesFileUrl(taxid, pairedAccession))
  }
  if (!response.ok) {
    throw new Error(`chromosomes.json not found for ${assemblyAccession}`)
  }
  const data = await response.json()
  return Array.isArray(data) ? data : []
}

export async function resolveChrAliasesFileUrl(
  taxid: string,
  assemblyAccession: string,
  pairedAccession?: string | null,
): Promise<string> {
  const primary = chrAliasesFileUrl(taxid, assemblyAccession)
  if (await headFile(primary)) {
    return primary
  }
  if (pairedAccession) {
    const paired = chrAliasesFileUrl(taxid, pairedAccession)
    if (await headFile(paired)) {
      return paired
    }
  }
  return primary
}

export async function assemblyHasChromosomesFile(
  taxid: string,
  assemblyAccession: string,
  pairedAccession?: string | null,
): Promise<boolean> {
  if (await headFile(chromosomesFileUrl(taxid, assemblyAccession))) {
    return true
  }
  if (pairedAccession) {
    return headFile(chromosomesFileUrl(taxid, pairedAccession))
  }
  return false
}


/**
 * Sequences shown in the genome browser when an assembly has no chromosomes.json: the longest
 * ones. Any other sequence is found by name in the browser's location box.
 */
export const BROWSER_SEQUENCES_LIMIT = 100
/** The most sequences one request may ask the API for. */
export const BROWSER_SEQUENCES_MAX = 1000
/** The API appends at most this many picked sequences to a page. */
export const BROWSER_SEQUENCES_INCLUDE_MAX = 20

export interface SequencesPage {
  total: number
  offset: number
  limit: number
  results: ChromosomeFileRow[]
}

function sequencesApiPath(assemblyAccession: string): string {
  return `/assemblies/${encodeURIComponent(assemblyAccession)}/sequences`
}

/** Alias TSV (JBrowse RefNameAliasAdapter) for the same page of API sequences. */
export function sequencesAliasesApiUrl(
  assemblyAccession: string,
  offset = 0,
  limit = BROWSER_SEQUENCES_LIMIT,
  q?: string,
  include: string[] = [],
): string {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) })
  if (q) params.set('q', q)
  if (include.length) params.set('include', include.join(','))
  return `${joinUrl(getApiBase(), `${sequencesApiPath(assemblyAccession)}/aliases`)}?${params.toString()}`
}

/** Longest-first page of the assembly's sequences, read by the API from its stored report. */
export function fetchSequencesFromApi(
  assemblyAccession: string,
  offset = 0,
  limit = BROWSER_SEQUENCES_LIMIT,
  q?: string,
  include: string[] = [],
): Promise<SequencesPage> {
  return apiGet<SequencesPage>(sequencesApiPath(assemblyAccession), {
    offset,
    limit,
    q,
    include: include.length ? include.join(',') : undefined,
  })
}

export interface BrowserSequences {
  rows: ChromosomeFileRow[]
  /** Number of sequences the assembly has (rows.length when everything is shown). */
  total: number
  aliasesUri: string
  source: 'file' | 'api'
  /** The name search the API rows were filtered with (api source only). */
  query?: string
  /** Page size asked from the API (or chromosomes.json rows); rows may hold extra picked sequences after it. */
  pageLimit?: number
  /** Picked sequences the API was asked to append to the page. */
  include?: string[]
}

/**
 * Sequences for the genome browser: chromosomes.json when the assembly has it (chromosome-level
 * assemblies), else the longest sequences straight from the assembly report via the API.
 */
export async function loadBrowserSequences(
  taxid: string,
  assemblyAccession: string,
  pairedAccession?: string | null,
  opts: { limit?: number; q?: string; include?: string[] } = {},
): Promise<BrowserSequences> {
  const limit = Math.min(Math.max(opts.limit ?? BROWSER_SEQUENCES_LIMIT, 1), BROWSER_SEQUENCES_MAX)
  const q = (opts.q ?? '').trim() || undefined
  const include = Array.from(new Set((opts.include ?? []).map((n) => n.trim()).filter(Boolean))).slice(
    0,
    BROWSER_SEQUENCES_INCLUDE_MAX,
  )
  try {
    const rows = await fetchChromosomesFromFiles(taxid, assemblyAccession, pairedAccession)
    if (rows.length > 0) {
      // chromosome-level: a picked sequence that is not a chromosome (an unplaced scaffold
      // holding a gene) is appended from the report
      const missing = include.filter((name) => !findSequenceRow(rows, name))
      const extra = missing.length ? await fetchIncludedSequences(assemblyAccession, missing) : []
      return {
        rows: [...rows, ...extra],
        total: rows.length + extra.length,
        aliasesUri: await resolveChrAliasesFileUrl(taxid, assemblyAccession, pairedAccession),
        source: 'file',
        pageLimit: rows.length,
        include: extra.length ? missing : [],
      }
    }
  } catch {
    // no chromosomes.json: scaffold/contig-level assembly, fall back to the report
  }
  const page = await fetchSequencesFromApi(assemblyAccession, 0, limit, q, include)
  // a search with no match is an answer, not an error
  if (!page.results.length && !q) {
    throw new Error(`No sequences available for ${assemblyAccession}`)
  }
  return {
    rows: page.results,
    total: page.total,
    aliasesUri: sequencesAliasesApiUrl(assemblyAccession, 0, limit, q, include),
    source: 'api',
    query: q,
    pageLimit: limit,
    include,
  }
}

/** Report rows the names identify (only those: the page they ride on is dropped). */
async function fetchIncludedSequences(assemblyAccession: string, names: string[]): Promise<ChromosomeFileRow[]> {
  try {
    const page = await fetchSequencesFromApi(assemblyAccession, 0, 1, undefined, names)
    return page.results.filter((row) => names.some((name) => findSequenceRow([row], name)))
  } catch {
    return [] // no stored report: the browser shows the chromosomes only
  }
}

/** True when the genome browser can show the assembly: chromosomes.json or a stored report. */
export async function assemblyHasBrowserSequences(
  taxid: string,
  assemblyAccession: string,
  pairedAccession?: string | null,
): Promise<boolean> {
  if (await assemblyHasChromosomesFile(taxid, assemblyAccession, pairedAccession)) {
    return true
  }
  try {
    return (await fetchSequencesFromApi(assemblyAccession, 0, 1)).total > 0
  } catch {
    return false
  }
}

/** The API takes at most this many annotation ids (and returns at most this many sequences). */
export const MAX_SEQIDS_ANNOTATIONS = 100
const MAX_SEQIDS_SEQUENCES = 1000

/**
 * Alias TSV for the sequences on screen that also names, for every annotation, the seqid its GFF
 * uses for each sequence. Same page (offset, limit, role) as /sequences.
 */
export function sequencesSeqidsApiUrl(
  assemblyAccession: string,
  annotationIds: string[],
  opts: { offset?: number; limit?: number; role?: string; q?: string; include?: string[] } = {},
): string {
  const params = new URLSearchParams({
    annotation_ids: annotationIds.join(','),
    offset: String(opts.offset ?? 0),
    limit: String(opts.limit ?? BROWSER_SEQUENCES_LIMIT),
    format: 'tsv',
  })
  if (opts.role) params.set('role', opts.role)
  if (opts.q) params.set('q', opts.q)
  if (opts.include?.length) params.set('include', opts.include.join(','))
  return `${joinUrl(getApiBase(), `${sequencesApiPath(assemblyAccession)}/seqids`)}?${params.toString()}`
}

/**
 * Alias file for the genome browser, resolving the seqids of every annotation's GFF against the
 * sequences on screen. Only the displayed sequences are resolved (cost follows the page size).
 * Falls back to the sequences' own alias file when the resolution is unavailable, so the browser
 * never ends up with fewer aliases than before.
 */
export async function resolveBrowserAliasesUri(
  loaded: BrowserSequences,
  assemblyAccession: string,
  annotationIds: string[],
): Promise<string> {
  const ids = Array.from(new Set(annotationIds.filter(Boolean))).slice(0, MAX_SEQIDS_ANNOTATIONS)
  if (!ids.length || !loaded.rows.length || (loaded.pageLimit ?? loaded.rows.length) > MAX_SEQIDS_SEQUENCES) {
    return loaded.aliasesUri
  }
  // chromosomes.json lists the assembled molecules, the API fallback the longest sequences
  const url =
    loaded.source === 'file'
      ? sequencesSeqidsApiUrl(assemblyAccession, ids, {
          limit: loaded.pageLimit ?? loaded.rows.length,
          role: 'assembled-molecule',
          include: loaded.include,
        })
      : sequencesSeqidsApiUrl(assemblyAccession, ids, {
          limit: loaded.pageLimit ?? loaded.rows.length,
          q: loaded.query,
          include: loaded.include,
        })
  try {
    const response = await fetch(url)
    if (!response.ok) return loaded.aliasesUri
    // read the body so the browser caches it whole: JBrowse then requests the same url
    await response.text()
    return url
  } catch {
    return loaded.aliasesUri
  }
}
