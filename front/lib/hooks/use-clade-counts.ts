"use client"

import { useMemo } from "react"

import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import { cladeCountsOf, scopeCounts, type CladeCounts } from "@/lib/genes/clade-counts"
import type { CountUnit } from "@/lib/genes/view"
import { useCladeCoverage } from "@/lib/hooks/use-clade-coverage"

/** Eukaryota: the scope when the query names no include taxa. */
const EUKARYOTA = "2759"

/**
 * Per clade, aligned with `nodeIds`: its size in the Annotrieve catalogue and in the gene index
 * (with gene names), in the count unit. Null without an adapter.
 */
export function useCladeCounts(
  adapter: GenesHitsAdapter | null,
  nodeIds: string[],
  unit: CountUnit,
): CladeCounts[] | null {
  const coverage = useCladeCoverage(nodeIds, Boolean(adapter))
  return useMemo(() => {
    if (!adapter) return null
    const catalogue = adapter.cladeTotals(nodeIds, unit)
    return nodeIds.map((id, i) => cladeCountsOf(catalogue[i] ?? 0, coverage?.get(id), unit))
  }, [adapter, nodeIds, unit, coverage])
}

/** The same for the whole scope ("All clades"): the include taxa minus the exclude taxa. */
export function useScopeCounts(
  adapter: GenesHitsAdapter | null,
  includeTaxids: number[],
  excludeTaxids: number[],
  unit: CountUnit,
): CladeCounts | null {
  const include = useMemo(
    () => (includeTaxids.length ? includeTaxids.map(String) : [EUKARYOTA]),
    [includeTaxids],
  )
  const exclude = useMemo(() => excludeTaxids.map(String), [excludeTaxids])
  const ids = useMemo(() => [...include, ...exclude], [include, exclude])
  const all = useCladeCounts(adapter, ids, unit)
  return useMemo(
    () => (all ? scopeCounts(all.slice(0, include.length), all.slice(include.length)) : null),
    [all, include.length],
  )
}
