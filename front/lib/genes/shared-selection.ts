import { create } from "zustand"

import type { SelectionRef } from "@/lib/genes/selection-url"

interface SharedSelectionState {
  /** Gene models a shared link asked for, waiting for the visitor's answer; null = none. */
  refs: SelectionRef[] | null
  capture: (refs: SelectionRef[]) => void
  clear: () => void
}

/**
 * A link with `sel=` never touches the visitor's own pins by itself: the page holds its models
 * here until the visitor says to add them, replace the pins with them, or ignore them.
 */
export const useSharedSelection = create<SharedSelectionState>((set) => ({
  refs: null,
  capture: (refs) => set({ refs: refs.length ? refs : null }),
  clear: () => set({ refs: null }),
}))

/** The link that shares `query` (the encoded `sel=`) on the Compare page, from the current page. */
export function shareSelectionUrl(encoded: string): string {
  const url = new URL(window.location.href)
  url.pathname = url.pathname.replace(/\/genes\/(compare\/)?$/, "/genes/compare/")
  url.search = ""
  url.hash = ""
  return `${url.toString()}?sel=${encoded}`
}
