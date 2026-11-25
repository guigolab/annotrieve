"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"

import {
  canonicalNameCsv,
  canonicalTaxidCsv,
  searchDistributions,
  XrefsApiError,
  xrefsErrorMessage,
} from "@/lib/api/xrefs"
import {
  buildLengthsMatrix,
  chunkColumns,
  columnsForNodes,
} from "@/lib/genes/lengths"

function lengthsRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false
  if (error instanceof XrefsApiError) return error.status === 503
  return true
}

/**
 * Gene length per clade for the rows on screen: one `/distributions` call per 50 clades.
 * Disabled until the view is open, so the heatmap never pays for it.
 */
export function useGeneLengths(opts: {
  enabled: boolean
  geneNames: string[]
  nodeIds: string[]
  includeTaxids: number[]
  excludeTaxids: number[]
}) {
  const { enabled, geneNames, nodeIds, includeTaxids, excludeTaxids } = opts
  const columns = columnsForNodes(nodeIds)
  const query = useQuery({
    queryKey: [
      "gene-lengths",
      canonicalNameCsv(geneNames),
      columns.map((c) => c.id).join(","),
      canonicalTaxidCsv(includeTaxids) ?? "",
      canonicalTaxidCsv(excludeTaxids) ?? "",
    ],
    enabled: enabled && geneNames.length > 0 && columns.length > 0,
    placeholderData: keepPreviousData,
    structuralSharing: false,
    staleTime: 10 * 60 * 1000,
    retry: lengthsRetry,
    queryFn: async ({ signal }) => {
      const responses = await Promise.all(
        chunkColumns(columns).map((chunk) =>
          searchDistributions(
            {
              names: geneNames,
              columns: chunk,
              include_taxids: includeTaxids,
              exclude_taxids: excludeTaxids,
              alias: "off",
            },
            { signal },
          ),
        ),
      )
      return buildLengthsMatrix(responses)
    },
  })
  return {
    matrix: query.data ?? null,
    loading: query.isLoading,
    fetching: query.isFetching,
    errorMessage: xrefsErrorMessage(query.error),
    refetch: query.refetch,
  }
}
