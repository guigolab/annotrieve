"use client"

import { useQuery } from "@tanstack/react-query"

import { getDistributionPoints } from "@/lib/api/xrefs"
import { parsePoints, type RawPoint } from "@/lib/genes/points"

/** Eukaryota: the scope when the query has no include taxa. */
const EUKARYOTA = 2759

/** One annotation's value for the one-gene list: from `/distributions/{taxid}/points`. */
export type OneGenePoint = RawPoint

/**
 * Length, copies and via for every annotation that has the one gene shown: one points call per
 * scope taxid (about 50 bytes a row), so the whole list can be sorted and filtered by length.
 */
export function useOneGenePoints(opts: {
  enabled: boolean
  gene: string | null
  includeTaxids: number[]
}) {
  const { enabled, gene, includeTaxids } = opts
  const taxids = includeTaxids.length ? includeTaxids : [EUKARYOTA]
  const query = useQuery({
    queryKey: ["genes-one-gene-points", gene?.toLowerCase() ?? "", taxids.join(",")],
    enabled: enabled && Boolean(gene),
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const responses = await Promise.all(
        taxids.map((taxid) => getDistributionPoints(taxid, { name: gene!, alias: "suggest" }, { signal })),
      )
      return parsePoints(responses)
    },
  })
  return { points: query.data ?? null, loading: query.isLoading, error: query.error, refetch: query.refetch }
}
