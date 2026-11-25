"use client"

import { useQueries } from "@tanstack/react-query"

import { getDistributionPoints, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { DistributionPointsResponse } from "@/lib/api/xrefs-types"

/**
 * At most this many points requests run at once. A page of clades would otherwise fire dozens
 * at the same moment and trip the server's request-rate limit (429, which the browser reports
 * as "Failed to fetch").
 */
const MAX_PARALLEL = 3
/** Requests start at least this far apart: about 14 a second, under the server's 20 a second. */
const MIN_SPACING_MS = 70
let running = 0
let nextStart = 0
const waiting: (() => void)[] = []

async function limited<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) {
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        signal.removeEventListener("abort", onAbort)
        resolve()
      }
      const onAbort = () => {
        const i = waiting.indexOf(go)
        if (i >= 0) waiting.splice(i, 1)
        reject(signal.reason ?? new DOMException("Aborted", "AbortError"))
      }
      signal.addEventListener("abort", onAbort, { once: true })
      waiting.push(go)
    })
  }
  running++
  try {
    const wait = nextStart - Date.now()
    nextStart = Math.max(nextStart, Date.now()) + MIN_SPACING_MS
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    if (signal.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError")
    return await run()
  } finally {
    running--
    waiting.shift()?.()
  }
}

export interface CladePoints {
  id: string
  data: DistributionPointsResponse | null
  loading: boolean
  errorMessage: string | null
}

/**
 * One `GET /distributions/{taxid}/points` per clade for one gene: every annotation as a dot.
 * Each clade is its own request and its own cache entry, so adding or removing a clade only
 * fetches what is new.
 */
export function useGenePointsByClade(
  gene: string | null,
  clades: { id: string }[],
  enabled = true,
) {
  const results = useQueries({
    queries: clades.map((c) => {
      const taxid = Number(c.id)
      return {
        queryKey: ["gene-points", taxid, gene?.toLowerCase() ?? ""],
        enabled: enabled && !!gene && Number.isInteger(taxid) && taxid > 0,
        staleTime: 10 * 60 * 1000,
        retry: 3,
        retryDelay: (attempt: number) => 600 * 2 ** attempt,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          limited(signal, () => getDistributionPoints(taxid, { name: gene!, alias: "off" }, { signal })),
      }
    }),
  })
  const items: CladePoints[] = results.map((r, i) => ({
    id: clades[i]!.id,
    data: r.data ?? null,
    loading: r.isLoading,
    errorMessage: xrefsErrorMessage(r.error),
  }))
  return {
    items,
    loading: items.some((i) => i.loading),
    errorMessage: items.find((i) => i.errorMessage)?.errorMessage ?? null,
  }
}
