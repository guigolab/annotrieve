"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"

import {
  canonicalNameCsv,
  canonicalTaxidCsv,
  searchHits,
  XrefsApiError,
} from "@/lib/api/xrefs"
import { retryDelay, shouldRetry } from "@/lib/genes/flow/requests"

/**
 * The one server query behind the flow: which annotations contain the gene set, within the
 * taxon scope. Everything else is derived from it in the browser. Busy answers (429, 503)
 * are retried after the wait the server asks for; other errors are shown, not retried.
 */
export function useFlowHits(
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
    refetchOnWindowFocus: false,
    retry: shouldRetry,
    retryDelay,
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

  const errorMessage =
    hitsQuery.error instanceof XrefsApiError
      ? hitsQuery.error.detail?.message ?? hitsQuery.error.message
      : hitsQuery.error
        ? String((hitsQuery.error as Error).message ?? hitsQuery.error)
        : null

  return { hitsQuery, hits, errorMessage }
}
