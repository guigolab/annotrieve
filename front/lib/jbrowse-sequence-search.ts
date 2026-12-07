/**
 * Makes JBrowse's own location box find every sequence of an assembly, not only the ones the
 * viewer has loaded (the longest ones, for assemblies without chromosomes.json).
 *
 * - A text-search adapter asks the API (/assemblies/{acc}/sequences?q=) for matching sequences, so
 *   the box suggests them as the user types.
 * - JBrowse can only navigate to sequences it has loaded. When the user picks (or types) one that
 *   is not loaded, a middleware on the view's navToLocString hands it to the page instead, which
 *   adds it to the viewer and opens it. Only sequences the adapter has just suggested are handed
 *   over; anything else goes through JBrowse unchanged (and gets its usual error).
 */
import Plugin from '@jbrowse/core/Plugin'
import type PluginManager from '@jbrowse/core/PluginManager'
import TextSearchAdapterType from '@jbrowse/core/pluggableElementTypes/TextSearchAdapterType'
import { ConfigurationSchema, readConfObject } from '@jbrowse/core/configuration'
import BaseResult from '@jbrowse/core/TextSearch/BaseResults'
import { addMiddleware, type IAnyStateTreeNode } from 'mobx-state-tree'
import { browserRefName, fetchSequencesFromApi, type ChromosomeFileRow } from '@/lib/api/files'

export const SEQUENCE_SEARCH_ADAPTER = 'AnnotrieveSequenceTextSearchAdapter'
const SUGGESTIONS = 10

/** What the page tells the adapter about one assembly shown in the viewer. */
export interface SequenceSearchTarget {
  accession: string
  /** Reference names the viewer has loaded. */
  loaded: () => Set<string>
  /** Add a sequence that is not loaded to the viewer and open it. */
  open: (row: ChromosomeFileRow) => void
}

const targets = new Map<string, SequenceSearchTarget>()
// sequences the adapter suggested recently, by lower-case ref name (what navigation receives)
const suggested = new Map<string, ChromosomeFileRow>()

export function registerSequenceSearch(assemblyName: string, target: SequenceSearchTarget): () => void {
  targets.set(assemblyName, target)
  return () => {
    if (targets.get(assemblyName) === target) targets.delete(assemblyName)
  }
}

function identifiers(row: ChromosomeFileRow): string[] {
  return [
    browserRefName(row),
    row.chr_name,
    row.sequence_name,
    row.ucsc_style_name,
    row.genbank_accession,
    row.refseq_accession,
  ].filter((v): v is string => typeof v === 'string' && v.trim() !== '')
}

export function sequenceLocString(row: ChromosomeFileRow): string {
  const end = Math.min(100000, Number(row.length) || 100000)
  return `${browserRefName(row)}:1..${end}`
}

/** Suggestions for one query: matching sequences, as JBrowse search results. */
export async function searchSequences(
  assemblyName: string,
  queryString: string,
  searchType?: string,
): Promise<BaseResult[]> {
  const target = targets.get(assemblyName)
  const query = queryString.trim()
  if (!target || !query || query.length > 100) return []
  let rows: ChromosomeFileRow[]
  try {
    rows = (await fetchSequencesFromApi(target.accession, 0, SUGGESTIONS, query)).results
  } catch {
    return []
  }
  const lower = query.toLowerCase()
  if (searchType === 'exact') {
    rows = rows.filter((row) => identifiers(row).some((id) => id.toLowerCase() === lower))
  }
  const loaded = target.loaded()
  return rows
    .map((row) => {
      const refName = browserRefName(row)
      // JBrowse already lists loaded names that start with the query
      if (loaded.has(refName) && refName.toLowerCase().startsWith(lower)) return null
      suggested.set(refName.toLowerCase(), row)
      // show the identifier the query matched when it is not the name (JBrowse filters on this text)
      const via = identifiers(row).find((id) => id !== refName && id.toLowerCase().includes(lower))
      return new BaseResult({
        label: refName,
        displayString: via ? `${refName} (${via})` : refName,
        locString: sequenceLocString(row),
      })
    })
    .filter((r): r is BaseResult => r !== null)
}

class SequenceTextSearchAdapter {
  private assemblyNames: string[]

  constructor(config: unknown) {
    this.assemblyNames = readConfObject(config as Parameters<typeof readConfObject>[0], 'assemblyNames') ?? []
  }

  async searchIndex(args: { queryString: string; searchType?: string }) {
    const results = await Promise.all(
      this.assemblyNames.map((name) => searchSequences(name, args.queryString, args.searchType)),
    )
    return results.flat()
  }

  freeResources() {}
}

const configSchema = ConfigurationSchema(
  SEQUENCE_SEARCH_ADAPTER,
  {
    assemblyNames: { type: 'stringArray', defaultValue: [] },
  },
  { explicitlyTyped: true, explicitIdentifier: 'textSearchAdapterId' },
)

export class SequenceSearchPlugin extends Plugin {
  name = 'AnnotrieveSequenceSearchPlugin'

  install(pluginManager: PluginManager) {
    pluginManager.addTextSearchAdapterType(
      () =>
        new TextSearchAdapterType({
          name: SEQUENCE_SEARCH_ADAPTER,
          displayName: 'Annotrieve sequence search',
          configSchema,
          AdapterClass: SequenceTextSearchAdapter as never,
        }),
    )
  }

  configure() {}
}

/** The aggregate text-search adapter to pass to createViewState for this assembly. */
export function sequenceSearchAdapterConfig(assemblyName: string) {
  return {
    type: SEQUENCE_SEARCH_ADAPTER,
    textSearchAdapterId: `annotrieve-sequences-${assemblyName}`,
    assemblyNames: [assemblyName],
  }
}

/** Ref name of a single location string ("name", "name:1..100", "name:1-100"). */
export function refNameOf(loc: string): string | null {
  const one = loc.trim()
  if (!one || /\s/.test(one)) return null
  const colon = one.lastIndexOf(':')
  return colon > 0 && /^[\d,.\-]+$/.test(one.slice(colon + 1)) ? one.slice(0, colon) : one
}

/**
 * Hand navigation to a suggested-but-not-loaded sequence over to the page. Returns the disposer.
 */
export function interceptSequenceNavigation(view: IAnyStateTreeNode, assemblyName: string): () => void {
  return addMiddleware(view, (call, next, abort) => {
    if (call.name === 'navToLocString' && call.context === view) {
      const target = targets.get(assemblyName)
      const ref = refNameOf(String(call.args[0] ?? ''))
      const row = ref ? suggested.get(ref.toLowerCase()) : undefined
      if (target && ref && row && !target.loaded().has(browserRefName(row))) {
        target.open(row)
        abort(Promise.resolve())
        return
      }
    }
    next(call)
  })
}
