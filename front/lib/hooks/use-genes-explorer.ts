"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { HitTerm } from "@/lib/api/xrefs-types"
import { createClientHitsAdapter } from "@/lib/genes/adapter"
import {
  clampCoverageRange,
  isDefaultCoverageRange,
} from "@/lib/genes/coverage"
import { defaultSources, makeFilter } from "@/lib/genes/filters"
import {
  activeNames,
  effectiveCoverage,
  effectiveViewRank,
  excludeTaxids as excludeTaxidsOf,
  includeTaxids as includeTaxidsOf,
  useGenesStore,
} from "@/lib/genes/store"
import { runAnnotationsPipeline } from "@/lib/genes/annotations-pipeline"
import { buildTaxonIndex } from "@/lib/genes/taxon-index"
import { GENES_RANK_TAXON_CAP } from "@/components/genes/genes-overview-constants"
import {
  allowedGenesViewRanks,
  type HitRankStat,
} from "@/lib/genes/tree"
import { getAnnotation } from "@/lib/api/annotations"
import { toPortalAnnotation } from "@/lib/annotation-display"
import { useUIStore } from "@/lib/stores/ui"
import { describeIgnored, resolveCoverageFromUrl } from "@/lib/genes/url"
import {
  useGenesUrlSync,
  type GenesHydratePayload,
} from "@/lib/hooks/use-genes-url-sync"
import { useGenesHits } from "@/lib/hooks/use-genes-hits"
import { useFlattenedTreeStore } from "@/lib/stores/flattened-tree"
import { toast } from "sonner"
import { useCompareStore } from "@/lib/genes/compare-store"
import { decodeSelection, selectionMatches } from "@/lib/genes/selection-url"
import { useSharedSelection } from "@/lib/genes/shared-selection"

/** Stable empty list so memo deps keyed on the hit terms do not churn before data arrives. */
const EMPTY_TERMS: HitTerm[] = []

