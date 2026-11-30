/** The page's tabs, in order. */
export const GENES_VIEWS = ["presence", "length", "annotations", "selection"] as const

export type GenesView = (typeof GENES_VIEWS)[number]

/**
 * The tabs the page shows. "selection" stays a valid `view` value only so old links keep
 * parsing; the page sends them to `/genes/compare`, where the pinned genes now live.
 */
export const TAB_VIEWS: readonly GenesView[] = GENES_VIEWS.filter((v) => v !== "selection")

export const DEFAULT_VIEW: GenesView = "presence"

/** What each tab is called on the page. */
export const VIEW_LABELS: Record<GenesView, string> = {
  presence: "Presence",
  length: "Length",
  annotations: "Annotations",
  selection: "Selection",
}

/** The two tabs that draw the clade × gene matrix (they share its rows). */
export function isMatrixView(view: GenesView): view is "presence" | "length" {
  return view === "presence" || view === "length"
}

/** Heatmap count unit. */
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
