"use client"

import { useEffect, useState, type RefObject } from "react"
import { useQuery } from "@tanstack/react-query"
import { Check, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  canonicalTaxidCsv,
  searchNames,
  xrefsErrorMessage,
} from "@/lib/api/xrefs"
import { MAX_NAMES_GET } from "@/lib/genes/prefix"
import { isPrefixTerm } from "@/lib/genes/tokenize"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { cn } from "@/lib/utils"

/** Names listed in the suggestion list; the rest are one "Browse and pick" away. */
const SHOWN = 5

interface GenesPrefixPreviewProps {
  /** The token being typed: a prefix (`seleno*`) or the first letters of a name (`brc`). */
  token: string
  /** The add-genes input: the arrow keys and Enter are read from it. */
  inputRef: RefObject<HTMLInputElement | null>
  /** Names already in the gene set: shown ticked. */
  added: readonly string[]
  /** Add one name and leave the list open, to pick another. */
  onAddOne: (name: string) => void
  /** Close the list and clear what was typed. */
  onDone: () => void
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Open the prefix sheet to pick exact names. */
  onPick: () => void
  /** Add exact names to the gene set (one suggestion, or all of them). */
  onAdd: (names: string[]) => void
}

/**
 * Shown under the add-genes field while a prefix is typed: the names it would match, each one
 * click away from the gene set. "Add all" takes every name; "Browse and pick…" (or Enter) opens
 * the prefix sheet to choose. Nothing is added before one of those.
 */
export function GenesPrefixPreview({
  token,
  inputRef,
  added,
  onAddOne,
  onDone,
  includeTaxids,
  excludeTaxids,
  onPick,
  onAdd,
}: GenesPrefixPreviewProps) {
  const valid = isPrefixTerm(token.includes("*") ? token : `${token}*`)
  const stem = token.replace(/\*+$/, "").trim().toLowerCase()
  const debounced = useDebouncedValue(stem, 250)

  const query = useQuery({
    queryKey: [
      "genes-prefix-preview",
      debounced,
      canonicalTaxidCsv(includeTaxids) ?? "",
      canonicalTaxidCsv(excludeTaxids) ?? "",
    ],
    enabled: valid && debounced.length >= 3,
    staleTime: 10 * 60 * 1000,
    queryFn: ({ signal }) =>
      searchNames(
        {
          prefix: debounced,
          include_taxids: includeTaxids.length ? includeTaxids : null,
          exclude_taxids: excludeTaxids.length ? excludeTaxids : null,
        },
        { signal },
      ),
  })

  const results = query.data?.results ?? []
  // `results` is one page (500); the response counts all the names under the prefix.
  const total = query.data?.total ?? results.length
  const error = xrefsErrorMessage(query.error)
  const addable = results.length > 0 && total <= MAX_NAMES_GET
  const inSet = new Set(added.map((n) => n.toLowerCase()))

  // -1: nothing highlighted, so Enter still adds the text as typed.
  const [active, setActive] = useState(-1)
  useEffect(() => setActive(-1), [stem])
  const listed = query.isFetching || error ? 0 : Math.min(SHOWN, results.length)
  useEffect(() => {
    const input = inputRef.current
    if (!input || !listed) return
    // On the input itself, so it runs before the field's own Enter.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        setActive((i) => (e.key === "ArrowDown" ? (i + 1) % listed : (i <= 0 ? listed : i) - 1))
      } else if (e.key === "Enter" && active >= 0 && active < listed) {
        e.preventDefault()
        e.stopPropagation()
        onAddOne(results[active]!.name)
      }
    }
    input.addEventListener("keydown", onKey)
    return () => input.removeEventListener("keydown", onKey)
  }, [inputRef, listed, active, results, onAddOne])

  return (
    <div
      role="status"
      className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border bg-popover text-sm shadow-md"
    >
      {!valid ? (
        <p className="p-3 text-xs text-muted-foreground">
          A prefix needs at least 3 characters before the <code>*</code>, for example{" "}
          <span className="font-mono">seleno*</span>.
        </p>
      ) : query.isFetching ? (
        <p className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Looking up {stem}*…
        </p>
      ) : error ? (
        <p className="p-3 text-xs text-destructive">{error}</p>
      ) : results.length === 0 ? (
        <p className="p-3 text-xs text-muted-foreground">
          No gene names start with <span className="font-mono">{stem}</span>.
        </p>
      ) : (
        <div>
          <p className="border-b border-border px-3 py-2 text-xs text-muted-foreground">
            <span className="tabular-nums font-medium text-foreground">
              {total.toLocaleString()}
            </span>{" "}
            gene name{total === 1 ? "" : "s"} start with{" "}
            <span className="font-mono text-foreground">{stem}</span>
          </p>
          <ul role="listbox" aria-label="Gene names" aria-multiselectable>
            {results.slice(0, SHOWN).map((r, i) => (
              <li key={r.name} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={inSet.has(r.name.toLowerCase())}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
                    i === active && "bg-muted ring-1 ring-inset ring-ring",
                  )}
                  title={inSet.has(r.name.toLowerCase()) ? `${r.name} is in the gene set` : `Add ${r.name} to the gene set`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onAddOne(r.name)}
                >
                  <span className="flex items-center gap-1.5 font-mono font-medium uppercase">
                    {r.name}
                    {inSet.has(r.name.toLowerCase()) ? <Check className="h-3.5 w-3.5 text-primary" aria-hidden /> : null}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {r.n_annotations.toLocaleString()} annotation
                    {r.n_annotations === 1 ? "" : "s"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {total > SHOWN ? (
            <p className="px-3 pb-1.5 text-xs text-muted-foreground">
              and {(total - SHOWN).toLocaleString()} more
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
            {addable ? (
              <Button
                type="button"
                size="sm"
                className="h-8"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onAdd(results.map((r) => r.name))}
              >
                Add all {total.toLocaleString()}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              title="Choose exact names in the prefix sheet (Enter)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onPick}
            >
              Browse and pick…
            </Button>
            <Button type="button" size="sm" variant="ghost" className="ml-auto h-8" onMouseDown={(e) => e.preventDefault()} onClick={onDone}>
              Done
            </Button>
            {!addable ? (
              <span className="text-xs text-muted-foreground">
                More than {MAX_NAMES_GET} names: pick the ones you want.
              </span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
