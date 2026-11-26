import { create } from "zustand"

/**
 * What a click in the Overview asks of the list it opens, beyond its filters: a violin opens it
 * sorted by length. Taken once by the Annotations view.
 */
interface ListIntentState {
  lengthSort: "asc" | "desc" | null
  request: (lengthSort: "asc" | "desc") => void
  take: () => "asc" | "desc" | null
}

export const useListIntent = create<ListIntentState>((set, get) => ({
  lengthSort: null,
  request: (lengthSort) => set({ lengthSort }),
  take: () => {
    const sort = get().lengthSort
    if (sort) set({ lengthSort: null })
    return sort
  },
}))
