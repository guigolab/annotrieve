import { create } from "zustand"

/**
 * What a click in the Overview asks of the list it opens, beyond its filters: a violin opens it
 * sorted by length. The Annotations view reads it when it mounts, then clears it.
 */
interface ListIntentState {
  lengthSort: "asc" | "desc" | null
  request: (lengthSort: "asc" | "desc") => void
  clear: () => void
}

export const useListIntent = create<ListIntentState>((set) => ({
  lengthSort: null,
  request: (lengthSort) => set({ lengthSort }),
  clear: () => set({ lengthSort: null }),
}))
