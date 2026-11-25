"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { getDistributionPoints, searchLoci } from "@/lib/api/xrefs"
import type { LocusRow } from "@/lib/api/xrefs-types"

/** Eukaryota: the scope when the query has no include taxa. */
const EUKARYOTA = 2759

/** One annotation's value for the one-gene list: from `/distributions/{taxid}/points`. */
export interface OneGenePoint {
  /** Gene span in bp (mean of the copies when there are several). */
  length: number
  copies: number
  /** 0 = gene symbol, 1 = alias only. */
  via: number
}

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
      const out = new Map<string, OneGenePoint>()
      const responses = await Promise.all(
        taxids.map((taxid) => getDistributionPoints(taxid, { name: gene!, alias: "suggest" }, { signal })),
      )
      for (const res of responses) {
        const at = (f: string) => res.fields.indexOf(f)
        const [iId, iLen, iCopies, iVia] = [at("annotation_id"), at("length"), at("copies"), at("via")]
        for (const row of res.rows) {
          const id = String(row[iId])
          out.set(id, {
            length: Number(row[iLen]),
            copies: Number(row[iCopies] ?? 1),
            via: Number(row[iVia] ?? 0),
          })
        }
      }
      return out
    },
  })
  return { points: query.data ?? null, loading: query.isLoading, error: query.error }
}

/**
 * Locus, strand, biotype and the GFF slice link of the one gene, for the rows in view only
 * (fetched as the list scrolls). Several copies give several loci per annotation.
 */
export function useOneGeneLoci(opts: {
  enabled: boolean
  gene: string | null
  annotationIds: string[]
}) {
  const { enabled, gene, annotationIds } = opts
  const ids = [...annotationIds].sort()
  const query = useQuery({
    queryKey: ["genes-one-gene-loci", gene?.toLowerCase() ?? "", ids.join(",")],
    enabled: enabled && Boolean(gene) && ids.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<Map<string, LocusRow[]>> => {
      const res = await searchLoci(
        { names: [gene!], annotation_ids: ids, alias: "suggest", limit: Math.min(1000, ids.length * 4) },
        { signal },
      )
      const out = new Map<string, LocusRow[]>()
      for (const row of res.rows ?? []) {
        const list = out.get(row.annotation_id) ?? []
        list.push(row)
        out.set(row.annotation_id, list)
      }
      return out
    },
  })
  return { loci: query.data ?? null, fetching: query.isFetching, error: query.error, refetch: query.refetch }
}
