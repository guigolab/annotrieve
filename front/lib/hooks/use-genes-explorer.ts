"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import type { HitTerm } from "@/lib/api/xrefs-types"
import { useGenesNotice } from "@/lib/genes/notice"
import { createClientHitsAdapter } from "@/lib/genes/adapter"
import { defaultSources, makeFilter } from "@/lib/genes/filters"
import { describeIgnored } from "@/lib/genes/url"
import { useDataset } from "@/lib/genes/dataset-store"
import { EMPTY_SET } from "@/lib/genes/compare-set"
import { resolveSelection, settleSelection } from "@/lib/genes/selection-link"
import type { PackableSelection } from "@/lib/genes/url-pack"
import {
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
import {
  useGenesUrlSync,
  type GenesHydratePayload,
} from "@/lib/hooks/use-genes-url-sync"
import { describeNestedExclusion, describeScopeWhere, splitZeroHits } from "@/lib/genes/gene-set"
import { useGenesHits } from "@/lib/hooks/use-genes-hits"
import { useFlattenedTreeStore } from "@/lib/stores/flattened-tree"

/** Stable empty list so memo deps keyed on the hit terms do not churn before data arrives. */
const EMPTY_TERMS: HitTerm[] = []

const NO_NAMES: string[] = []
const NO_TAXIDS: number[] = []
const NO_IDS: string[] = []

export function useGenesExplorer() {
  // What the link just opened asked for and the page does not do (names over the limit, prefixes, unknown sources).
  const [linkNote, setLinkNote] = useState<string | null>(null)
  const [pendingSelection, setPendingSelection] = useState<PackableSelection | null>(null)
  const ticked = useDataset((s) => s.selected)
  const pickedGenes = useDataset((s) => s.genes)
  const ticks = useMemo(() => ({ ticked, genes: pickedGenes }), [ticked, pickedGenes])
  const queryNames = useGenesStore((s) => s.queryNames)
  const excluded = useGenesStore((s) => s.excluded)
  const listFilters = useGenesStore((s) => s.listFilters)
  const sources = useGenesStore((s) => s.sources)
  const expanded = useGenesStore((s) => s.expanded)
  const includeTaxa = useGenesStore((s) => s.includeTaxa)
  const excludeTaxa = useGenesStore((s) => s.excludeTaxa)
  const viewRank = useGenesStore((s) => s.viewRank)
  const view = useGenesStore((s) => s.view)
  const unit = useGenesStore((s) => s.unit)
  const keep = useGenesStore((s) => s.keep)
  const sort = useGenesStore((s) => s.sort)
  const sortDir = useGenesStore((s) => s.sortDir)
  const search = useGenesStore((s) => s.search)
  const urlReady = useGenesStore((s) => s.urlReady)

  const toggleSource = useGenesStore((s) => s.toggleSource)
  const patchListFilters = useGenesStore((s) => s.patchListFilters)
  const setKeep = useGenesStore((s) => s.setKeep)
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

  const taxonIndex = buildTaxonIndex(flatNodes)

  useEffect(() => {
    if (!taxonIndex.size) return
    if (!includeTaxa.length && !excludeTaxa.length) return
    relabelTaxa((taxid) => taxonIndex.get(String(taxid))?.scientific_name)
    // On the taxa themselves, not their count: Back can swap one taxon for another, unlabelled.
  }, [taxonIndex, includeTaxa, excludeTaxa, relabelTaxa])

  // The store outlives the page. Until the URL is re-read on the next mount, do not let
  // stale store state be written back to the URL (this ping-pongs with Back/Forward).
  useEffect(() => () => setUrlReady(false), [setUrlReady])

  const onHydrate = useCallback(
    (parsed: GenesHydratePayload) => {
      setLinkNote(describeIgnored(parsed.raw.ignored))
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
        keep: parsed.keep,
        search: parsed.search,
        sort: parsed.sort,
        sortDir: parsed.sortDir,
      })
      // The ticks follow the link. "Every listed row" waits for the list (see pendingSelection).
      const sel = parsed.selection
      useDataset.getState().setSet(sel && !sel.all ? resolveSelection(sel, []) : EMPTY_SET)
      setPendingSelection(sel?.all ? sel : null)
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
        useGenesNotice.getState().dismiss()
        void getAnnotation(wanted)
          .then((record) => {
            const annotation = toPortalAnnotation(record)
            if (!annotation) throw new Error("annotation not readable")
            useUIStore.getState().openRightSidebar("file-overview", { annotation })
          })
          .catch(() => useGenesNotice.getState().notify("Could not open the annotation this link points to."))
          .finally(() => setPendingSheet((cur) => (cur === wanted ? null : cur)))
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


  const adapter = useMemo(() => {
    if (!hits || !taxonIndex.size) return null
    return createClientHitsAdapter(hits, taxonIndex, includeTaxids)
  }, [hits, taxonIndex, includeTaxids])


  const rankAllowance = useMemo(
    () => allowedGenesViewRanks(includeTaxids, taxonIndex),
    [includeTaxids, taxonIndex],
  )

  useEffect(() => {
    setExpanded(new Set())
  }, [queryNames, includeTaxids, excludeTaxids, viewRank, setExpanded])

  const filter = useMemo(
    () =>
      makeFilter({
        sources,
        excludeTerms: excluded,
        includeTaxids: listFilters.includeTaxids,
        includeNames: listFilters.includeNames,
        nameMatch: listFilters.nameMatch,
        includeCells: listFilters.includeCells,
      }),
    [sources, excluded, listFilters],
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
    })
  }, [adapter, filter, taxonIndex, keep, sort, sortDir, search])

  const aliasOnlyCount = useMemo(() => (adapter ? adapter.aliasOnlyCount(filter) : 0), [adapter, filter])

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
        excludeTerms: excluded,
        taxid: null,
        name: null,
        includeTaxids: [],
        includeNames: [],
        includeCells: [],
      }),
    [excluded],
  )

  const overviewAnnotationTotal = useMemo(() => {
    if (!adapter) return 0
    return adapter.annotations(overviewFilter, { limit: 1, offset: 0 }).total
  }, [adapter, overviewFilter])

  const excludeList = useMemo(
    () => [...excluded].sort(),
    [excluded],
  )

  const listedIds = useMemo(() => annotationsPipeline?.annotations.map((i) => i.row.annotationId) ?? NO_IDS, [annotationsPipeline])
  // A link that ticked "every listed row" is resolved once the list it was made for is on screen.
  const listReady = annotationsPipeline != null && !hitsQuery.isPlaceholderData && !hitsQuery.isFetching
  useEffect(() => {
    if (!pendingSelection) return
    const settled = settleSelection(pendingSelection, queryNames.length > 0, listReady, listedIds)
    if (settled === "wait") return
    if (settled !== "drop") useDataset.getState().setSet(settled)
    setPendingSelection(null)
  }, [pendingSelection, queryNames, listReady, listedIds])

  const { selectionOmitted } = useGenesUrlSync(
    {
      names: queryNames,
      exclude: excludeList,
      listFilters,
      sources,
      includeTaxids,
      excludeTaxids,
      viewRank,
      view,
      unit,
      keep,
      search,
      sort,
      sortDir,
      ticks,
      listed: listedIds,
      pendingSelection,
      sheet: sheetId,
      ready: urlReady,
    },
    onHydrate,
  )

  const hitsTerms = hits?.terms ?? EMPTY_TERMS
  // No hits inside a taxon scope does not make a gene unknown: ask for those names without it.
  // While the hits on hand are the previous search's, there is nothing to say about them yet.
  const stale = hitsQuery.isPlaceholderData
  // In the order the user searched them (the server lists terms by name).
  const matchedNothingNames = useMemo(() => {
    if (stale) return []
    const rank = (name: string) => {
      const i = queryNames.findIndex((q) => q.toLowerCase() === name.toLowerCase())
      return i < 0 ? queryNames.length : i
    }
    return hitsTerms
      .filter((term) => term.n_hits === 0)
      .map((term) => term.name)
      .sort((a, b) => rank(a) - rank(b))
  }, [hitsTerms, stale, queryNames])
  const scoped = includeTaxids.length > 0 || excludeTaxids.length > 0
  const { hitsQuery: anywhereQuery, hits: anywhere } = useGenesHits(
    scoped ? matchedNothingNames : NO_NAMES,
    NO_TAXIDS,
    NO_TAXIDS,
  )
  const anywhereFailed = anywhereQuery.isError
  const { notFound: notFoundNames, outOfScope: outOfScopeNames } = useMemo(
    () => splitZeroHits(matchedNothingNames, scoped, anywhere?.terms ?? null, anywhereFailed),
    [matchedNothingNames, scoped, anywhere, anywhereFailed],
  )
  const scopeWhere = useMemo(() => describeScopeWhere(includeTaxa, excludeTaxa), [includeTaxa, excludeTaxa])
  const scopeHint = useMemo(
    () => describeNestedExclusion(includeTaxa, excludeTaxa, (id) => taxonIndex.get(id)?.parentId),
    [includeTaxa, excludeTaxa, taxonIndex],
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
    notFoundNames,
    outOfScopeNames,
    scopeWhere,
    scopeHint,
    showResults,
    hitsTerms,
    adapter,
    adapterTerms,
    filter,
    tree,
    aliasOnlyCount,
    linkNote,
    dismissLinkNote: () => setLinkNote(null),
    sourceCounts,
    overviewAnnotationTotal,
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
    keep,
    sort,
    sortDir,
    search,
    expanded,
    includeTaxa,
    excludeTaxa,
    includeTaxids,
    excludeTaxids,
    effectiveViewRank: effectiveRank,
    view,
    unit,
    selectionOmitted,
    rankOptions,
    hideAutoRank: includeTaxids.length === 0,
    rankSelectDisabled: rankAllowance.mixed,
    rankSelectDisabledReason: rankAllowance.mixed
      ? "Include taxa at different ranks"
      : null,

    setTaxa,
    toggleSource,
    patchListFilters,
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
