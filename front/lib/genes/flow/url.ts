import type { TranscriptPreset } from "@/lib/api/xrefs-types"

/** Steps that are written to the URL. `explore` is the default and is never written. */
export type FlowUrlStep = "ask" | "download"
export type FlowUrlThin = "genus" | "family" | "order"
/** How the clades are shown in Choose: completeness bars, or the per-gene matrix. */
export type FlowLens = "bars" | "gene"

/** Query keys owned by the flow page. The explorer's URL sync must leave them alone. */
export const FLOW_PARAM_KEYS = [
  "step",
  "sel",
  "cov",
  "best",
  "thin",
  "rule",
  "lens",
] as const

/** Selected clades beyond this many are not written (the URL would get too long). */
export const FLOW_SEL_URL_CAP = 200

export interface FlowUrlState {
  step: FlowUrlStep | null
  selected: string[]
  minBand: number
  oneBest: boolean
  thinRank: FlowUrlThin | null
  rule: TranscriptPreset
  lens: FlowLens
}

export const FLOW_URL_DEFAULTS: FlowUrlState = {
  step: null,
  selected: [],
  minBand: 0,
  oneBest: true,
  thinRank: null,
  rule: "longest",
  lens: "bars",
}

const STEPS = new Set<string>(["ask", "download"])
/** Links from before Check and Get became one step. */
const LEGACY_DOWNLOAD = new Set<string>(["check", "fetch"])
const THINS = new Set<string>(["genus", "family", "order"])
const RULES = new Set<string>(["longest", "longest_cds", "all"])

export function parseFlowParams(sp: URLSearchParams): FlowUrlState {
  const step = sp.get("step")
  const thin = sp.get("thin")
  const rule = sp.get("rule")
  const cov = Number(sp.get("cov"))
  const sel = sp.get("sel")
  return {
    step:
      step && STEPS.has(step)
        ? (step as FlowUrlStep)
        : step && LEGACY_DOWNLOAD.has(step)
          ? "download"
          : null,
    selected: sel
      ? [...new Set(sel.split(",").map((s) => s.trim()).filter(Boolean))].slice(
          0,
          FLOW_SEL_URL_CAP,
        )
      : [],
    minBand: Number.isInteger(cov) && cov > 0 ? cov : 0,
    oneBest: sp.get("best") !== "0",
    thinRank: thin && THINS.has(thin) ? (thin as FlowUrlThin) : null,
    rule: rule && RULES.has(rule) ? (rule as TranscriptPreset) : "longest",
    lens: sp.get("lens") === "gene" ? "gene" : "bars",
  }
}

/** The flow params for a state, defaults omitted. */
export function flowParamEntries(state: FlowUrlState): [string, string][] {
  const out: [string, string][] = []
  if (state.step) out.push(["step", state.step])
  if (state.selected.length && state.selected.length <= FLOW_SEL_URL_CAP) {
    out.push(["sel", state.selected.join(",")])
  }
  if (state.minBand > 0) out.push(["cov", String(state.minBand)])
  if (!state.oneBest) out.push(["best", "0"])
  if (state.thinRank) out.push(["thin", state.thinRank])
  if (state.rule !== "longest") out.push(["rule", state.rule])
  if (state.lens === "gene") out.push(["lens", "gene"])
  return out
}

/** `sp` without the flow keys, as a query string. */
export function stripFlowParams(sp: URLSearchParams): string {
  const next = new URLSearchParams(sp.toString())
  for (const k of FLOW_PARAM_KEYS) next.delete(k)
  return next.toString()
}

/** `qs` plus whichever flow keys `sp` currently carries. */
export function appendFlowParams(qs: string, sp: URLSearchParams): string {
  const next = new URLSearchParams(qs)
  for (const k of FLOW_PARAM_KEYS) {
    const v = sp.get(k)
    if (v != null) next.set(k, v)
  }
  return next.toString()
}

/** `sp` with its flow keys replaced by those of `state`; other keys untouched. */
export function withFlowState(
  sp: URLSearchParams,
  state: FlowUrlState,
): string {
  const next = new URLSearchParams(sp.toString())
  for (const k of FLOW_PARAM_KEYS) next.delete(k)
  for (const [k, v] of flowParamEntries(state)) next.set(k, v)
  return next.toString()
}
