"use client"

import { useEffect, useRef } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import type {
  AnnotationsSort,
  AnnotationsSortDir,
  GroupMode,
  KeepPolicy,
} from "@/lib/genes/annotations-controls"
import {
  DEFAULT_GROUP,
  DEFAULT_KEEP,
  DEFAULT_SORT,
  DEFAULT_SORT_DIR,
  primarySortDir,
} from "@/lib/genes/annotations-controls"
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
  group: GroupMode
  sort: AnnotationsSort | null
  sortDir: AnnotationsSortDir
  search: string
  raw: GenesUrlState
}

function payloadFromSearchParams(
  searchParams: URLSearchParams,
): GenesHydratePayload {
  const raw = parseGenesSearchParams(searchParams)
  const listFilters = listFiltersFromUrlState(raw)
  const sort =
    raw.sort === undefined ? DEFAULT_SORT : raw.sort
  const sortDir =
    raw.sortDir ??
    (sort != null ? primarySortDir(sort) : DEFAULT_SORT_DIR)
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
    group: raw.group ?? DEFAULT_GROUP,
    sort,
    sortDir,
    search: raw.q ?? "",
    raw,
  }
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
    group: GroupMode
    sort: AnnotationsSort | null
    sortDir: AnnotationsSortDir
    search: string
    /** Encoded selection (`sel=`). */
    sel: string
    ready: boolean
  },
  onHydrate: (parsed: GenesHydratePayload) => void,
) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const hydratedRef = useRef(false)
  const prevViewRef = useRef<GenesView | null>(null)
  const lastWrittenQsRef = useRef<string | null>(null)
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
    const current = searchParams.toString()
    if (!hydratedRef.current) {
      hydratedRef.current = true
      lastWrittenQsRef.current = current
      onHydrate(payloadFromSearchParams(searchParams))
      return
    }
    // Ignore our own push/replace.
    if (current === lastWrittenQsRef.current) return
    lastWrittenQsRef.current = current
    onHydrate(payloadFromSearchParams(searchParams))
  }, [searchParams, onHydrate, pathname])

  // Store → URL.
  useEffect(() => {
    if (!state.ready || !hydratedRef.current) return
    if (pathname !== basePathRef.current) return
    // A legacy `view=selection` link is on its way to /genes/compare: do not rewrite its URL.
    if (state.view === "selection") return
    const qs = buildGenesQueryString(state)
    const current = searchParams.toString()
    if (qs === current) {
      lastWrittenQsRef.current = qs
      prevViewRef.current = state.view
      return
    }
    const href = qs ? `${pathname}?${qs}` : pathname
    const viewChanged =
      prevViewRef.current != null && prevViewRef.current !== state.view

    prevViewRef.current = state.view

    lastWrittenQsRef.current = qs
    if (viewChanged) {
      router.push(href, { scroll: false })
    } else {
      router.replace(href, { scroll: false })
    }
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
    state.group,
    state.sort,
    state.sortDir,
    state.search,
    state.sel,
    state.ready,
    pathname,
    router,
    searchParams,
  ])
}

export { resolveCoverageFromUrl }
