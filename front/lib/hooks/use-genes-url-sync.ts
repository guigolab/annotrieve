"use client"

import { useEffect, useRef } from "react"
import { usePathname, useSearchParams } from "next/navigation"

import type { KeepPolicy } from "@/lib/genes/annotations-controls"
import { DEFAULT_KEEP } from "@/lib/genes/annotations-controls"
import type { CoverageRange } from "@/lib/genes/coverage"
import type { SelectedTaxon } from "@/lib/genes/taxa"
import { taxaFromIds } from "@/lib/genes/taxa"
import type { ReleaseYears } from "@/lib/genes/release"
import type { GenesListFilters } from "@/lib/genes/list-filters"
import {
  buildGenesQueryString,
  listFiltersFromUrlState,
  parseGenesSearchParams,
  resolveCoverageFromUrl,
  type GenesUrlState,
} from "@/lib/genes/url"
import {
  DEFAULT_COUNT_UNIT,
  resolveViewFromUrl,
  type CountUnit,
  type GenesView,
} from "@/lib/genes/view"

export type GenesHydratePayload = {
  queryNames: string[]
  excluded: Set<string>
  listFilters: GenesListFilters
  sources: Set<number> | null
  coverage: CoverageRange | null
  release: ReleaseYears | null
  includeTaxa: SelectedTaxon[]
  excludeTaxa: SelectedTaxon[]
  viewRank: string | null
  view: GenesView
  unit: CountUnit
  keep: KeepPolicy
  search: string
  compareGene: string | null
  comparePicks: string[]
  /** Annotation whose sheet the link opens. */
  sheet: string | null
  raw: GenesUrlState
}

function payloadFromSearchParams(
  searchParams: URLSearchParams,
): GenesHydratePayload {
  const raw = parseGenesSearchParams(searchParams)
  const listFilters = listFiltersFromUrlState(raw)
  return {
    queryNames: raw.names,
    excluded: new Set(raw.exclude.map((n) => n.toLowerCase())),
    listFilters,
    sources: raw.sources != null ? new Set(raw.sources) : null,
    coverage: null, // resolved later when termCount known
    release: raw.ry,
    includeTaxa: taxaFromIds(raw.includeTaxids),
    excludeTaxa: taxaFromIds(raw.excludeTaxids),
    viewRank: raw.viewRank,
    view: resolveViewFromUrl({ view: raw.view }),
    unit: raw.unit ?? DEFAULT_COUNT_UNIT,
    keep: raw.keep ?? DEFAULT_KEEP,
    search: raw.q ?? "",
    compareGene: raw.cg,
    comparePicks: raw.cp,
    sheet: raw.a,
    raw,
  }
}

/** The same query in the one spelling `URLSearchParams.toString()` gives, for comparing. */
const canonical = (qs: string) => new URLSearchParams(qs).toString()

/**
 * Write the query through the History API. Next 14.1+ patches `pushState` / `replaceState` so
 * `useSearchParams` follows, and nothing is fetched: `router.replace` in a static export asks the
 * server for the page's RSC payload on every change, with the whole query string in the request.
 * The URL is relative (`?…`, or `./` for none), which keeps the basePath Next adds itself.
 */
function writeQuery(qs: string, push: boolean) {
  const url = qs ? `?${qs}` : "./"
  if (push) window.history.pushState(null, "", url)
  else window.history.replaceState(null, "", url)
}

/**
 * Sync genes URL with store state.
 * Push only when changing `view`; every other change replaces.
 * External URL changes (Back/Forward) re-hydrate the store.
 */
