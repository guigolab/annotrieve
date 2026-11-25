"use client"

import { useEffect } from "react"
import { create } from "zustand"

/** An export a mounted view can perform (for example the heatmap). */
export interface RegisteredExport {
  /** Formats offered, in order. */
  formats: string[]
  /** Button text per format, when it should differ from the format key. */
  labels?: Record<string, string>
  run: (format: string) => void | Promise<void>
  busy?: boolean
  disabled?: boolean
}

interface ExportRegistryState {
  exports: Record<string, RegisteredExport>
  set: (id: string, spec: RegisteredExport) => void
  clear: (id: string) => void
}

export const useExportRegistry = create<ExportRegistryState>((set) => ({
  exports: {},
  set: (id, spec) => set((s) => ({ exports: { ...s.exports, [id]: spec } })),
  clear: (id) =>
    set((s) => {
      if (!(id in s.exports)) return s
      const next = { ...s.exports }
      delete next[id]
      return { exports: next }
    }),
}))

/**
 * Let a view offer an export in the page-level Export menu while it is mounted.
 * Pass a memoised `spec` (or null when nothing can be exported).
 */
export function useRegisterExport(id: string, spec: RegisteredExport | null): void {
  const set = useExportRegistry((s) => s.set)
  const clear = useExportRegistry((s) => s.clear)
  useEffect(() => {
    if (spec) set(id, spec)
    else clear(id)
    return () => clear(id)
  }, [id, spec, set, clear])
}
