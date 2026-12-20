import { create } from "zustand"

/** A length range in bp (the list's Length filter). */
export interface IntentRange {
  min: number
  max: number
}

interface ListIntent {
  gene: string
  sort: "asc" | "desc" | null
  range: IntentRange | null
}

/**
 * What a click in the heatmap asks of the list it opens, beyond its filters: that gene sorted by
 * length, and a length range picked in the points card. `useLengthFilter` takes it and clears it.
 */
interface ListIntentState {
  intent: ListIntent | null
  request: (intent: ListIntent) => void
  clear: () => void
}

export const useListIntent = create<ListIntentState>((set) => ({
  intent: null,
  request: (intent) => set({ intent }),
  clear: () => set({ intent: null }),
}))
