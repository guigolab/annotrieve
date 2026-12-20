import type { HitTerm } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { SelectedTaxon } from "@/lib/genes/taxa"
import {
  partitionTokens,
  prefixTokensOnly,
  tokenizeGeneQuery,
  uniqueNames,
} from "@/lib/genes/tokenize"

export type OpenPrefixMode = "prefix-token" | "bare-stem" | "empty"

export interface OpenPrefixPlan {
  mode: OpenPrefixMode
  /** Seed for the prefix sheet input (no trailing `*`). */
  seed: string
  /** Exact names to commit before opening (only when mode is prefix-token). */
  exactToCommit: string[]
  /** Text left in the add-genes input after opening. */
  leaveQueryText: string
}

/**
 * Decide how Prefix… / opening the prefix sheet should behave for a draft.
 *
 * - `*` present → commit exacts, leave prefix tokens, seed = first prefix stem.
 * - bare stems only → do not commit; seed = first token stem; leave draft as-is.
 * - empty → open with empty seed.
 */
export function planOpenPrefix(queryText: string): OpenPrefixPlan {
  const tokens = tokenizeGeneQuery(queryText)
  if (!tokens.length) {
    return {
      mode: "empty",
      seed: "",
      exactToCommit: [],
      leaveQueryText: "",
    }
  }

  const { exact, prefixes } = partitionTokens(tokens)
  if (prefixes.length) {
    const seed = prefixes[0]!.replace(/\*+$/, "").trim()
    return {
      mode: "prefix-token",
      seed,
      exactToCommit: uniqueNames(exact, Infinity),
      leaveQueryText: prefixTokensOnly(queryText),
    }
  }

  const first = tokens[0]!.replace(/\*+$/, "").trim()
  return {
    mode: "bare-stem",
    seed: first,
    exactToCommit: [],
    leaveQueryText: queryText,
  }
}

/** Chip / Scope label for include + exclude taxa. */
export function formatScopeSummary(
  include: SelectedTaxon[],
  exclude: SelectedTaxon[],
): string {
  const names = (list: SelectedTaxon[]) => list.map((t) => t.label).join(", ")
  const base = include.length ? names(include) : exclude.length ? "All" : "All eukaryotes"
  return exclude.length ? `${base} except ${names(exclude)}` : base
}

/**
 * How many gene chips fit on the one line of a chip row this wide (the field minus its icons,
 * count and scope), leaving room for the input, its "↵ add" hint and "+N more". Widths are
 * estimated from the monospace names. Never less than one.
 */
export function chipsThatFit(names: readonly string[], rowW: number): number {
  const room = rowW - 160
  let used = 0
  for (let i = 0; i < names.length; i++) {
    used += Math.min(176, names[i]!.length * 7.3 + 36) + 6
    const more = i < names.length - 1 ? 78 : 0
    if (used + more > room) return Math.max(1, i)
  }
  return names.length
}

/** "in Fungi", "outside Mammalia", "in Fungi, without Yeast"; null without a taxon scope. */
export function describeScopeWhere(include: SelectedTaxon[], exclude: SelectedTaxon[]): string | null {
  const names = (list: SelectedTaxon[]) => list.map((t) => t.label).join(", ")
  if (include.length) return `in ${names(include)}${exclude.length ? `, without ${names(exclude)}` : ""}`
  return exclude.length ? `outside ${names(exclude)}` : null
}

/**
 * "Primates is inside Mammalia, which is left out": an included clade that sits in (or is) an excluded
 * one has nothing left, and the scope text alone does not say why. Null when no included clade is cut.
 */
export function describeNestedExclusion(
  include: readonly SelectedTaxon[],
  exclude: readonly SelectedTaxon[],
  parentOf: (taxid: string) => string | null | undefined,
): string | null {
  const out = new Set(exclude.map((t) => String(t.taxid)))
  for (const inc of include) {
    const seen = new Set<string>()
    for (let id: string | null | undefined = String(inc.taxid); id && !seen.has(id); id = parentOf(id)) {
      seen.add(id)
      if (out.has(id)) {
        const cut = exclude.find((t) => String(t.taxid) === id)!
        return id === String(inc.taxid)
          ? `${inc.label} is excluded.`
          : `${inc.label} is inside ${cut.label}, which is excluded.`
      }
    }
  }
  return null
}

/**
 * Names with no hits in the search, split into the ones that are nowhere and the ones only missing
 * from the taxon scope. `anywhere` is the same names asked without the scope: until it answers a
 * name is in neither list, and if it cannot (`failed`) no name is called not found.
 */
export function splitZeroHits(
  names: readonly string[],
  scoped: boolean,
  anywhere: readonly { name: string; n_hits: number }[] | null,
  failed: boolean,
): { notFound: string[]; outOfScope: string[] } {
  if (!scoped) return { notFound: [...names], outOfScope: [] }
  const hits = new Map((anywhere ?? []).map((t) => [t.name.toLowerCase(), t.n_hits]))
  const notFound: string[] = []
  const outOfScope: string[] = []
  for (const name of names) {
    const n = hits.get(name.toLowerCase())
    if (n === 0) notFound.push(name)
    else if (n != null || failed) outOfScope.push(name)
  }
  return { notFound, outOfScope }
}

export interface GeneSetEditorRow {
  name: string
  id: string
  count: number
  viaAlias: boolean
  zeroHits: boolean
}

/**
 * Rows for the gene set editor: one per committed name, sorted by annotation
 * count descending with zero-hit names last.
 */
export function buildGeneSetEditorRows(
  queryNames: string[],
  hitTerms: HitTerm[],
  activeTerms: ResolvedTerm[],
): GeneSetEditorRow[] {
  const byResolved = new Map(activeTerms.map((t) => [t.id, t]))
  const byHit = new Map(
    hitTerms.map((t) => [t.name.toLowerCase(), t] as const),
  )
  const byInput = new Map(
    hitTerms.map((t) => [t.input.toLowerCase(), t] as const),
  )

  const rows: GeneSetEditorRow[] = queryNames.map((name) => {
    const id = name.toLowerCase()
    const resolved = byResolved.get(id)
    const hit = byHit.get(id) ?? byInput.get(id)
    const count = resolved?.count ?? hit?.n_hits ?? 0
    return {
      // As typed: the server's names are case-folded.
      name,
      id,
      count,
      viaAlias: resolved?.viaAlias ?? hit?.namespaces.includes("alias") ?? false,
      zeroHits: count <= 0,
    }
  })

  rows.sort((a, b) => {
    if (a.zeroHits !== b.zeroHits) return a.zeroHits ? 1 : -1
    if (b.count !== a.count) return b.count - a.count
    return a.name.localeCompare(b.name)
  })
  return rows
}

/** Summary chip label: up to `maxInline` names, then `+N`. */
export function formatGeneSetChipLabel(
  names: string[],
  maxInline = 3,
): string {
  if (!names.length) return "Genes"
  if (names.length <= maxInline) return names.join(", ")
  const head = names.slice(0, maxInline).join(", ")
  return `${head} +${names.length - maxInline}`
}
