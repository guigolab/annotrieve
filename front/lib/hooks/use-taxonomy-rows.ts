"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { GENES_TREE_PAGE_SIZE } from "@/components/genes/genes-overview-constants"
import { flattenHitTree, type FlatHitTreeRow, type HitTree } from "@/lib/genes/tree"

const EMPTY_ROOTS: HitTree["roots"] = []

export interface TaxonomyRows {
  roots: HitTree["roots"]
  /** Every row the open nodes give, before paging. */
  total: number
  /** The page of rows on screen. */
  visible: FlatHitTreeRow[]
  remaining: number
  loadMore: () => void
}

/**
 * The rows every Taxonomy mode shares: the tree flattened by what is open, paged by
 * `GENES_TREE_PAGE_SIZE`, and back to the first page when the rank or the roots change.
 */
export function useTaxonomyRows(
  tree: HitTree | null,
  expanded: Set<string>,
  viewRank: string | null,
): TaxonomyRows {
  const [limit, setLimit] = useState(GENES_TREE_PAGE_SIZE)
  const keyRef = useRef("")
  const roots = tree?.roots ?? EMPTY_ROOTS
  const all = useMemo(() => flattenHitTree(roots, expanded), [roots, expanded])

  useEffect(() => {
    const key = `${viewRank ?? ""}|${roots.map((r) => r.id).join(",")}`
    if (key !== keyRef.current) {
      keyRef.current = key
      setLimit(GENES_TREE_PAGE_SIZE)
    }
  }, [viewRank, roots])

  const visible = useMemo(() => all.slice(0, limit), [all, limit])
  const loadMore = useCallback(() => setLimit((n) => n + GENES_TREE_PAGE_SIZE), [])
  return { roots, total: all.length, visible, remaining: Math.max(0, all.length - visible.length), loadMore }
}
