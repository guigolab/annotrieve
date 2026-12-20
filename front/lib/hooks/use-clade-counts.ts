"use client"

import { useMemo } from "react"

import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import { cladeCountsOf, scopeCounts, scopeParts, type CladeCounts } from "@/lib/genes/clade-counts"
import type { CountUnit } from "@/lib/genes/view"
import { useCladeCoverage } from "@/lib/hooks/use-clade-coverage"

/** Eukaryota: the scope when the query names no include taxa. */
const EUKARYOTA = "2759"

type TaxonIndex = ReadonlyMap<string, { parentId: string | null }>

/** The size of each `scopeParts` result, in the count unit. Null without an adapter. */
function usePartCounts(
  adapter: GenesHitsAdapter | null,
  parts: { plus: string[]; minus: string[] }[],
  unit: CountUnit,
): CladeCounts[] | null {
  const ids = useMemo(() => [...new Set(parts.flatMap((p) => [...p.plus, ...p.minus]))], [parts])
  const coverage = useCladeCoverage(ids, Boolean(adapter))
  return useMemo(() => {
    if (!adapter) return null
    const catalogue = adapter.cladeTotals(ids, unit)
    const of = new Map(ids.map((id, i) => [id, cladeCountsOf(catalogue[i] ?? 0, coverage?.get(id), unit)]))
    const pick = (list: string[]) => list.map((id) => of.get(id)!)
    return parts.map((p) => scopeCounts(pick(p.plus), pick(p.minus)))
  }, [adapter, parts, ids, unit, coverage])
}

/**
 * Per clade, aligned with `nodeIds`: its size in the Annotrieve catalogue and in the gene index
 * (with gene names), in the count unit, without the excluded taxa inside it.
 */
export function useCladeCounts(
  adapter: GenesHitsAdapter | null,
  nodeIds: string[],
  excludeTaxids: number[],
  taxonIndex: TaxonIndex,
  unit: CountUnit,
): CladeCounts[] | null {
  const parts = useMemo(() => {
    const exclude = excludeTaxids.map(String)
    return nodeIds.map((id) => scopeParts([id], exclude, taxonIndex))
  }, [nodeIds, excludeTaxids, taxonIndex])
  return usePartCounts(adapter, parts, unit)
}

/** The same for the whole scope ("All clades"): the include taxa minus the exclude taxa. */
export function useScopeCounts(
  adapter: GenesHitsAdapter | null,
  includeTaxids: number[],
  excludeTaxids: number[],
  taxonIndex: TaxonIndex,
  unit: CountUnit,
): CladeCounts | null {
  const parts = useMemo(
    () => [scopeParts(includeTaxids.length ? includeTaxids.map(String) : [EUKARYOTA], excludeTaxids.map(String), taxonIndex)],
    [includeTaxids, excludeTaxids, taxonIndex],
  )
  return usePartCounts(adapter, parts, unit)?.[0] ?? null
}
