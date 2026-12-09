import { create } from "zustand"

/** A length range in bp (the list's Length filter). */
export interface IntentRange {
  min: number
  max: number
}

/**
 * What a click in Presence or Length asks of the list it opens, beyond its filters: sorted by
 * length (from a violin), and a length range picked in the points card. The Annotations view
 * reads it when it mounts, then clears it.
 */
interface ListIntentState {
  lengthSort: "asc" | "desc" | null
  lengthRange: IntentRange | null
  request: (intent: { lengthSort?: "asc" | "desc" | null; lengthRange?: IntentRange | null }) => void
  clear: () => void
}

export const useListIntent = create<ListIntentState>((set) => ({
  lengthSort: null,
  lengthRange: null,
  request: ({ lengthSort = null, lengthRange = null }) => set({ lengthSort, lengthRange }),
  clear: () => set({ lengthSort: null, lengthRange: null }),
}))
