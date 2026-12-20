"use client"

import { useCallback, useMemo, useReducer, useRef } from "react"

import { planOpenPrefix } from "@/lib/genes/gene-set"
import {
  initialPrefixSheet,
  namesToCommitFromSheet,
  sheetReducer,
} from "@/lib/genes/prefix-sheet"
import {
  addWithinLimit,
  exactNamesBeforePrefixSheet,
  mergeGeneNames,
  partitionTokens,
  prefixTokensOnly,
  pruneExcludedToNames,
  tokenizeGeneQuery,
  uniqueNames,
  uniqueTerms,
} from "@/lib/genes/tokenize"
import { MAX_NAMES_GET } from "@/lib/genes/prefix"
import { useGenesStore } from "@/lib/genes/store"
import { useDataset } from "@/lib/genes/dataset-store"

/**
 * The draft text of the add-genes field and how many names the set would hold with it.
 * Kept apart from `useGeneSetActions` so only the query field re-renders per keystroke.
 */
export function useGeneDraft() {
  const queryText = useGenesStore((s) => s.queryText)
  const queryNames = useGenesStore((s) => s.queryNames)
  const nameCount = useMemo(() => {
    const draftExact = partitionTokens(tokenizeGeneQuery(queryText)).exact
    return mergeGeneNames(queryNames, draftExact, MAX_NAMES_GET).length
  }, [queryText, queryNames])
  return { queryText, nameCount }
}

