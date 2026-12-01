import { create } from "zustand"

import type { DownloadBody } from "@/lib/api/xrefs-types"
import type { DatasetScope } from "@/lib/genes/dataset"
import { setAnnotation, toggleGene as toggleGeneIn, type CompareSet } from "@/lib/genes/compare-set"

/** "pins" is the fourth source: the gene models the Compare tab draws. */
export type DrawerScope = DatasetScope | "pins"

interface DatasetState {
  /** Annotation ids the user ticked in the Annotations tab (taken whole by Compare). */
  selected: Set<string>
  /** Single genes added to Compare from the banner, as `annotationId:localId`. */
  genes: Set<string>
  toggle: (id: string) => void
  /** Add or remove one gene; `siblings` are the local ids of the annotation's searched genes. */
  toggleGene: (annotationId: string, localId: number, siblings: readonly number[]) => void
  /** Replace the whole set (a link's choice). */
  setSet: (set: CompareSet) => void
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
  genes: new Set(),
  toggle: (id) =>
    set((s) => {
      const next = setAnnotation({ ticked: s.selected, genes: s.genes }, id, !s.selected.has(id))
      return { selected: new Set(next.ticked), genes: new Set(next.genes) }
    }),
  toggleGene: (annotationId, localId, siblings) =>
    set((s) => {
      const next = toggleGeneIn({ ticked: s.selected, genes: s.genes }, annotationId, localId, siblings)
      return { selected: new Set(next.ticked), genes: new Set(next.genes) }
    }),
  setSet: (next) => set({ selected: new Set(next.ticked), genes: new Set(next.genes) }),
  setMany: (ids, on) =>
    set((s) => {
      let cur: CompareSet = { ticked: s.selected, genes: s.genes }
      for (const id of ids) cur = setAnnotation(cur, id, on)
      return { selected: new Set(cur.ticked), genes: new Set(cur.genes) }
    }),
  replace: (ids) => set({ selected: new Set(ids), genes: new Set() }),
  clear: () => set({ selected: new Set(), genes: new Set() }),
  drawerOpen: false,
  scope: "listed",
  openDrawer: (scope) => set((s) => ({ drawerOpen: true, scope: scope ?? s.scope })),
  closeDrawer: () => set({ drawerOpen: false }),
  setScope: (scope) => set({ scope }),
  lastBody: null,
  setLastBody: (body) => set({ lastBody: body }),
}))
