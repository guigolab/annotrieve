"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { applyLength } from "@/lib/genes/length-filter"
import type { GenesListFilters } from "@/lib/genes/list-filters"
import { useListIntent, type IntentRange } from "@/lib/genes/list-intent"
import { orderTermsAsTyped } from "@/lib/genes/typed-order"
import { useOneGenePoints } from "@/lib/hooks/use-one-gene-columns"

/** A length range and sort, and the gene they were picked for: TP53's range means nothing for BRCA1. */
interface Picked {
  gene: string
  range: IntentRange | null
  sort: "asc" | "desc" | null
  /** The list has shown this gene: from then on, showing another one drops the pick. */
  seen: boolean
}

/**
 * The list's one-gene length filter. It lives with the page, not with the list, so it survives
 * opening Compare and so Get sequences sees the same rows as the list.
 */
export function useLengthFilter(opts: {
  /** The list is on screen: fetch lengths for its column even with no filter set. */
  listVisible: boolean
  pipeline: AnnotationsPipelineResult | null
  adapter: GenesHitsAdapter | null
  activeTerms: ResolvedTerm[]
  queryNames: string[]
  listFilters: GenesListFilters
  includeTaxids: number[]
}) {
  const { pipeline, listFilters, adapter, queryNames } = opts
  const activeTerms = useMemo(
    () => orderTermsAsTyped(opts.activeTerms, queryNames, adapter?.terms),
    [opts.activeTerms, queryNames, adapter],
  )
  // A one-gene chip (Metazoa × EGFR) shows that gene's length and copies.
  const geneColumns = useMemo(() => {
    const scoped = new Set([...listFilters.includeCells.map((c) => c.gene), ...listFilters.includeNames].map((n) => n.toLowerCase()))
    if (!scoped.size) return activeTerms
    const terms = activeTerms.filter((t) => scoped.has(t.id) || scoped.has(t.name.toLowerCase()))
    return terms.length === 1 ? terms : activeTerms
  }, [activeTerms, listFilters])
  const oneGene = geneColumns.length === 1 ? geneColumns[0]! : null
  const gene = oneGene?.name.toLowerCase() ?? null

  const [picked, setPicked] = useState<Picked | null>(null)
  // A click in the heatmap asks for the list on one gene, sorted and maybe cut to a length range.
  const intent = useListIntent((s) => s.intent)
  useEffect(() => {
    if (!intent) return
    setPicked({ ...intent, gene: intent.gene.toLowerCase(), seen: false })
    useListIntent.getState().clear()
  }, [intent])
  const loaded = pipeline != null
  useEffect(() => {
    if (!loaded) return
    setPicked((cur) => {
      if (!cur) return cur
      if (cur.gene === gene) return cur.seen ? cur : { ...cur, seen: true }
      return cur.seen ? null : cur
    })
  }, [loaded, gene, picked])

  const mine = picked && picked.gene === gene ? picked : null
  const range = mine?.range ?? null
  const sort = mine?.sort ?? null
  const setRange = useCallback(
    (next: IntentRange | null) => {
      if (gene) setPicked((cur) => ({ gene, sort: cur?.gene === gene ? cur.sort : null, range: next, seen: true }))
    },
    [gene],
  )
  const setSort = useCallback(
    (next: "asc" | "desc" | null) => {
      if (gene) setPicked((cur) => ({ gene, range: cur?.gene === gene ? cur.range : null, sort: next, seen: true }))
    },
    [gene],
  )
  const clear = useCallback(() => setPicked(null), [])

  const { points, error, refetch } = useOneGenePoints({
    enabled: Boolean(oneGene) && (opts.listVisible || range != null),
    gene: oneGene?.name ?? null,
    includeTaxids: opts.includeTaxids,
  })
  const filtered = useMemo(
    () => (pipeline && points ? applyLength(pipeline, points, range, sort) : pipeline),
    [pipeline, points, range, sort],
  )

  /** A range is set and cannot be applied: nothing may be downloaded as if it were. */
  const blocked = range && !points ? (error ? ("failed" as const) : ("loading" as const)) : null

  return {
    activeTerms, geneColumns, oneGene, points, range, sort, setRange, setSort, clear, blocked, retry: refetch,
    pipeline: filtered,
    downloadPipeline: blocked ? null : filtered,
    blockedReason:
      blocked === "failed"
        ? "Gene lengths could not be loaded, so your length filter cannot be applied. Retry or remove the filter in the list."
        : blocked === "loading"
          ? "Loading gene lengths for your length filter…"
          : null,
  }
}

export type LengthFilter = ReturnType<typeof useLengthFilter>
