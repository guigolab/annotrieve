"use client"

import { useEffect, useMemo, useState } from "react"
import { useQueries } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"

import { FlowCompareView } from "@/components/genes-flow/flow-compare-view"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { searchLoci, XrefsApiError } from "@/lib/api/xrefs"
import type { LocusRow } from "@/lib/api/xrefs-types"
import {
  MAX_PINS,
  pinIdFor,
  type TranscriptPin,
} from "@/lib/genes/compare-store"
import { createLimiter, retryDelay, shouldRetry } from "@/lib/genes/flow/requests"
import { Button } from "@/components/ui/button"

/** Annotations drawn at first, and added per click. One /loci call covers a whole page. */
const PAGE = 12
/** The API answers 429 above 20 requests a second for everyone, so stay well under it. */
const limited = createLimiter(2)

export interface FlowCompareItem {
  annotationId: string
  species: string
  source: number
}

interface FlowCompareProps {
  /** The searched gene names (exact names; the picker lists them). */
  names: string[]
  /** Annotations in the download, best first. */
  items: FlowCompareItem[]
}

/** One gene, drawn in the first annotations of the download, side by side. */
export function FlowCompare({ names, items }: FlowCompareProps) {
  const pickKey = names.filter((n) => !n.endsWith("*")).join("\n")
  const picks = useMemo(() => (pickKey ? pickKey.split("\n") : []), [pickKey])
  // null means "the first one", so the choice never has to be corrected by an effect.
  const [chosen, setChosen] = useState<string | null>(null)
  const gene = chosen && picks.includes(chosen) ? chosen : (picks[0] ?? "")
  const setGene = setChosen
  const [count, setCount] = useState(PAGE)
  useEffect(() => setCount(PAGE), [gene])

  const itemKey = items.map((i) => i.annotationId).join(",")
  const shown = useMemo(
    () => items.slice(0, Math.min(count, MAX_PINS)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemKey, count],
  )
  const pages = useMemo(() => {
    const out: FlowCompareItem[][] = []
    for (let i = 0; i < shown.length; i += PAGE) out.push(shown.slice(i, i + PAGE))
    return out
  }, [shown])

  // One /loci request per page of annotations, not one request per annotation.
  const queries = useQueries({
    queries: pages.map((page) => ({
      queryKey: [
        "flow-compare-loci",
        gene.toLowerCase(),
        page.map((p) => p.annotationId).join(","),
      ],
      enabled: Boolean(gene),
      staleTime: 5 * 60_000,
      retry: shouldRetry,
      retryDelay,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        limited(
          () =>
            searchLoci(
              {
                names: [gene],
                annotation_ids: page.map((p) => p.annotationId),
                limit: 200,
              },
              { signal },
            ),
          signal,
        ),
    })),
  })
  const loading = queries.some((q) => q.isLoading)
  const failed = queries.find((q) => q.isError)?.error

  const fetched = useMemo(() => {
    const byAnnotation = new Map<string, LocusRow>()
    for (const q of queries) {
      for (const row of q.data?.rows ?? []) {
        // A symbol hit beats an alias hit; otherwise the first locus wins.
        const prev = byAnnotation.get(row.annotation_id)
        if (!prev || (prev.matched_via === "alias" && row.matched_via === "symbol")) {
          byAnnotation.set(row.annotation_id, row)
        }
      }
    }
    const out: TranscriptPin[] = []
    for (const it of shown) {
      const row = byAnnotation.get(it.annotationId)
      if (!row?.seqid) continue
      out.push({
        id: pinIdFor(row.annotation_id, row.local_id),
        annotationId: row.annotation_id,
        localId: row.local_id,
        species: it.species,
        source: it.source,
        geneName: row.primary_name || row.symbol || gene,
        queryNames: [...new Set([gene.toLowerCase(), ...(row.matched_names ?? []).map((n) => n.toLowerCase())])],
        seqid: row.seqid,
        geneStart: row.start,
        geneEnd: row.end,
        strand: row.strand ?? ".",
        sourceGeneId: row.gene_id ?? null,
        transcriptId: null,
      })
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, gene, queries.map((q) => q.dataUpdatedAt).join(",")])

  // Edits (removed rows, picked transcripts) live here until the data changes.
  const key = fetched.map((p) => p.id).join("|")
  const [pins, setPins] = useState<TranscriptPin[]>([])
  useEffect(() => setPins(fetched), [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section aria-label="Compare gene structure" className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {picks.length > 1 ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Gene</span>
            <GenesSegmentedControl
              label="Gene to compare"
              value={gene}
              size="sm"
              onChange={setGene}
              options={picks.slice(0, 6).map((n) => ({ id: n, label: n }))}
            />
          </div>
        ) : (
          <span className="text-sm font-medium">{gene}</span>
        )}
        <p className="text-xs text-muted-foreground">
          Looked in {Math.min(shown.length, items.length).toLocaleString()} of{" "}
          {items.length.toLocaleString()} annotations (most genes found
          first); only those that carry {gene} are drawn.
        </p>
      </div>
      {failed && !pins.length ? (
        <p className="py-10 text-sm text-muted-foreground" role="alert">
          Could not look up {gene}.{" "}
          {failed instanceof XrefsApiError &&
          (failed.status === 429 || failed.status === 503)
            ? "The server is busy; try again in a moment."
            : (failed as Error).message}
        </p>
      ) : loading && !pins.length ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Finding {gene} in each annotation…
        </p>
      ) : (
        <FlowCompareView
          pins={pins}
          onPinsChange={setPins}
          className="min-h-[24rem] rounded-md border border-border"
        />
      )}
      {shown.length < Math.min(items.length, MAX_PINS) ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9"
          onClick={() => setCount((n) => n + PAGE)}
        >
          Show {Math.min(PAGE, Math.min(items.length, MAX_PINS) - shown.length)}{" "}
          more
        </Button>
      ) : null}
    </section>
  )
}
