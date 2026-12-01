import type { CoverageRange } from "@/lib/genes/coverage"
import {
  clampCoverageRange,
  defaultCoverageRange,
  isDefaultCoverageRange,
} from "@/lib/genes/coverage"
import { ALL_SOURCE_CODES } from "@/lib/genes/filters"
import { parseComparePicks } from "@/lib/genes/compare"
import { MAX_NAMES_GET } from "@/lib/genes/prefix"
import {
  DEFAULT_KEEP,
  parseKeepPolicy,
  type KeepPolicy,
} from "@/lib/genes/annotations-controls"
import {
  parseCommaList,
  parseNameMatch,
  type GenesListFilters,
} from "@/lib/genes/list-filters"
import { decodeCells, decodeIdList, encodeCells, encodeIdList } from "@/lib/genes/url-pack"
import {
  formatReleaseYears,
  parseReleaseYears,
  type ReleaseYears,
} from "@/lib/genes/release"
import { GENES_VIEW_RANKS } from "@/lib/genes/tree"
import {
  DEFAULT_COUNT_UNIT,
  DEFAULT_VIEW,
  parseCountUnit,
  parseView,
  type CountUnit,
  type GenesView,
} from "@/lib/genes/view"

export interface GenesUrlState {
  names: string[]
  exclude: string[]
  /** Comma-list of include taxids (or legacy single). */
  t: string | null
  /** Comma-list of include gene names (or legacy single). */
  g: string | null
  gm: "any" | "all"
  /** Cell pairs `taxid:gene` (may be truncated in URL). */
  c: string | null
  sources: number[] | null
  lo: number | null
  hi: number | null
  /** Selected release years of the Annotations list; null when absent. */
  ry: ReleaseYears | null
  /** Include-scope taxids (query scoping). */
  includeTaxids: number[]
  /** Exclude-scope taxids (query scoping). */
  excludeTaxids: number[]
  /** Overview leaf/root rank (kingdom…genus); null = auto. */
  viewRank: string | null
  /** Active lens; null when missing or invalid in the URL. */
  view: GenesView | null
  /** Count unit; null when missing or invalid. */
  unit: CountUnit | null
  keep: KeepPolicy | null
  q: string | null
  /** Compare tab: the gene drawn. */
  cg: string | null
  /** Compare tab: the chosen annotations (ids); empty = the first rows of the list. */
  cp: string[]
  /** The annotation whose sheet is open (its id); null when closed or not a valid id. */
  a: string | null
  /** What the link asked for and the page will not do, to tell the visitor. */
  ignored: LinkIgnored
}

export interface LinkIgnored {
  /** Names with a `*` (a prefix is picked into exact names in the sheet). */
  wildcards: number
  /** Names past the page's limit. */
  extraNames: number
  /** Source codes that are not a source. */
  sources: number
}

/** One sentence for a link that asked for more than the page does; null when nothing was ignored. */
export function describeIgnored(i: LinkIgnored): string | null {
  const parts: string[] = []
  if (i.extraNames) parts.push(`${i.extraNames} gene name${i.extraNames === 1 ? "" : "s"} over the limit of ${MAX_NAMES_GET}`)
  if (i.wildcards) parts.push(`${i.wildcards} prefix name${i.wildcards === 1 ? "" : "s"} (pick prefixes in the search instead)`)
  if (i.sources) parts.push(`${i.sources} unknown source${i.sources === 1 ? "" : "s"}`)
  return parts.length ? `Parts of this link were ignored: ${parts.join(", ")}.` : null
}

export function listFiltersFromUrlState(
  state: Pick<GenesUrlState, "t" | "g" | "gm" | "c" | "names">,
): GenesListFilters {
  // A list-filter clade is a taxid string; a long list is packed (see url-pack.ts).
  const includeTaxids = state.t?.startsWith("~") ? decodeIdList(state.t).map(String) : parseCommaList(state.t)
  const includeNames = parseCommaList(state.g)
  const includeCells = decodeCells(state.c, state.names)
  return {
    includeTaxids,
    includeNames,
    nameMatch: state.gm,
    includeCells,
  }
}

