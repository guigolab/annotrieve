import type { NodeNameCounts } from "@/lib/genes/heatmap"

export const INDENT_PX = 12
export const ROW_H = 44
export const EMPTY_COUNTS: NodeNameCounts = { n: 0, byName: [] }

export interface HeatmapNameColumn {
  name: string
  id: string
  count: number
}

