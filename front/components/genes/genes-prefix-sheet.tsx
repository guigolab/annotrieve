"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { Loader2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  canonicalTaxidCsv,
  searchNames,
  xrefsErrorMessage,
} from "@/lib/api/xrefs"
import type { NameCategory, NameSuggestion, NamesResponse } from "@/lib/api/xrefs-types"
import {
  MAX_NAMES_GET,
  NAME_CATEGORY_ORDER,
  normalizePrefix,
} from "@/lib/genes/prefix"
import { cn } from "@/lib/utils"

/** Stable empty list so `useMemo` deps on `rows` do not churn before data arrives. */
const NO_NAME_ROWS: NameSuggestion[] = []

interface GenesPrefixSheetProps {
  open: boolean
  onClose: () => void
  onApply: (names: string[]) => void
  /** Pending names checked in this sheet session. */
  names: string[]
  /** Already-committed gene set (for cap + "in set" hints). */
  committedNames?: string[]
  includeTaxids: number[]
  excludeTaxids: number[]
  onToggle: (name: string, checked: boolean) => void
  onIncludeShown: (names: string[]) => void
  onExcludeShown: (names: string[]) => void
  /** Seed the prefix input when the sheet opens. */
  initialPrefix?: string
}

export function GenesPrefixSheet({
  open,
  onClose,
  onApply,
  names,
  committedNames = [],
  includeTaxids,
  excludeTaxids,
  onToggle,
  onIncludeShown,
  onExcludeShown,
  initialPrefix = "",
}: GenesPrefixSheetProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState("")
  const [debounced, setDebounced] = useState("")
  const [bucket, setBucket] = useState<NameCategory | "all">("all")

  // Always sync the input when the sheet opens (including clearing a stale
  // draft from a previous prefix session).
  useEffect(() => {
    if (!open) return
    const seed = initialPrefix.replace(/\*$/, "").trim()
    setDraft(seed)
    setDebounced(seed) // a seeded prefix searches at once, without the typing delay
    setBucket("all")
  }, [open, initialPrefix])

  useEffect(() => {
    const id = setTimeout(() => setDebounced(draft.trim()), 400)
    return () => clearTimeout(id)
  }, [draft])

  const normalized = debounced ? normalizePrefix(debounced) : null
  const prefix = normalized && "prefix" in normalized ? normalized.prefix : null
  const localError = normalized && "error" in normalized ? normalized.error : null

  // The server gives the names a page at a time (500, from `offset`); "Show more" follows `next_offset`.
  const query = useInfiniteQuery({
    queryKey: [
      "genes-names",
      prefix,
      canonicalTaxidCsv(includeTaxids) ?? "",
      canonicalTaxidCsv(excludeTaxids) ?? "",
    ],
    enabled: open && Boolean(prefix),
    staleTime: 10 * 60 * 1000,
    initialPageParam: 0,
    getNextPageParam: (last: NamesResponse) => last.next_offset ?? undefined,
    queryFn: ({ signal, pageParam }) =>
      searchNames(
        {
          prefix: prefix!,
          include_taxids: includeTaxids.length ? includeTaxids : null,
          exclude_taxids: excludeTaxids.length ? excludeTaxids : null,
          // Not sent for the first page: a server without paging refuses the parameter.
          offset: pageParam || undefined,
        },
        { signal },
      ),
  })

  // While a new prefix is typing/fetching, do not offer actions on the previous prefix's rows.
  const settled = draft.trim() === debounced && !query.isFetching
  const rows = useMemo(() => query.data?.pages.flatMap((p) => p.results) ?? NO_NAME_ROWS, [query.data])
  const total = query.data?.pages[0]?.total ?? rows.length
  const bucketCounts = useMemo(() => {
    const counts = new Map<NameCategory, number>()
    for (const row of rows) {
      counts.set(row.category, (counts.get(row.category) ?? 0) + 1)
    }
    return counts
  }, [rows])
  const activeBucket =
    bucket !== "all" && (bucketCounts.get(bucket) ?? 0) === 0 ? "all" : bucket
  const visible = useMemo(
    () =>
      activeBucket === "all"
        ? rows
        : rows.filter((row) => row.category === activeBucket),
    [rows, activeBucket],
  )
  const selected = new Set(names.map((n) => n.toLowerCase()))
  const committed = useMemo(
    () => new Set(committedNames.map((n) => n.toLowerCase())),
    [committedNames],
  )
  // Cap against committed + pending so a full set cannot queue more picks.
  const used = new Set([...committed, ...selected])
  const atCap = used.size >= MAX_NAMES_GET
  const room = Math.max(0, MAX_NAMES_GET - used.size)

  const errorMessage =
    (debounced ? localError : null) ?? xrefsErrorMessage(query.error)

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="left"
        hideClose
        className="max-w-md gap-0 p-0 sm:max-w-md"
        onOpenAutoFocus={(e) => {
          // Focus the prefix field (the sheet is a form, not a reading surface).
          e.preventDefault()
          inputRef.current?.focus()
        }}
      >
        <header className="flex items-start gap-2 border-b px-4 py-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-0.5">
            <SheetTitle className="text-sm font-semibold tracking-tight">
              Add by prefix
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Expand a prefix into gene names, then add them to your set.
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={onClose}
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="px-4 py-3 shrink-0 space-y-1.5">
          <Input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Prefix, e.g. seleno"
            className="h-9 rounded-md bg-background"
            id="genes-prefix-input"
            aria-label="Gene name prefix"
          />
          <p className="text-xs text-muted-foreground">
            At least 3 characters.{" "}
            {committedNames.length > 0 ? (
              <>
                Set has{" "}
                <span className="tabular-nums">
                  {committedNames.length.toLocaleString()}
                </span>
                .{" "}
              </>
            ) : null}
            Adding{" "}
            <span className="tabular-nums">
              {names.length.toLocaleString()}
            </span>
            {" · "}
            <span className="tabular-nums">
              {used.size}/{MAX_NAMES_GET}
            </span>{" "}
            total.
          </p>
        </div>

        {draft.trim() && rows.length > 0 && settled && (
          <div className="px-4 pb-3 flex flex-wrap gap-1.5 shrink-0">
            {NAME_CATEGORY_ORDER.map((item) => {
              const count =
                item.id === "all" ? total : bucketCounts.get(item.id) ?? 0
              if (count === 0) return null
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={activeBucket === item.id}
                  onClick={() => setBucket(item.id)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums",
                    activeBucket === item.id
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted/50",
                  )}
                >
                  {item.label} {count.toLocaleString()}
                </button>
              )
            })}
            <button
              type="button"
              className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted/50 disabled:opacity-50"
              disabled={!visible.length || room <= 0}
              onClick={() => {
                const fresh = visible
                  .map((row) => row.name)
                  .filter((n) => !committed.has(n.toLowerCase()))
                onIncludeShown(fresh.slice(0, room))
              }}
            >
              Add shown
            </button>
            <button
              type="button"
              className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted/50 disabled:opacity-50"
              disabled={!visible.length}
              onClick={() => onExcludeShown(visible.map((row) => row.name))}
            >
              Remove shown
            </button>
          </div>
        )}

        {errorMessage && (
          <p className="px-4 pb-2 text-sm text-destructive">{errorMessage}</p>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-4">
          {!draft.trim() && !query.isFetching && (
            <p className="px-2 py-8 text-xs text-muted-foreground text-center">
              Try a prefix like <span className="font-mono">seleno</span> to
              list matching gene names.
            </p>
          )}
          {query.isFetching && !query.isFetchingNextPage && (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Expanding prefix…
            </div>
          )}
          {!query.isFetching && prefix && !errorMessage && !visible.length && !query.hasNextPage && (
            <p className="px-2 py-6 text-xs text-muted-foreground text-center">
              {activeBucket === "all"
                ? "No gene names match this prefix."
                : "No gene names in this group."}
            </p>
          )}
          {visible.map((row) => {
            const id = row.name.toLowerCase()
            const checked = selected.has(id)
            const alreadyInSet = committed.has(id)
            const disabled = !checked && atCap && !alreadyInSet
            return (
              <label
                key={row.name}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50",
                  disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
                )}
              >
                <Checkbox
                  checked={checked || alreadyInSet}
                  disabled={disabled || alreadyInSet}
                  onCheckedChange={(value) =>
                    onToggle(row.name, value === true)
                  }
                />
                <span
                  className="font-mono text-sm truncate flex-1"
                  title={row.name}
                >
                  {row.name}
                </span>
                {alreadyInSet ? (
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">
                    in set
                  </span>
                ) : null}
                <span className="text-xs tabular-nums text-muted-foreground">
                  {row.n_annotations.toLocaleString()}
                </span>
              </label>
            )
          })}
          {rows.length > 0 && rows.length < total ? (
            <div className="flex flex-col items-center gap-1.5 px-2 py-3 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {rows.length.toLocaleString()} of {total.toLocaleString()} names
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                disabled={!query.hasNextPage || query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Show more
              </Button>
            </div>
          ) : null}
        </div>


        <footer className="shrink-0 border-t px-4 py-3 flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-9 flex-1 rounded-md"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="h-9 flex-1 rounded-md font-semibold"
            disabled={!names.length}
            onClick={() => onApply(names)}
          >
            {names.length
              ? `Add ${names.length.toLocaleString()} to gene set`
              : "Add to gene set"}
          </Button>
        </footer>
      </SheetContent>
    </Sheet>
  )
}
