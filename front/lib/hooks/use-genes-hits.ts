"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"

import {
  canonicalNameCsv,
  canonicalTaxidCsv,
  searchHits,
  XrefsApiError,
  xrefsErrorMessage,
} from "@/lib/api/xrefs"

function hitsRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false
  if (error instanceof XrefsApiError) {
    return error.status === 503
  }
  // Network / abort-style failures (no HTTP status).
  return true
}

/**
 * The one server query behind the page: which annotations contain the gene set, within the
 * taxon scope. Everything else (tree, table, coverage) is derived from it on the client.
 */
export function useGenesHits(
  queryNames: string[],
  includeTaxids: number[],
  excludeTaxids: number[],
) {
  const hitsQuery = useQuery({
    queryKey: [
      "genes-hits",
      canonicalNameCsv(queryNames),
      canonicalTaxidCsv(includeTaxids) ?? "",
      canonicalTaxidCsv(excludeTaxids) ?? "",
    ],
    enabled: queryNames.length > 0,
    placeholderData: keepPreviousData,
    structuralSharing: false,
    staleTime: 10 * 60 * 1000,
    retry: hitsRetry,
    queryFn: ({ signal }) =>
      searchHits(
        {
          names: queryNames,
          include_taxids: includeTaxids.length ? includeTaxids : null,
          exclude_taxids: excludeTaxids.length ? excludeTaxids : null,
        },
        { signal },
      ),
  })

  const hits = hitsQuery.data ?? null

  const errorMessage = xrefsErrorMessage(hitsQuery.error)

  return { hitsQuery, hits, errorMessage }
}
