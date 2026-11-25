import type { NodeNameCounts } from "@/lib/genes/heatmap"

export const INDENT_PX = 12
export const TAXON_COL_W = 260
export const ROW_H = 44
export const TILE_H = 36
export const GAP = 4
export const MIN_CELL_W = 44
export const MAX_FILL_CELL_W = 140
export const EMPTY_COUNTS: NodeNameCounts = { n: 0, byName: [] }


export interface HeatmapNameColumn {
  name: string
  id: string
  count: number
}