export function useGenesExplorer() {
  const queryNames = useGenesStore((s) => s.queryNames)
  const excluded = useGenesStore((s) => s.excluded)
  const listFilters = useGenesStore((s) => s.listFilters)
  const sources = useGenesStore((s) => s.sources)
  const coverage = useGenesStore((s) => s.coverage)
  const release = useGenesStore((s) => s.release)
  const expanded = useGenesStore((s) => s.expanded)
  const includeTaxa = useGenesStore((s) => s.includeTaxa)
  const excludeTaxa = useGenesStore((s) => s.excludeTaxa)
  const viewRank = useGenesStore((s) => s.viewRank)
  const view = useGenesStore((s) => s.view)
  const unit = useGenesStore((s) => s.unit)
  const keep = useGenesStore((s) => s.keep)
  const group = useGenesStore((s) => s.group)
  const sort = useGenesStore((s) => s.sort)
  const sortDir = useGenesStore((s) => s.sortDir)
  const search = useGenesStore((s) => s.search)
  const urlReady = useGenesStore((s) => s.urlReady)

  const setCoverage = useGenesStore((s) => s.setCoverage)
  const toggleSource = useGenesStore((s) => s.toggleSource)
  const patchListFilters = useGenesStore((s) => s.patchListFilters)
  const setKeep = useGenesStore((s) => s.setKeep)
  const setRelease = useGenesStore((s) => s.setRelease)
  const setSort = useGenesStore((s) => s.setSort)
  const setSearch = useGenesStore((s) => s.setSearch)
  const toggleExpanded = useGenesStore((s) => s.toggleExpanded)
  const setExpanded = useGenesStore((s) => s.setExpanded)
  const setTaxa = useGenesStore((s) => s.setTaxa)
  const relabelTaxa = useGenesStore((s) => s.relabelTaxa)
  const setViewRank = useGenesStore((s) => s.setViewRank)
  const setView = useGenesStore((s) => s.setView)
  const setUnit = useGenesStore((s) => s.setUnit)
  const resetViewFilters = useGenesStore((s) => s.resetViewFilters)
  const hydrateFromUrl = useGenesStore((s) => s.hydrateFromUrl)
  const setUrlReady = useGenesStore((s) => s.setUrlReady)

  const includeTaxids = useMemo(() => includeTaxidsOf({ includeTaxa }), [includeTaxa])
  const excludeTaxids = useMemo(() => excludeTaxidsOf({ excludeTaxa }), [excludeTaxa])

  const pendingUrl = useRef<GenesHydratePayload | null>(null)
  // The annotation sheet is part of the URL: `a=<annotation id>`. A link that carries it opens the
  // sheet once the annotation is fetched; until then the id is held so the URL keeps it.
  const openSheetId = useUIStore((s) =>
    s.rightSidebar.isOpen && s.rightSidebar.view === "file-overview"
      ? ((s.rightSidebar.data.annotation as { annotation_id?: string } | undefined)?.annotation_id ?? null)
      : null,
  )
  const [pendingSheet, setPendingSheet] = useState<string | null>(null)
  const sheetId = openSheetId ?? pendingSheet

  const flatNodes = useFlattenedTreeStore((s) => s.flatNodes)
  const fetchFlattenedTree = useFlattenedTreeStore((s) => s.fetchFlattenedTree)
  const treeError = useFlattenedTreeStore((s) => s.error)

  useEffect(() => {
    void fetchFlattenedTree()
  }, [fetchFlattenedTree])

  const taxonIndex = useMemo(() => buildTaxonIndex(flatNodes), [flatNodes])

  useEffect(() => {
    if (!taxonIndex.size) return
    if (!includeTaxa.length && !excludeTaxa.length) return
    relabelTaxa((taxid) => taxonIndex.get(String(taxid))?.scientific_name)
  }, [taxonIndex, includeTaxa.length, excludeTaxa.length, relabelTaxa])

  // The store outlives the page. Until the URL is re-read on the next mount, do not let
  // stale store state be written back to the URL (this ping-pongs with Back/Forward).
  useEffect(() => () => setUrlReady(false), [setUrlReady])

  const onHydrate = useCallback(
    (parsed: GenesHydratePayload) => {
      pendingUrl.current = parsed
      hydrateFromUrl({
        queryNames: parsed.queryNames,
        excluded: parsed.excluded,
        listFilters: parsed.listFilters,
        sources: parsed.sources ?? undefined,
        includeTaxa: parsed.includeTaxa,
        excludeTaxa: parsed.excludeTaxa,
        viewRank: parsed.viewRank,
        view: parsed.view,
        unit: parsed.unit,
        release: parsed.release,
        keep: parsed.keep,
        search: parsed.search,
      })
      const ignored = describeIgnored(parsed.raw.ignored)
      if (ignored) toast.warning(ignored, { id: "genes-link-ignored", duration: 8000 })
      const wanted = parsed.sheet
      const ui = useUIStore.getState()
      const showing =
        ui.rightSidebar.isOpen && ui.rightSidebar.view === "file-overview"
          ? ((ui.rightSidebar.data.annotation as { annotation_id?: string } | undefined)?.annotation_id ?? null)
          : null
      if (!wanted && showing) {
        ui.closeRightSidebar()
      } else if (wanted && wanted !== showing) {
        setPendingSheet(wanted)
        void getAnnotation(wanted)
          .then((record) => {
            const annotation = toPortalAnnotation(record)
            if (!annotation) throw new Error("annotation not readable")
            // The sheet opens on its Genes tab with the link's query, as a row click does.
            useUIStore
              .getState()
              .openRightSidebar("file-overview", {
                annotation,
                geneContext: { names: parsed.queryNames, aliasNames: [], focus: null },
              })
          })
          .catch(() => toast.error("Could not open the annotation this link points to"))
          .finally(() => setPendingSheet((cur) => (cur === wanted ? null : cur)))
      }
      // A shared selection waits for the visitor's answer; it never replaces their pins by itself.
      const refs = decodeSelection(parsed.raw.sel)
      if (refs.length && !selectionMatches(useCompareStore.getState().pins, refs)) {
        useSharedSelection.getState().capture(refs)
      }
      setUrlReady(true)
    },
    [hydrateFromUrl, setUrlReady],
  )

  const { hitsQuery, hits, errorMessage } = useGenesHits(
    queryNames,
    includeTaxids,
    excludeTaxids,
  )

  const resolvedNames = useMemo(() => {
    if (!hits) return [] as string[]
    return (hits.terms ?? [])
      .filter((t) => t.n_hits > 0)
      .map((t) => t.name)
  }, [hits])

  const adapter = useMemo(() => {
    if (!hits || !taxonIndex.size) return null
    return createClientHitsAdapter(hits, taxonIndex, includeTaxids)
  }, [hits, taxonIndex, includeTaxids])

  const termCount = useMemo(
    () => adapter?.termCount(excluded) ?? 0,
    [adapter, excluded],
  )
  const active = useMemo(
    () => activeNames(resolvedNames, excluded),
    [resolvedNames, excluded],
  )

  useEffect(() => {
    const pending = pendingUrl.current
    if (!pending || !termCount) return
    pendingUrl.current = null
    const range = resolveCoverageFromUrl(pending.raw, termCount)
    const def = effectiveCoverage(null, termCount)
    if (range.min === def.min && range.max === def.max) {
      setCoverage(null, termCount)
    } else {
      setCoverage(range, termCount)
    }
  }, [termCount, hits, setCoverage])

  // Re-clamp coverage when N changes (e.g. after excluding names).
  useEffect(() => {
    if (!coverage) return
    const next = clampCoverageRange(coverage, termCount)
    if (isDefaultCoverageRange(next, termCount)) {
      setCoverage(null, termCount)
      return
    }
    if (next.min !== coverage.min || next.max !== coverage.max) {
      setCoverage(next, termCount)
    }
  }, [termCount, excluded, coverage, setCoverage])

  const rankAllowance = useMemo(
    () => allowedGenesViewRanks(includeTaxids, taxonIndex),
    [includeTaxids, taxonIndex],
  )

  useEffect(() => {
    setExpanded(new Set())
  }, [queryNames, includeTaxids, excludeTaxids, viewRank, setExpanded])

  const covMin = coverage?.min ?? (termCount > 0 ? 1 : 0)
  const covMax = coverage?.max ?? termCount
  const covSegments = coverage?.segments ?? null
  const filter = useMemo(
    () =>
      makeFilter({
        sources,
        minMatched: covMin,
        maxMatched: covMax,
        matchedSegments: covSegments,
        excludeTerms: excluded,
        includeTaxids: listFilters.includeTaxids,
        includeNames: listFilters.includeNames,
        nameMatch: listFilters.nameMatch,
        includeCells: listFilters.includeCells,
        termCount,
      }),
    [sources, covMin, covMax, covSegments, excluded, listFilters, termCount],
  )

  const effectiveRank = useMemo(
    () => effectiveViewRank(viewRank, includeTaxids.length),
    [viewRank, includeTaxids.length],
  )

  const tree = useMemo(
    () => (adapter ? adapter.tree(filter, effectiveRank) : null),
    [adapter, filter, effectiveRank],
  )

  const rankStats = useMemo(
    () => (adapter ? adapter.rankStats(excluded) : []),
    [adapter, excluded],
  )

  const rankOptions = useMemo(() => {
    const byRank = new Map(rankStats.map((s) => [s.rank, s]))
    return rankAllowance.ranks.map((rank) => {
      const stat: HitRankStat | undefined = byRank.get(rank)
      return {
        rank,
        taxonCount: stat?.taxonCount ?? 0,
      }
    })
  }, [rankAllowance.ranks, rankStats])

  useEffect(() => {
    if (!viewRank) return
    if (
      rankAllowance.mixed ||
      !(rankAllowance.ranks as readonly string[]).includes(viewRank)
    ) {
      setViewRank(null)
      return
    }
    const opt = rankOptions.find((o) => o.rank === viewRank)
    if (opt && opt.taxonCount > GENES_RANK_TAXON_CAP) {
      const fallback =
        rankOptions.find(
          (o) => o.taxonCount > 0 && o.taxonCount <= GENES_RANK_TAXON_CAP,
        )?.rank ?? null
      setViewRank(fallback)
    }
  }, [viewRank, rankAllowance, rankOptions, setViewRank])

  // The list for the current filters. Every level needs it (the Annotations step's count, the
  // Download menu), so it is computed once here, not per view.
  const annotationsPipeline = useMemo(() => {
    if (!adapter) return null
    return runAnnotationsPipeline({
      adapter,
      filter,
      taxonIndex,
      keep,
      group: "none",
      sort,
      sortDir,
      search,
      release,
    })
  }, [adapter, filter, taxonIndex, keep, sort, sortDir, search, release])

  const coverageData = useMemo(
    () =>
      adapter
        ? adapter.coverage(filter)
        : { bins: [], termCount: 0, matchedCounts: [] },
    [adapter, filter],
  )

  const sourceCounts = useMemo(
    () => (adapter ? adapter.sourceCounts(filter) : new Map<number, number>()),
    [adapter, filter],
  )

  const adapterTerms = useMemo(
    () => (adapter ? adapter.activeTerms(excluded) : []),
    [adapter, excluded],
  )

  const overviewFilter = useMemo(
    () =>
      makeFilter({
        sources: defaultSources(),
        minMatched: termCount > 0 ? 1 : 0,
        maxMatched: termCount > 0 ? termCount : Number.MAX_SAFE_INTEGER,
        excludeTerms: excluded,
        taxid: null,
        name: null,
        includeTaxids: [],
        includeNames: [],
        includeCells: [],
        termCount,
      }),
    [excluded, termCount],
  )

  const overviewAnnotationTotal = useMemo(() => {
    if (!adapter) return 0
    return adapter.annotations(overviewFilter, { limit: 1, offset: 0 }).total
  }, [adapter, overviewFilter])

  const overviewSpeciesTotal = useMemo(() => {
    if (!adapter) return 0
    return adapter.speciesCount(overviewFilter)
  }, [adapter, overviewFilter])

  const excludeList = useMemo(
    () => [...excluded].sort(),
    [excluded],
  )

  useGenesUrlSync(
    {
      names: queryNames,
      exclude: excludeList,
      listFilters,
      sources,
      coverage,
      release,
      termCount,
      includeTaxids,
      excludeTaxids,
      viewRank,
      view,
      unit,
      keep,
      search,
      sheet: sheetId,
      ready: urlReady,
    },
    onHydrate,
  )

  const hitsTerms = hits?.terms ?? EMPTY_TERMS
  const matchedNothing = useMemo(
    () => hitsTerms.filter((term) => term.n_hits === 0),
    [hitsTerms],
  )
  const matchedNothingNames = useMemo(
    () => matchedNothing.map((term) => term.name),
    [matchedNothing],
  )
  const showResults = queryNames.length > 0
  const isLoading = hitsQuery.isLoading && !hits
  const isFetching = hitsQuery.isFetching

  const { refetch: refetchHits } = hitsQuery
  const refetch = useCallback(() => void refetchHits(), [refetchHits])
  const refetchTree = useCallback(
    () => void fetchFlattenedTree(),
    [fetchFlattenedTree],
  )

  return {
    queryNames,
    excluded,
    active,
    matchedNothing,
    matchedNothingNames,
    showResults,
    hitsTerms,
    adapter,
    adapterTerms,
    filter,
    tree,
    coverageData,
    sourceCounts,
    termCount,
    overviewAnnotationTotal,
    overviewSpeciesTotal,
    taxonIndex,

    isLoading,
    isFetching,
    errorMessage,
    refetch,
    /** Taxonomy tree failed to load (the adapter cannot be built without it). */
    treeError: flatNodes.length ? null : treeError,
    refetchTree,

    listFilters,
    annotationsPipeline,
    sources,
    coverage,
    release,
    keep,
    sort,
    sortDir,
    search,
    expanded,
    includeTaxa,
    excludeTaxa,
    includeTaxids,
    excludeTaxids,
    viewRank,
    effectiveViewRank: effectiveRank,
    view,
    unit,
    rankOptions,
    hideAutoRank: includeTaxids.length === 0,
    rankSelectDisabled: rankAllowance.mixed,
    rankSelectDisabledReason: rankAllowance.mixed
      ? "Include taxa at different ranks"
      : null,

    setTaxa,
    setCoverage,
    toggleSource,
    patchListFilters,
    setRelease,
    setKeep,
    setSort,
    setSearch,
    setViewRank,
    setView,
    setUnit,
    toggleExpanded,
    setExpanded,
    resetViewFilters,
  }
}
