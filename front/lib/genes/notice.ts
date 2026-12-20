import { create } from "zustand"

/** One line a failed action leaves on the Genes page (no toast): shown under the header until dismissed. */
export const useGenesNotice = create<{ message: string | null; notify: (message: string) => void; dismiss: () => void }>((set) => ({
  message: null,
  notify: (message) => set({ message }),
  dismiss: () => set({ message: null }),
}))
