"use client"

import { useMemo } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { getDistributionPoints, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import type { DecodedHitRow } from "@/lib/genes/hits"
import { namePoints, parsePoints, type CardPoint } from "@/lib/genes/points"

/**
 * The dots of one tile: every annotation of the clades (`taxids`) that has `gene` as a gene
 * symbol, one `/distributions/{taxid}/points` call per taxid, named from the loaded results.
 */
export function useCellPoints(opts: { adapter: GenesHitsAdapter | null; gene: string | null; taxids: number[] }) {
  const { adapter, gene, taxids } = opts
  const key = [...taxids].sort((a, b) => a - b).join(",")
  const query = useQuery({
    queryKey: ["genes-cell-points", gene?.toLowerCase() ?? "", key],
    enabled: Boolean(gene) && taxids.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      parsePoints(
        await Promise.all(taxids.map((taxid) => getDistributionPoints(taxid, { name: gene!, alias: "off" }, { signal }))),
      ),
  })

  const rowsById = useMemo(() => {
    const m = new Map<string, DecodedHitRow>()
    for (const r of adapter?.rows ?? []) m.set(r.annotationId, r)
    return m
  }, [adapter])

  const points = useMemo((): CardPoint[] | null => (query.data ? namePoints(query.data, rowsById) : null), [query.data, rowsById])

  return {
    points,
    loading: query.isLoading,
    fetching: query.isFetching,
    errorMessage: xrefsErrorMessage(query.error),
    refetch: query.refetch,
  }
}
