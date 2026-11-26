export const GENES_VIEWS = ["taxonomy", "annotations", "compare"] as const

export type GenesView = (typeof GENES_VIEWS)[number]

export const DEFAULT_VIEW: GenesView = "taxonomy"

/** The Overview lens: share of the clade with the name (presence), or how long it is (length). */
export const CELL_MODES = ["presence", "length"] as const

export type CellMode = (typeof CELL_MODES)[number]

export const DEFAULT_CELL_MODE: CellMode = "presence"

/** Allow-list parse; returns null when missing or invalid. Old `box` / `dist` links open Length. */
export function parseCellMode(raw: string | null | undefined): CellMode | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  if (value === "box" || value === "dist") return "length"
  return (CELL_MODES as readonly string[]).includes(value) ? (value as CellMode) : null
}

/** What each level is called on the page (the ids stay for old links). */
export const VIEW_LABELS: Record<GenesView, string> = {
  taxonomy: "Overview",
  annotations: "Annotations",
  compare: "Selection",
}

/** Heatmap / distribution count unit. */
export const COUNT_UNITS = ["annotations", "species"] as const

export type CountUnit = (typeof COUNT_UNITS)[number]

export const DEFAULT_COUNT_UNIT: CountUnit = "annotations"

/** The unit as a plural noun for labels and tooltips. */
export function unitNoun(unit: CountUnit): "species" | "annotations" {
  return unit === "species" ? "species" : "annotations"
}

/** Allow-list parse; returns null when missing or invalid. */
export function parseView(raw: string | null | undefined): GenesView | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  return (GENES_VIEWS as readonly string[]).includes(value)
    ? (value as GenesView)
    : null
}

/** Allow-list parse; returns null when missing or invalid. */
export function parseCountUnit(
  raw: string | null | undefined,
): CountUnit | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  return (COUNT_UNITS as readonly string[]).includes(value)
    ? (value as CountUnit)
    : null
}

/** Resolve the active view from the URL: an explicit valid `view` wins. */
export function resolveViewFromUrl(opts: {
  view: GenesView | null
}): GenesView {
  return opts.view ?? DEFAULT_VIEW
}
