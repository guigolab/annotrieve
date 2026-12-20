import type { FlatTreeNode } from "@/lib/api/taxons"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import {
  DEFAULT_GROUP,
  DEFAULT_KEEP,
  DEFAULT_SORT,
  DEFAULT_SORT_DIR,
  isDefaultAnnotationsSort,
  type AnnotationsSort,
  type AnnotationsSortDir,
  type GroupMode,
  type KeepPolicy,
} from "@/lib/genes/annotations-controls"
import type { GenesFilter } from "@/lib/genes/filters"
import {
  applyKeep,
  applySearch,
  buildGroupedRows,
  scoreAnnotations,
  sortItems,
  type PipelineRow,
  type ScoredAnnotation,
} from "@/lib/genes/keep"

export interface AnnotationsPipelineResult {
  /** Rows after list filters + sources + coverage (before keep). */
  filteredTotal: number
  /** Rows after keep. */
  keptTotal: number
  /** Rows the keep policy chose from (after every filter and the search, before keep). */
  candidateTotal: number
  /** Rows after search (what the table shows as data rows). */
  visibleTotal: number
  /** Distinct species in visible annotation rows. */
  visibleSpecies: number
  /** Flat virtual list including group headers. */
  rows: PipelineRow[]
  /** Annotation rows only (post-search, pre-group expansion). */
  annotations: ScoredAnnotation[]
  /**
   * With a keep policy (best / latest): per species, its annotations the list does not show,
   * newest first, for the "+N more" under a species. Empty when every annotation is shown.
   */
  othersBySpecies: Map<number, ScoredAnnotation[]>
  /** These annotations of the search, listed or not: a ticked row outlives the filter that hides it. */
  find: (ids: ReadonlySet<string>) => ScoredAnnotation[]
}

/**
 * Pipeline: filterIndexed (scope→list→sources) → search → keep → sort.
 * The search runs before keep, so a species is found by any of its assemblies.
 */
export function runAnnotationsPipeline(opts: {
  adapter: GenesHitsAdapter
  filter: GenesFilter
  taxonIndex: Map<string, FlatTreeNode>
  keep?: KeepPolicy
  group?: GroupMode
  sort?: AnnotationsSort | null
  sortDir?: AnnotationsSortDir
  search?: string
}): AnnotationsPipelineResult {
  const keep = opts.keep ?? DEFAULT_KEEP
  const group = opts.group ?? DEFAULT_GROUP
  const sort = opts.sort === undefined ? DEFAULT_SORT : opts.sort
  const sortDir = opts.sortDir ?? DEFAULT_SORT_DIR
  const search = opts.search ?? ""

  const page = opts.adapter.annotations(opts.filter, {
    limit: Number.MAX_SAFE_INTEGER,
    offset: 0,
  })
  const filteredTotal = page.total
  const kById = new Map<string, number>()
  for (let i = 0; i < page.results.length; i++) {
    kById.set(page.results[i]!.annotationId, page.matched[i] ?? 0)
  }

  const scored = scoreAnnotations(page.results, kById, opts.taxonIndex)
  const matching = applySearch(scored, search, opts.taxonIndex)
  const kept = applyKeep(matching, keep)
  // The default order is the adapter's own (most genes first).
  const searched = !sort || isDefaultAnnotationsSort(sort, sortDir) ? kept : sortItems(kept, sort, sortDir)
  const othersBySpecies = keep === "all" ? new Map<number, ScoredAnnotation[]>() : hiddenBySpecies(scored, searched)
  const species = new Set(searched.map((s) => s.speciesId))
  const rows = buildGroupedRows(searched, group, sort, opts.taxonIndex, sortDir)

  return {
    filteredTotal,
    keptTotal: kept.length,
    candidateTotal: matching.length,
    visibleTotal: searched.length,
    visibleSpecies: species.size,
    rows,
    annotations: searched,
    othersBySpecies,
    find: (ids) => scoreAnnotations(opts.adapter.rows.filter((r) => ids.has(r.annotationId)), kById, opts.taxonIndex),
  }
}

/** The annotations of each shown species that the keep policy left out, newest first. */
export function hiddenBySpecies(all: ScoredAnnotation[], shown: ScoredAnnotation[]): Map<number, ScoredAnnotation[]> {
  const shownIds = new Set(shown.map((s) => s.row.annotationId))
  const species = new Set(shown.map((s) => s.speciesId))
  const out = new Map<number, ScoredAnnotation[]>()
  for (const item of all) {
    if (shownIds.has(item.row.annotationId) || !species.has(item.speciesId)) continue
    const list = out.get(item.speciesId)
    if (list) list.push(item)
    else out.set(item.speciesId, [item])
  }
  for (const list of out.values()) {
    list.sort((a, b) => (b.row.releaseDate ?? "").localeCompare(a.row.releaseDate ?? "") || a.row.annotationId.localeCompare(b.row.annotationId))
  }
  return out
}
