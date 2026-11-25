"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import type { TranscriptPreset } from "@/lib/api/xrefs-types"
import {
  bandScheme,
  computeCladeStats,
  excludeAnnotations,
  meanShare,
  selectAnnotations,
  sequenceCost,
  type CladeStat,
  type Selection,
} from "@/lib/genes/flow/clades"
import {
  flowParamEntries,
  parseFlowParams,
  withFlowState,
  type FlowLens,
  type FlowUrlState,
} from "@/lib/genes/flow/url"
import { ancestorAtRank } from "@/lib/genes/keep"
import { speciesForTaxid } from "@/lib/genes/species"
import type { HitTreeNode } from "@/lib/genes/tree"
import type { GenesExplorer } from "@/lib/hooks/use-flow-explorer"

export type CladeSort = "complete" | "size" | "name"
export type ThinRank = "genus" | "family" | "order" | null
export type FlowStep = "ask" | "explore" | "download"

export interface CladeRow {
  node: HitTreeNode
  depth: number
  stat: CladeStat
  share: number
}

const EMPTY_STAT: CladeStat = { species: 0, annotations: 0, bands: [], sumK: 0 }

/** Which clades are selected, how they are narrowed, and what that adds up to. */
export function useGenesFlow(explorer: GenesExplorer) {
  const {
    adapter,
    tree,
    taxonIndex,
    termCount,
    adapterTerms,
    sources,
    expanded,
    queryNames,
  } = explorer

  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const urlFlow = useMemo(() => parseFlowParams(searchParams), [searchParams])

  // Everything but the step starts from the URL, so a shared link reopens the same selection.
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(urlFlow.selected),
  )
  const [minBand, setMinBand] = useState(urlFlow.minBand)
  const [oneBest, setOneBest] = useState(urlFlow.oneBest)
  const [thinRank, setThinRank] = useState<ThinRank>(urlFlow.thinRank)
  const [sort, setSort] = useState<CladeSort>("complete")
  const [rule, setRule] = useState<TranscriptPreset>(urlFlow.rule)
  const [lens, setLens] = useState<FlowLens>(urlFlow.lens)

  const flowState = useMemo(
    (): FlowUrlState => ({
      step: urlFlow.step,
      selected: [...selected],
      minBand,
      oneBest,
      thinRank,
      rule,
      lens,
    }),
    [urlFlow.step, selected, minBand, oneBest, thinRank, rule, lens],
  )

  const writeUrl = useCallback(
    (state: FlowUrlState, mode: "push" | "replace") => {
      const qs = withFlowState(searchParams, state)
      const href = qs ? `${pathname}?${qs}` : pathname
      if (mode === "push") router.push(href, { scroll: false })
      else router.replace(href, { scroll: false })
    },
    [router, pathname, searchParams],
  )

  // Keep the URL in step with the selection and narrowing choices (the step has its own push).
  useEffect(() => {
    const now = JSON.stringify(flowParamEntries(parseFlowParams(searchParams)))
    if (now === JSON.stringify(flowParamEntries(flowState))) return
    writeUrl(flowState, "replace")
  }, [flowState, searchParams, writeUrl])

  // A new gene set starts a new selection. The first one (page load, hydration) keeps the URL's.
  const queryKey = queryNames.join("|")
  const prevQueryKey = useRef<string | null>(null)
  useEffect(() => {
    const prev = prevQueryKey.current
    prevQueryKey.current = queryKey
    if (prev === null || prev === "" || prev === queryKey) return
    setSelected(new Set())
    setMinBand(0)
    writeUrl(
      { ...flowState, step: null, selected: [], minBand: 0 },
      "replace",
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey])

  const setStep = useCallback(
    (next: FlowStep) => {
      writeUrl({ ...flowState, step: next === "explore" ? null : next }, "push")
    },
    [flowState, writeUrl],
  )

  const scheme = useMemo(() => bandScheme(termCount), [termCount])
  const activeTermIdx = useMemo(
    () => new Set(adapterTerms.map((t) => t.termIndex)),
    [adapterTerms],
  )
  const rows = adapter?.rows ?? []
  const lineage = tree?.lineageByTaxid ?? null

  const speciesOf = useCallback(
    (taxid: number) => speciesForTaxid(taxid, taxonIndex).id,
    [taxonIndex],
  )
  const speciesLabel = useCallback(
    (taxid: number) => speciesForTaxid(taxid, taxonIndex).label,
    [taxonIndex],
  )

  const allNodeIds = useMemo(() => {
    const ids: string[] = []
    const walk = (n: HitTreeNode) => {
      ids.push(n.id)
      n.children.forEach(walk)
    }
    tree?.roots.forEach(walk)
    return ids
  }, [tree])

  const stats = useMemo(() => {
    if (!lineage || !rows.length) return new Map<string, CladeStat>()
    return computeCladeStats({
      rows,
      activeTermIdx,
      sources,
      nodeIds: allNodeIds,
      lineageByTaxid: lineage,
      speciesOf,
      scheme,
    })
  }, [rows, lineage, activeTermIdx, sources, allNodeIds, speciesOf, scheme])

  /** The tree as visible bar rows: expanded nodes show their children, sorted. */
  const cladeRows = useMemo((): CladeRow[] => {
    const out: CladeRow[] = []
    const statOf = (n: HitTreeNode) => stats.get(n.id) ?? EMPTY_STAT
    const cmp = (a: HitTreeNode, b: HitTreeNode) => {
      const sa = statOf(a)
      const sb = statOf(b)
      if (sort === "name") return a.label.localeCompare(b.label)
      if (sort === "size") return sb.species - sa.species
      return meanShare(sb, termCount) - meanShare(sa, termCount)
    }
    const walk = (node: HitTreeNode, depth: number) => {
      const stat = statOf(node)
      if (stat.species === 0) return
      out.push({ node, depth, stat, share: meanShare(stat, termCount) })
      if (expanded.has(node.id)) {
        ;[...node.children].sort(cmp).forEach((c) => walk(c, depth + 1))
      }
    }
    ;[...(tree?.roots ?? [])].sort(cmp).forEach((r) => walk(r, 0))
    return out
  }, [tree, stats, expanded, sort, termCount])

  const select = useCallback(
    (opts: { selectedNodeIds: Set<string>; minBand: number }) => {
      if (!lineage || !opts.selectedNodeIds.size) return null
      return selectAnnotations({
        rows,
        activeTermIdx,
        sources,
        selectedNodeIds: opts.selectedNodeIds,
        lineageByTaxid: lineage,
        speciesOf,
        speciesLabel,
        scheme,
        minBand: opts.minBand,
        oneBest,
        groupOf: thinRank
          ? (taxid) => ancestorAtRank(taxid, thinRank, taxonIndex)?.id ?? null
          : null,
      })
    },
    [
      rows,
      activeTermIdx,
      sources,
      lineage,
      speciesOf,
      speciesLabel,
      scheme,
      oneBest,
      thinRank,
      taxonIndex,
    ],
  )

  /** Everything the clades and Refine choices let through, before any unticking. */
  const baseSelection: Selection | null = useMemo(
    () => select({ selectedNodeIds: selected, minBand }),
    [select, selected, minBand],
  )

  // Annotations the user unticked in the Download list. Cleared when the selection changes.
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    setExcluded((prev) => (prev.size ? new Set() : prev))
  }, [baseSelection])

  const selection: Selection | null = useMemo(
    () =>
      baseSelection
        ? excludeAnnotations(baseSelection, excluded, speciesOf)
        : null,
    [baseSelection, excluded, speciesOf],
  )

  const toggleExcluded = useCallback((id: string) => {
    setExcluded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  const restoreExcluded = useCallback(() => setExcluded(new Set()), [])

  /** Species per coverage band for the selected clades (all roots when none selected). */
  const histogram = useMemo(() => {
    const base = selected.size
      ? selected
      : new Set((tree?.roots ?? []).map((r) => r.id))
    const sel = select({ selectedNodeIds: base, minBand: 0 })
    const bands = scheme.labels.map(() => 0)
    for (const item of sel?.items ?? []) bands[scheme.bandOf(item.k)] += 1
    return bands
  }, [select, selected, tree, scheme])

  const sequences = selection
    ? Math.round(selection.genes * (rule === "all" ? 1.23 : 1))
    : 0
  const cost = sequenceCost(sequences)

  // Without genes there is only the first step; steps 3 and 4 need a selection to show.
  const rawStep: FlowStep = !queryNames.length ? "ask" : (urlFlow.step ?? "explore")
  const step: FlowStep =
    rawStep === "download" && !(baseSelection && baseSelection.species > 0)
      ? "explore"
      : rawStep

  const toggleSelected = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const selectAllRoots = useCallback(() => {
    setSelected(new Set((tree?.roots ?? []).map((r) => r.id)))
  }, [tree])

  const clearSelection = useCallback(() => setSelected(new Set()), [])

  return {
    step,
    setStep,
    selected,
    toggleSelected,
    selectAllRoots,
    clearSelection,
    minBand,
    setMinBand,
    oneBest,
    setOneBest,
    thinRank,
    setThinRank,
    sort,
    setSort,
    rule,
    setRule,
    lens,
    setLens,
    scheme,
    cladeRows,
    histogram,
    selection,
    baseSelection,
    excluded,
    toggleExcluded,
    restoreExcluded,
    sequences,
    cost,
    speciesLabel,
  }
}

export type GenesFlow = ReturnType<typeof useGenesFlow>
