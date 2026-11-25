"use client"

import { useQuery } from "@tanstack/react-query"

import { getDistributionPoints, xrefsErrorMessage } from "@/lib/api/xrefs"
import { summarisePoints } from "@/lib/genes/lengths"

/** One dot per annotation for a gene in a clade (`GET /distributions/{taxid}/points`). */
export function useGenePoints(taxid: number | null, name: string | null) {
  const query = useQuery({
    queryKey: ["gene-points", taxid, name?.toLowerCase() ?? ""],
    enabled: taxid !== null && Number.isInteger(taxid) && !!name,
    staleTime: 10 * 60 * 1000,
    retry: 1,
    queryFn: ({ signal }) => getDistributionPoints(taxid!, { name: name!, alias: "off" }, { signal }),
  })
  const rows = query.data?.rows ?? []
  return {
    rows,
    summary: summarisePoints(rows),
    nAnnotations: query.data?.n_annotations ?? null,
    loading: query.isLoading,
    errorMessage: xrefsErrorMessage(query.error),
    refetch: query.refetch,
  }
}