export function useGenesUrlSync(
  state: {
    names: string[]
    exclude: string[]
    listFilters: GenesListFilters
    sources: Set<number>
    coverage: CoverageRange | null
    release: ReleaseYears | null
    termCount: number
    includeTaxids: number[]
    excludeTaxids: number[]
    viewRank: string | null
    view: GenesView
    unit: CountUnit
      keep: KeepPolicy
    search: string
    compareGene: string | null
    comparePicks: string[]
    /** Id of the annotation whose sheet is open (or being opened from the URL). */
    sheet: string | null
    ready: boolean
  },
  onHydrate: (parsed: GenesHydratePayload) => void,
) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const hydratedRef = useRef(false)
  const prevViewRef = useRef<GenesView | null>(null)
  const prevSheetRef = useRef<string | null>(null)
  /** The sheet's open added a history entry, so closing it is a Back. */
  const sheetPushedRef = useRef(false)
  const lastWrittenQsRef = useRef<string | null>(null)
  /**
   * Set when the hydrate effect took an external URL change (Back/Forward). The write effect of
   * that same commit still holds the old store state, and writing it would undo the change.
   */
  const skipWriteRef = useRef(false)
  /** Times of the latest writes: a runaway loop is cut instead of freezing the page. */
  const writeTimesRef = useRef<number[]>([])
  /** The page this hook was mounted on; never write or read the URL of another page. */
  const basePathRef = useRef(pathname)

  // Re-hydrate on every mount (store is a singleton and survives navigation).
  useEffect(() => {
    return () => {
      hydratedRef.current = false
    }
  }, [])

  // Initial hydrate + Back/Forward (external URL changes).
  useEffect(() => {
    // Leaving the page: searchParams already belong to the next route.
    if (pathname !== basePathRef.current) return
    // Flow params (step, selection…) belong to the page, not the store.
    const current = canonical(searchParams.toString())
    if (!hydratedRef.current) {
      hydratedRef.current = true
      lastWrittenQsRef.current = current
      onHydrate(payloadFromSearchParams(searchParams))
      return
    }
    // Ignore our own push/replace.
    if (current === lastWrittenQsRef.current) return
    lastWrittenQsRef.current = current
    skipWriteRef.current = true
    onHydrate(payloadFromSearchParams(searchParams))
  }, [searchParams, onHydrate, pathname])

  // Store → URL.
  useEffect(() => {
    if (!state.ready || !hydratedRef.current) return
    if (pathname !== basePathRef.current) return
    if (skipWriteRef.current) {
      skipWriteRef.current = false
      return
    }
    const qs = buildGenesQueryString(state)
    const written = canonical(qs)
    const current = canonical(searchParams.toString())
    if (written === current) {
      lastWrittenQsRef.current = written
      prevViewRef.current = state.view
      prevSheetRef.current = state.sheet
      return
    }
    const viewChanged =
      prevViewRef.current != null && prevViewRef.current !== state.view
    const prevSheet = prevSheetRef.current
    const sheetOpened = prevSheet == null && state.sheet != null

    prevViewRef.current = state.view
    prevSheetRef.current = state.sheet

    // Closing a sheet that its own open pushed is a Back: the history does not fill with copies
    // of the same page. The popstate that follows finds the store already in step.
    if (prevSheet != null && state.sheet == null && sheetPushedRef.current) {
      sheetPushedRef.current = false
      lastWrittenQsRef.current = written
      window.history.back()
      return
    }

    const now = Date.now()
    const times = writeTimesRef.current.filter((t) => now - t < 1000)
    if (times.length >= 20) {
      console.error("Genes URL sync: too many writes in one second, not writing", { qs })
      return
    }
    writeTimesRef.current = [...times, now]

    lastWrittenQsRef.current = written
    sheetPushedRef.current = sheetOpened
    writeQuery(qs, viewChanged || sheetOpened)
  }, [
    state.names,
    state.exclude,
    state.listFilters,
    state.sources,
    state.coverage,
    state.release,
    state.termCount,
    state.includeTaxids,
    state.excludeTaxids,
    state.viewRank,
    state.view,
    state.unit,
    state.keep,
    state.search,
    state.compareGene,
    state.comparePicks,
    state.sheet,
    state.ready,
    pathname,
    searchParams,
  ])
}

export { resolveCoverageFromUrl }
