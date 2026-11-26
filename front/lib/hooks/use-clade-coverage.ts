"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { getCoverage, type CladeCoverage } from "@/lib/api/xrefs"
import type { CountUnit } from "@/lib/genes/view"

/** The server answers at most this many taxids per call. */
const CHUNK = 500

/**
 * How much of each clade on screen a name search can reach (`/coverage`). Null until the index
 * records which annotations carry names (older builds), so callers keep their fallback.
 */
export function useCladeCoverage(nodeIds: string[], enabled = true) {
  const taxids = [...new Set(nodeIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b)
  const query = useQuery({
    queryKey: ["genes-clade-coverage", taxids.join(",")],
    enabled: enabled && taxids.length > 0,
    staleTime: 30 * 60 * 1000,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const out = new Map<string, CladeCoverage>()
      for (let i = 0; i < taxids.length; i += CHUNK) {
        const res = await getCoverage(taxids.slice(i, i + CHUNK), { signal })
        if (!res.available) return null
        for (const r of res.results) out.set(String(r.taxid), r)
      }
      return out
    },
  })
  return query.data ?? null
}

/** Searchable count of a clade in the chosen unit (organisms stand in for species). */
export function searchableIn(c: CladeCoverage | undefined, unit: CountUnit): number | null {
  if (!c) return null
  return unit === "species" ? c.n_organisms_with_names : c.n_annotations_with_names
}

/** Whether the published index records which annotations carry names (one cheap call). */
export function useCoverageAvailable(): boolean {
  const query = useQuery({
    queryKey: ["genes-coverage-available"],
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => getCoverage([2759], { signal }),
  })
  return query.data?.available === true
}