/** Gene-set actions and prefix-sheet state. Does not subscribe to the draft text. */
export function useGeneSetActions() {
  const queryNames = useGenesStore((s) => s.queryNames)
  const setQueryText = useGenesStore((s) => s.setQueryText)
  const setQueryNames = useGenesStore((s) => s.setQueryNames)
  const setExcluded = useGenesStore((s) => s.setExcluded)
  const clearGeneSet = useGenesStore((s) => s.clearGeneSet)

  const [sheet, dispatch] = useReducer(sheetReducer, initialPrefixSheet)
  /** What was typed in the field when the editor borrowed it for a prefix; put back after. */
  const heldText = useRef("")

  /**
   * Merge exact names into the committed gene set and clear the draft input. Names over the
   * limit stay in the input. Keeps existing exclusions for names that remain in the set.
   */
  const commitNames = useCallback(
    (
      names: string[],
      opts: {
        /** Replace the set instead of appending (examples). */
        replace?: boolean
        /** Leave this text in the input (prefix tokens while the sheet is open). */
        leaveQueryText?: string
      } = {},
    ) => {
      // Not cut to the limit yet: the input keeps what does not fit.
      const incoming = uniqueTerms(names, Infinity)
      if (!incoming.length && !opts.replace) return false

      const existing = useGenesStore.getState().queryNames
      const { next, dropped } = addWithinLimit(opts.replace ? [] : existing, incoming)
      if (!next.length && !opts.replace) return false

      setQueryNames(next)
      setQueryText([opts.leaveQueryText, ...dropped].filter(Boolean).join(", "))

      const excluded = useGenesStore.getState().excluded
      const pruned = pruneExcludedToNames(excluded, next)
      if (pruned !== excluded) setExcluded(pruned)
      return true
    },
    [setQueryNames, setQueryText, setExcluded],
  )

  const runSearch = useCallback(() => {
    const text = useGenesStore.getState().queryText
    const beforePrefix = exactNamesBeforePrefixSheet(text)
    if (beforePrefix) {
      const tokens = tokenizeGeneQuery(text)
      const { prefixes } = partitionTokens(tokens)
      if (beforePrefix.length) {
        commitNames(beforePrefix, {
          leaveQueryText: prefixTokensOnly(text),
        })
      } else {
        setQueryText(prefixTokensOnly(text))
      }
      dispatch({
        type: "open",
        seed: prefixes[0]!.replace(/\*+$/, "").trim(),
      })
      return { openedPrefix: true as const }
    }
    const exact = uniqueNames(partitionTokens(tokenizeGeneQuery(text)).exact, Infinity)
    const ok = commitNames(exact)
    return { openedPrefix: false as const, committed: ok }
  }, [commitNames, setQueryText])

  /**
   * Enter in the add-genes field: exact names are added; any wildcard (`seleno*`) opens the
   * prefix sheet, seeded with its stem, to pick exact names. Nothing else is added for it.
   */
  const commitDraft = useCallback(() => {
    runSearch()
  }, [runSearch])

  const openPrefix = useCallback(
    (explicitSeed?: string) => {
      if (explicitSeed != null && explicitSeed !== "") {
        const stem = explicitSeed.replace(/\*+$/, "").trim()
        dispatch({ type: "open", seed: stem })
        return
      }

      const text = useGenesStore.getState().queryText
      const plan = planOpenPrefix(text)
      if (plan.mode === "prefix-token") {
        if (plan.exactToCommit.length) {
          commitNames(plan.exactToCommit, {
            leaveQueryText: plan.leaveQueryText,
          })
        } else {
          setQueryText(plan.leaveQueryText)
        }
        dispatch({ type: "open", seed: plan.seed })
        return
      }

      // bare-stem or empty: never commit; seed the sheet only.
      dispatch({ type: "open", seed: plan.seed })
    },
    [commitNames, setQueryText],
  )

  const cancelPrefix = useCallback(() => {
    dispatch({ type: "close" })
    if (heldText.current) setQueryText(heldText.current)
    heldText.current = ""
  }, [setQueryText])

  /** "Apply text" in the editor: the edited list replaces the set, the field's own text stays. */
  const applyText = useCallback(
    (names: string[]) => {
      commitNames(names, { replace: true, leaveQueryText: useGenesStore.getState().queryText })
    },
    [commitNames],
  )

  /** A wildcard in the edited text: the prefix sheet reads it from the field. */
  const prepareEditorPrefix = useCallback(
    (draft: string) => {
      heldText.current = useGenesStore.getState().queryText
      setQueryText(draft)
    },
    [setQueryText],
  )

  const applyPrefix = useCallback(
    (names: string[]) => {
      const next = namesToCommitFromSheet(names, sheet.removed)
      dispatch({ type: "close" })
      if (next.length) {
        commitNames(next)
      } else {
        setQueryText("")
      }
      if (heldText.current) setQueryText(heldText.current)
      heldText.current = ""
    },
    [sheet.removed, commitNames, setQueryText],
  )

  const addSheetNames = useCallback((names: string[]) => {
    dispatch({ type: "add", names })
  }, [])

  const dropSheetNames = useCallback((names: string[]) => {
    dispatch({ type: "drop", names })
  }, [])

  const toggleSheetName = useCallback((name: string, checked: boolean) => {
    if (checked) dispatch({ type: "add", names: [name] })
    else dispatch({ type: "drop", names: [name] })
  }, [])

  const applyExample = useCallback(
    (names: string[]) => {
      const beforePrefix = exactNamesBeforePrefixSheet(names.join(", "))
      if (beforePrefix) {
        const { prefixes } = partitionTokens(names)
        if (beforePrefix.length) {
          commitNames(beforePrefix, {
            replace: true,
            leaveQueryText: prefixes.join(", "),
          })
        } else {
          setQueryText(prefixes.join(", "))
        }
        dispatch({
          type: "open",
          seed: prefixes[0]!.replace(/\*+$/, "").trim(),
        })
        return
      }
      commitNames(uniqueNames(names, MAX_NAMES_GET), { replace: true })
    },
    [commitNames, setQueryText],
  )

  const removeNames = useCallback(
    (names: string[]) => {
      if (!names.length) return
      const drop = new Set(names.map((n) => n.toLowerCase()))
      const next = useGenesStore.getState().queryNames.filter((n) => !drop.has(n.toLowerCase()))
      setQueryNames(next)
      const excluded = useGenesStore.getState().excluded
      const pruned = pruneExcludedToNames(excluded, next)
      if (pruned !== excluded) setExcluded(pruned)
    },
    [setQueryNames, setExcluded],
  )

  const removeName = useCallback(
    (name: string) => {
      removeNames([name])
    },
    [removeNames],
  )

  // The ticks belong to the genes searched: they go with them.
  const clearAll = useCallback(() => {
    clearGeneSet()
    useDataset.getState().clear()
  }, [clearGeneSet])

  const removeZeroHitNames = useCallback(
    (zeroHitNames: string[]) => {
      if (!zeroHitNames.length) return
      removeNames(zeroHitNames)
    },
    [removeNames],
  )

  /**
   * Paste handler: a wildcard opens the prefix sheet (as typing does); otherwise 2+ exact
   * tokens commit immediately.
   */
  const commitPaste = useCallback(
    (pasted: string) => {
      if (pasted.includes("*")) {
        const current = useGenesStore.getState().queryText
        setQueryText(current ? `${current}, ${pasted}` : pasted)
        runSearch()
        return true
      }
      const exact = uniqueNames(
        partitionTokens(tokenizeGeneQuery(pasted)).exact,
        Infinity,
      )
      if (exact.length < 2) return false
      commitNames(exact, { leaveQueryText: useGenesStore.getState().queryText })
      return true
    },
    [commitNames, runSearch, setQueryText],
  )

  return {
    setQueryText,
    queryNames,
    runSearch,
    commitDraft,
    openPrefix,
    cancelPrefix,
    applyPrefix,
    applyText,
    prepareEditorPrefix,
    applyExample,
    removeName,
    removeNames,
    removeZeroHitNames,
    clearAll,
    commitNames,
    commitPaste,
    prefixSheet: {
      open: sheet.open,
      seed: sheet.seed,
      names: sheet.names,
      onToggle: toggleSheetName,
      onIncludeShown: addSheetNames,
      onExcludeShown: dropSheetNames,
    },
  }
}
