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


/** Sequences shown in the genome browser when an assembly has no chromosomes.json. */
export const BROWSER_SEQUENCES_LIMIT = 50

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
): string {
  return `${joinUrl(getApiBase(), `${sequencesApiPath(assemblyAccession)}/aliases`)}?offset=${offset}&limit=${limit}`
}

/** Longest-first page of the assembly's sequences, read by the API from its stored report. */
export function fetchSequencesFromApi(
  assemblyAccession: string,
  offset = 0,
  limit = BROWSER_SEQUENCES_LIMIT,
): Promise<SequencesPage> {
  return apiGet<SequencesPage>(sequencesApiPath(assemblyAccession), { offset, limit })
}

export interface BrowserSequences {
  rows: ChromosomeFileRow[]
  /** Number of sequences the assembly has (rows.length when everything is shown). */
  total: number
  aliasesUri: string
  source: 'file' | 'api'
}

/**
 * Sequences for the genome browser: chromosomes.json when the assembly has it (chromosome-level
 * assemblies), else the longest sequences straight from the assembly report via the API.
 */
export async function loadBrowserSequences(
  taxid: string,
  assemblyAccession: string,
  pairedAccession?: string | null,
): Promise<BrowserSequences> {
  try {
    const rows = await fetchChromosomesFromFiles(taxid, assemblyAccession, pairedAccession)
    if (rows.length > 0) {
      return {
        rows,
        total: rows.length,
        aliasesUri: await resolveChrAliasesFileUrl(taxid, assemblyAccession, pairedAccession),
        source: 'file',
      }
    }
  } catch {
    // no chromosomes.json: scaffold/contig-level assembly, fall back to the report
  }
  const page = await fetchSequencesFromApi(assemblyAccession, 0, BROWSER_SEQUENCES_LIMIT)
  if (!page.results.length) {
    throw new Error(`No sequences available for ${assemblyAccession}`)
  }
  return {
    rows: page.results,
    total: page.total,
    aliasesUri: sequencesAliasesApiUrl(assemblyAccession, 0, BROWSER_SEQUENCES_LIMIT),
    source: 'api',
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
  opts: { offset?: number; limit?: number; role?: string } = {},
): string {
  const params = new URLSearchParams({
    annotation_ids: annotationIds.join(','),
    offset: String(opts.offset ?? 0),
    limit: String(opts.limit ?? BROWSER_SEQUENCES_LIMIT),
    format: 'tsv',
  })
  if (opts.role) params.set('role', opts.role)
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
  if (!ids.length || !loaded.rows.length || loaded.rows.length > MAX_SEQIDS_SEQUENCES) {
    return loaded.aliasesUri
  }
  // chromosomes.json lists the assembled molecules, the API fallback the longest sequences
  const url =
    loaded.source === 'file'
      ? sequencesSeqidsApiUrl(assemblyAccession, ids, {
          limit: loaded.rows.length,
          role: 'assembled-molecule',
        })
      : sequencesSeqidsApiUrl(assemblyAccession, ids, { limit: loaded.rows.length })
  try {
    const response = await fetch(url)
    // the body is read by the browser from its HTTP cache when JBrowse requests the same url
    return response.ok ? url : loaded.aliasesUri
  } catch {
    return loaded.aliasesUri
  }
}
