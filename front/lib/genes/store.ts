import { create } from "zustand"

import type { CoverageRange } from "@/lib/genes/coverage"
import {
  clampCoverageRange,
  defaultCoverageRange,
  isDefaultCoverageRange,
} from "@/lib/genes/coverage"
import {
  DEFAULT_GROUP,
  DEFAULT_KEEP,
  DEFAULT_SORT,
  DEFAULT_SORT_DIR,
  type AnnotationsSort,
  type AnnotationsSortDir,
  type GroupMode,
  type KeepPolicy,
} from "@/lib/genes/annotations-controls"
import { defaultSources } from "@/lib/genes/filters"
import {
  EMPTY_LIST_FILTERS,
  type GenesListFilters,
} from "@/lib/genes/list-filters"
import type { ReleaseYears } from "@/lib/genes/release"
import { MAX_NAMES_GET } from "@/lib/genes/prefix"
import type { SelectedTaxon } from "@/lib/genes/taxa"
import { taxidsOf } from "@/lib/genes/taxa"
import { uniqueTerms } from "@/lib/genes/tokenize"
import {
  DEFAULT_COUNT_UNIT,
  DEFAULT_CELL_MODE,
  DEFAULT_VIEW,
  type CellMode,
  type CountUnit,
  type GenesView,
} from "@/lib/genes/view"

export type PopoverId = "coverage" | null

export interface GenesState {
  /** Raw query text in the search input. */
  queryText: string
  /** Names sent to /hits (resolved set after Search / prefix apply). */
  queryNames: string[]
  /**
   * Internal optimistic excludeTerms mask (URL `exclude=` / prune).
   * Not a user-facing Review UI concept (removed in P2).
   */
  excluded: Set<string>
  /** Include-only Annotations list filters. */
  listFilters: GenesListFilters
  sources: Set<number>
  coverage: CoverageRange | null
  /** Selected release years of the Annotations list (URL `ry`). */
  release: ReleaseYears | null
  keep: KeepPolicy
  group: GroupMode
  /** Null = no column sort (annotationId order). */
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  /** Species / assembly search (URL `q`). */
  search: string
  expanded: Set<string>
  openPopover: PopoverId
  /** Include-scope taxa (labels + taxids). */
  includeTaxa: SelectedTaxon[]
  /** Exclude-scope taxa (labels + taxids). */
  excludeTaxa: SelectedTaxon[]
  /**
   * Overview rank: taxa at this rank become heatmap roots.
   * null = auto roots (include taxids / children of Eukaryota).
   */
  viewRank: string | null
  /** Active lens: distribution | annotations | compare. */
  view: GenesView
  /** What the Taxonomy cells show. */
  cells: CellMode
  /** Heatmap count unit. */
  unit: CountUnit
  /** Hydrated from URL once. */
  urlReady: boolean

  setQueryText: (text: string) => void
  setQueryNames: (names: string[]) => void
  setExcluded: (excluded: Set<string>) => void
  toggleSource: (code: number) => void
  setSources: (sources: Set<number>) => void
  setCoverage: (range: CoverageRange | null, termCount: number) => void
  setListFilters: (filters: GenesListFilters) => void
  patchListFilters: (patch: Partial<GenesListFilters>) => void
  setRelease: (range: ReleaseYears | null) => void
  setKeep: (keep: KeepPolicy) => void
  setGroup: (group: GroupMode) => void
  setSort: (sort: AnnotationsSort | null, sortDir?: AnnotationsSortDir) => void
  setSearch: (search: string) => void
  toggleExpanded: (id: string) => void
  setExpanded: (ids: Set<string>) => void
  setPopover: (id: PopoverId) => void
  setTaxa: (include: SelectedTaxon[], exclude: SelectedTaxon[]) => void
  /** Refresh labels once the flattened taxon tree is available. */
  relabelTaxa: (labelFor: (taxid: number) => string | undefined) => void
  setViewRank: (rank: string | null) => void
  setView: (view: GenesView) => void
  setCells: (cells: CellMode) => void
  setUnit: (unit: CountUnit) => void
  /**
   * Annotations list Reset: clears list filters, sources, coverage, keep,
   * group, sort, search, excluded, selections. Does not touch query,
   * viewRank, unit, or pins.
   */
  resetViewFilters: () => void
  clearGeneSet: () => void
  hydrateFromUrl: (partial: Partial<{
    queryNames: string[]
    excluded: Set<string>
    listFilters: GenesListFilters
    sources: Set<number>
    coverage: CoverageRange | null
    release: ReleaseYears | null
    includeTaxa: SelectedTaxon[]
    excludeTaxa: SelectedTaxon[]
    viewRank: string | null
    view: GenesView
    unit: CountUnit
    cells: CellMode
    keep: KeepPolicy
    group: GroupMode
    sort: AnnotationsSort | null
    sortDir: AnnotationsSortDir
    search: string
  }>) => void
  setUrlReady: (ready: boolean) => void
}

