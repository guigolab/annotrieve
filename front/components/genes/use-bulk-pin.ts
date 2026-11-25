"use client"

import { useCallback, useState } from "react"
import { toast } from "sonner"

import { MAX_PINS, useCompareStore } from "@/lib/genes/compare-store"
import type { PipelineRow } from "@/lib/genes/keep"
import {
  pinKey,
  pinnedKeys,
  resolveAndPinMany,
  type PinTarget,
} from "@/lib/genes/pin-gene"

type AnnotationRow = Extract<PipelineRow, { kind: "annotation" }>

function summarize(
  result: Awaited<ReturnType<typeof resolveAndPinMany>>,
  room: number,
  noun: string,
) {
  if (result.pinned === 0) {
    toast.message(
      result.missing.length
        ? `Nothing pinned · ${result.missing.length} not found`
        : "Nothing pinned (already pinned or not found)",
    )
    return
  }
  if (result.pinned < room && result.missing.length) {
    toast.message(
      `Pinned ${result.pinned} of ${room} · ${result.missing.length} not found`,
    )
  } else if (
    result.truncated ||
    useCompareStore.getState().pins.length >= MAX_PINS
  ) {
    toast.message(`Pinned ${result.pinned}; pin limit is ${MAX_PINS}`)
  } else {
    toast.message(`Pinned ${result.pinned} ${noun}`)
  }
}

/** Pin every gene found in one annotation row; one bulk pin runs at a time. */
export function useBulkPin(
  geneColumns: readonly { name: string; termIndex: number }[],
) {
  const [busy, setBusy] = useState<string | null>(null)

  const run = useCallback(
    async (busyKey: string, targets: PinTarget[], noun: string) => {
      const room = Math.max(
        0,
        MAX_PINS - useCompareStore.getState().pins.length,
      )
      if (room === 0) {
        toast.error(`Pin limit reached (${MAX_PINS})`)
        return
      }
      if (!targets.length) {
        toast.message("Nothing new to pin")
        return
      }
      setBusy(busyKey)
      try {
        summarize(await resolveAndPinMany(targets, room), room, noun)
      } finally {
        setBusy(null)
      }
    },
    [],
  )

  /** Pin every gene this annotation has. */
  const pinRow = useCallback(
    (row: AnnotationRow) => {
      if (busy) return
      const { item } = row
      const have = new Set(item.row.matchedTerms)
      const already = pinnedKeys(useCompareStore.getState().pins)
      const names = geneColumns
        .filter((c) => have.has(c.termIndex))
        .map((c) => c.name)
        .filter((n) => !already.has(pinKey(item.row.annotationId, n)))
      void run(
        `row:${item.row.annotationId}`,
        names.length
          ? [
              {
                annotationId: item.row.annotationId,
                species: item.speciesLabel,
                source: item.row.source,
                geneNames: names,
              },
            ]
          : [],
        `gene${names.length === 1 ? "" : "s"}`,
      )
    },
    [busy, geneColumns, run],
  )

  return { busy, pinRow }
}