export function parseGenesSearchParams(
  searchParams: URLSearchParams,
): GenesUrlState {
  const namesRaw = searchParams.get("names") ?? ""
  const nameParts = namesRaw ? namesRaw.split(",").map((n) => n.trim()).filter(Boolean) : []
  // A prefix is picked into exact names in the sheet; a wildcard in a link is dropped.
  const names = nameParts.filter((n) => !n.includes("*"))
  const wildcards = nameParts.length - names.length
  const extraNames = Math.max(0, new Set(names.map((n) => n.toLowerCase())).size - MAX_NAMES_GET)
  const excludeRaw = searchParams.get("exclude") ?? ""
  const exclude = excludeRaw
    ? excludeRaw.split(",").map((n) => n.trim()).filter(Boolean)
    : []

  const t = searchParams.get("t")?.trim() || null
  const g = searchParams.get("g")?.trim() || null
  const gm = parseNameMatch(searchParams.get("gm"))
  const c = searchParams.get("c")?.trim() || null

  const sourcesRaw = searchParams.get("sources")
  let sources: number[] | null = null
  let badSources = 0
  if (sourcesRaw) {
    const codes = sourcesRaw.split(",").map((s) => Number(s.trim()))
    sources = codes.filter((n) => (ALL_SOURCE_CODES as readonly number[]).includes(n))
    badSources = codes.length - sources.length
    // Nothing valid left: the default (every source), not an empty page.
    if (!sources.length) sources = null
  }

  const ry = parseReleaseYears(searchParams.get("ry"))
  const loRaw = searchParams.get("lo")
  const hiRaw = searchParams.get("hi")
  const lo = loRaw != null && /^\d+$/.test(loRaw) ? Number(loRaw) : null
  const hi = hiRaw != null && /^\d+$/.test(hiRaw) ? Number(hiRaw) : null

  const includeTaxids = decodeIdList(searchParams.get("itax"))
  const excludeTaxids = decodeIdList(searchParams.get("etax"))

  const viewRankRaw = searchParams.get("rank")?.trim().toLowerCase() || null
  const viewRank =
    viewRankRaw && (GENES_VIEW_RANKS as readonly string[]).includes(viewRankRaw)
      ? viewRankRaw
      : null

  const view = parseView(searchParams.get("view"))
  const unit = parseCountUnit(searchParams.get("unit"))
  const keep = parseKeepPolicy(searchParams.get("keep"))
  const q = searchParams.get("q")?.trim() || null
  const cg = searchParams.get("cg")?.trim() || null
  const cp = parseComparePicks(searchParams.get("cp"))
  const aRaw = searchParams.get("a")?.trim() || null
  const a = aRaw && /^[\w-]{8,64}$/.test(aRaw) ? aRaw : null

  return {
    names,
    exclude,
    t,
    g,
    gm,
    c,
    sources,
    lo,
    hi,
    ry,
    includeTaxids,
    excludeTaxids,
    viewRank,
    view,
    unit,
    keep,
    q,
    cg,
    cp,
    a,
    ignored: { wildcards, extraNames, sources: badSources },
  }
}

export function resolveCoverageFromUrl(
  state: Pick<GenesUrlState, "lo" | "hi">,
  termCount: number,
): CoverageRange {
  const n = Math.max(0, termCount)
  if (state.lo != null && state.hi != null) {
    return clampCoverageRange({ min: state.lo, max: state.hi }, n)
  }
  return defaultCoverageRange(n)
}

export function buildGenesQueryString(state: {
  names: string[]
  exclude: string[]
  listFilters?: GenesListFilters
  sources: Set<number>
  coverage: CoverageRange | null
  termCount: number
  includeTaxids?: number[]
  excludeTaxids?: number[]
  viewRank?: string | null
  view?: GenesView | null
  unit?: CountUnit | null
  keep?: KeepPolicy | null
  search?: string | null
  release?: ReleaseYears | null
  /** Compare tab: the gene drawn and the annotations chosen; written only on that tab. */
  compareGene?: string | null
  comparePicks?: string[]
  /** Id of the annotation whose sheet is open. */
  sheet?: string | null
}): string {
  const usp = new URLSearchParams()
  if (state.names.length) usp.set("names", state.names.join(","))
  // `exclude` is only written when non-empty (optimistic mask / legacy links).
  if (state.exclude.length) usp.set("exclude", state.exclude.join(","))

  const lf = state.listFilters
  if (lf) {
    if (lf.includeTaxids.length) {
      const nums = lf.includeTaxids.map(Number)
      usp.set("t", nums.every((n) => Number.isSafeInteger(n) && n > 0) ? encodeIdList(nums) : lf.includeTaxids.join(","))
    }
    if (lf.includeNames.length) usp.set("g", lf.includeNames.join(","))
    if (lf.nameMatch === "all" && lf.includeNames.length > 0) {
      usp.set("gm", "all")
    }
    // Never dropped for length: a long list is packed instead (see url-pack.ts).
    if (lf.includeCells.length > 0) {
      usp.set("c", encodeCells(lf.includeCells, state.names))
    }
  }

  if (state.sources.size < ALL_SOURCE_CODES.length) {
    usp.set(
      "sources",
      [...state.sources].sort((a, b) => a - b).join(","),
    )
  }

  const n = Math.max(0, state.termCount)
  const range = state.coverage ? clampCoverageRange(state.coverage, n) : null
  if (range && !isDefaultCoverageRange(range, n)) {
    usp.set("lo", String(range.min))
    usp.set("hi", String(range.max))
  }

  if (state.includeTaxids?.length) {
    usp.set("itax", encodeIdList(state.includeTaxids))
  }
  if (state.excludeTaxids?.length) {
    usp.set("etax", encodeIdList(state.excludeTaxids))
  }
  if (state.viewRank) {
    usp.set("rank", state.viewRank)
  }

  if (state.view && state.view !== DEFAULT_VIEW) {
    usp.set("view", state.view)
  }


  if (state.unit && state.unit !== DEFAULT_COUNT_UNIT) {
    usp.set("unit", state.unit)
  }

  if (state.keep && state.keep !== DEFAULT_KEEP) {
    usp.set("keep", state.keep)
  }
  if (state.search?.trim()) {
    usp.set("q", state.search.trim())
  }
  if (state.release) usp.set("ry", formatReleaseYears(state.release))
  if (state.sheet) usp.set("a", state.sheet)
  if (state.view === "compare") {
    if (state.compareGene) usp.set("cg", state.compareGene)
    if (state.comparePicks?.length) usp.set("cp", state.comparePicks.join(","))
  }
  // Commas and colons are legal in a query and read the same back: leave them unescaped, three
  // characters shorter each (`%2C`, `%3A`), which adds up in a list of 50 names.
  return usp.toString().replace(/%2C/g, ",").replace(/%3A/g, ":")
}