/** Convenience getters used by hooks that still want bare taxid arrays. */
export function includeTaxids(state: Pick<GenesState, "includeTaxa">): number[] {
  return taxidsOf(state.includeTaxa)
}

export function excludeTaxids(state: Pick<GenesState, "excludeTaxa">): number[] {
  return taxidsOf(state.excludeTaxa)
}

export const useGenesStore = create<GenesState>((set, get) => ({
  queryText: "",
  queryNames: [],
  excluded: new Set(),
  listFilters: { ...EMPTY_LIST_FILTERS },
  sources: defaultSources(),
  coverage: null,
  release: null,
  keep: DEFAULT_KEEP,
  group: DEFAULT_GROUP,
  sort: DEFAULT_SORT,
  sortDir: DEFAULT_SORT_DIR,
  search: "",
  expanded: new Set(),
  openPopover: null,
  includeTaxa: [],
  excludeTaxa: [],
  viewRank: null,
  view: DEFAULT_VIEW,
  unit: DEFAULT_COUNT_UNIT,
  cells: DEFAULT_CELL_MODE,
  urlReady: false,

  setQueryText: (text) => set({ queryText: text }),
  setQueryNames: (names) =>
    set({
      queryNames: names,
      listFilters: { ...EMPTY_LIST_FILTERS },
    }),
  setExcluded: (excluded) =>
    set({ excluded }),

  toggleSource: (code) => {
    const next = new Set(get().sources)
    if (next.has(code)) next.delete(code)
    else next.add(code)
    set({ sources: next })
  },
  setSources: (sources) => set({ sources }),

  setCoverage: (range, termCount) => {
    if (!range || isDefaultCoverageRange(range, termCount)) {
      set({ coverage: null })
      return
    }
    set({
      coverage: clampCoverageRange(range, termCount),
    })
  },
  setListFilters: (filters) =>
    set({
      listFilters: filters,
    }),
  patchListFilters: (patch) => {
    const listFilters = { ...get().listFilters, ...patch }
    set({
      listFilters,
    })
  },

  setRelease: (release) => set({ release }),
  setKeep: (keep) => set({ keep }),
  setGroup: (group) => set({ group }),
  setSort: (sort, sortDir) =>
    set({
      sort,
      ...(sortDir !== undefined
        ? { sortDir }
        : sort == null
          ? { sortDir: DEFAULT_SORT_DIR }
          : {}),
    }),
  setSearch: (search) => set({ search }),

  toggleExpanded: (id) => {
    const next = new Set(get().expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    set({ expanded: next })
  },
  setExpanded: (ids) => set({ expanded: ids }),

  setPopover: (id) => set({ openPopover: id }),
  setTaxa: (include, exclude) =>
    set({
      includeTaxa: include,
      excludeTaxa: exclude,
      listFilters: {
        ...get().listFilters,
        includeTaxids: [],
        includeCells: [],
      },
      viewRank: null,
    }),
  relabelTaxa: (labelFor) => {
    const map = (list: SelectedTaxon[]) =>
      list.map((taxon) => {
        const label = labelFor(taxon.taxid)
        return label && label !== taxon.label ? { ...taxon, label } : taxon
      })
    set({
      includeTaxa: map(get().includeTaxa),
      excludeTaxa: map(get().excludeTaxa),
    })
  },
  setViewRank: (rank) =>
    set({
      viewRank: rank,
      expanded: new Set(),
    }),
  setView: (view) => set({ view }),
  setCells: (cells) => set({ cells }),
  setUnit: (unit) => set({ unit }),
  resetViewFilters: () =>
    set({
      sources: defaultSources(),
      coverage: null,
      release: null,
      listFilters: { ...EMPTY_LIST_FILTERS },
      excluded: new Set(),
      keep: DEFAULT_KEEP,
      group: DEFAULT_GROUP,
      sort: DEFAULT_SORT,
      sortDir: DEFAULT_SORT_DIR,
      search: "",
      // Does not clear viewRank / unit / queryNames / pins
    }),
  clearGeneSet: () =>
    set({
      queryNames: [],
      queryText: "",
      excluded: new Set(),
      listFilters: { ...EMPTY_LIST_FILTERS },
      coverage: null,
      release: null,
      keep: DEFAULT_KEEP,
      group: DEFAULT_GROUP,
      sort: DEFAULT_SORT,
      sortDir: DEFAULT_SORT_DIR,
      search: "",
      expanded: new Set(),
      view: DEFAULT_VIEW,
      unit: DEFAULT_COUNT_UNIT,
      cells: DEFAULT_CELL_MODE,
    }),

  hydrateFromUrl: (partial) => {
    const cappedNames =
      partial.queryNames !== undefined
        ? uniqueTerms(partial.queryNames, MAX_NAMES_GET)
        : undefined
    set({
      ...(cappedNames !== undefined
        ? { queryNames: cappedNames, queryText: "" }
        : {}),
      ...(partial.excluded !== undefined ? { excluded: partial.excluded } : {}),
      ...(partial.listFilters !== undefined
        ? { listFilters: partial.listFilters }
        : {}),
      ...(partial.sources != null ? { sources: partial.sources } : {}),
      ...(partial.coverage !== undefined ? { coverage: partial.coverage } : {}),
      ...(partial.release !== undefined ? { release: partial.release } : {}),
      ...(partial.includeTaxa !== undefined
        ? { includeTaxa: partial.includeTaxa }
        : {}),
      ...(partial.excludeTaxa !== undefined
        ? { excludeTaxa: partial.excludeTaxa }
        : {}),
      ...(partial.viewRank !== undefined ? { viewRank: partial.viewRank } : {}),
      ...(partial.view !== undefined ? { view: partial.view } : {}),
      ...(partial.unit !== undefined ? { unit: partial.unit } : {}),
      ...(partial.cells !== undefined ? { cells: partial.cells } : {}),
      ...(partial.keep !== undefined ? { keep: partial.keep } : {}),
      ...(partial.group !== undefined ? { group: partial.group } : {}),
      ...(partial.sort !== undefined ? { sort: partial.sort } : {}),
      ...(partial.sortDir !== undefined ? { sortDir: partial.sortDir } : {}),
      ...(partial.search !== undefined ? { search: partial.search } : {}),
    })
  },
  setUrlReady: (ready) => set({ urlReady: ready }),
}))

/**
 * Heatmap rank when store `viewRank` is null: kingdom if there are no include
 * taxa, otherwise auto (null). Never writes back into the store/URL.
 */
export function effectiveViewRank(
  viewRank: string | null,
  includeTaxidCount: number,
): string | null {
  if (viewRank != null) return viewRank
  return includeTaxidCount === 0 ? "kingdom" : null
}

/** Active (non-excluded) resolved names. */
export function activeNames(
  resolved: string[],
  excluded: Set<string>,
): string[] {
  return resolved.filter((n) => !excluded.has(n.toLowerCase()))
}

export function effectiveCoverage(
  coverage: CoverageRange | null,
  termCount: number,
): CoverageRange {
  return coverage ?? defaultCoverageRange(termCount)
}
