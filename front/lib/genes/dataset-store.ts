import { create } from "zustand"

import type { DownloadBody } from "@/lib/api/xrefs-types"
import type { DatasetScope } from "@/lib/genes/dataset"

/** "pins" is the fourth source: the gene models pinned for the compare page. */
export type DrawerScope = DatasetScope | "pins"

interface DatasetState {
  /** Annotation ids the user ticked in the Annotations tab. */
  selected: Set<string>
  toggle: (id: string) => void
  setMany: (ids: readonly string[], on: boolean) => void
  replace: (ids: readonly string[]) => void
  clear: () => void
  /** The "Get sequences" drawer. */
  drawerOpen: boolean
  scope: DrawerScope
  openDrawer: (scope?: DrawerScope) => void
  closeDrawer: () => void
  setScope: (scope: DrawerScope) => void
  /** The request of the last download started from the drawer, to run it again. */
  lastBody: DownloadBody | null
  setLastBody: (body: DownloadBody | null) => void
}

/** Session state of the dataset picker. Not persisted: a reload starts from the list. */
export const useDataset = create<DatasetState>((set) => ({
  selected: new Set(),
  toggle: (id) =>
    set((s) => {
      const next = new Set(s.selected)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { selected: next }
    }),
  setMany: (ids, on) =>
    set((s) => {
      const next = new Set(s.selected)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return { selected: next }
    }),
  replace: (ids) => set({ selected: new Set(ids) }),
  clear: () => set({ selected: new Set() }),
  drawerOpen: false,
  scope: "listed",
  openDrawer: (scope) => set((s) => ({ drawerOpen: true, scope: scope ?? s.scope })),
  closeDrawer: () => set({ drawerOpen: false }),
  setScope: (scope) => set({ scope }),
  lastBody: null,
  setLastBody: (body) => set({ lastBody: body }),
}))
