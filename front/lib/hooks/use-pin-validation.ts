"use client"

import { useEffect } from "react"
import { toast } from "sonner"

import { getAnnotationGene, getXrefsHealth } from "@/lib/api/xrefs"
import { useCompareStore } from "@/lib/genes/compare-store"
import { checkPins, describeDropped } from "@/lib/genes/pin-validation"

// One check at a time, whichever page asks; and, for an index that reports no version, one per visit.
let running = false
let checkedWithoutVersion = false

/**
 * The pinned genes live in localStorage, but the index keeps changing: an annotation is replaced
 * by a newer release, a gene model is rebuilt. When the index version differs from the one the pins
 * were last checked against, ask the index about each pin, drop the ones that are gone and say so.
 * A pin the index could not answer for (network error, busy server) stays and is checked next time.
 */
export function usePinValidation() {
  useEffect(() => {
    const run = async () => {
      if (running) return
      running = true
      try {
        const health = await getXrefsHealth()
        const version = health.data_version ?? null
        const store = useCompareStore.getState()
        if (!store.pins.length) {
          if (version && store.validatedVersion !== version) store.applyValidation([], new Map(), version)
          return
        }
        if (version ? store.validatedVersion === version : checkedWithoutVersion) return

        const result = await checkPins(store.pins, (annotationId, localId) => getAnnotationGene(annotationId, localId))
        const after = useCompareStore.getState()
        after.applyValidation(
          result.gone.map((p) => p.id),
          result.moved,
          result.incomplete ? after.validatedVersion : version,
        )
        if (!result.incomplete && !version) checkedWithoutVersion = true
        if (result.gone.length) {
          const n = result.gone.length
          toast.warning(`${n} pinned gene${n === 1 ? "" : "s"} removed`, {
            description: `${describeDropped(result.gone)} ${n === 1 ? "is" : "are"} no longer in the index, so ${n === 1 ? "it was" : "they were"} unpinned.`,
            duration: Infinity,
            closeButton: true,
          })
        }
      } catch {
        // Health or the index is unreachable: keep every pin, try again on the next visit.
      } finally {
        running = false
      }
    }

    const start = () => void run()
    if (useCompareStore.persist.hasHydrated()) start()
    const off = useCompareStore.persist.onFinishHydration(start)
    // The check writes to the store, not to this component, so it may finish after unmount.
    return off
  }, [])
}
