"use client"

import { Search, X } from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { Selection } from "@/lib/genes/flow/clades"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import { useVariableVirtualWindow } from "@/lib/genes/virtual"
import { cn } from "@/lib/utils"

const ROW_H = 52
/** Up to this many genes the strip shows one mark per gene; beyond it, a single bar. */
const STRIP_MAX = 40

interface FlowReviewProps {
  /** Everything the selection lets through, including the unticked rows. */
  items: Selection["items"]
  excluded: Set<string>
  onToggleExclude: (annotationId: string) => void
  onRestoreAll: () => void
  terms: ResolvedTerm[]
  speciesLabel: (taxid: number) => string
  className?: string
}

/** Every annotation the download is made of, with a tick to leave one out. */
export function FlowReview({
  items,
  excluded,
  onToggleExclude,
  onRestoreAll,
  terms,
  speciesLabel,
  className,
}: FlowReviewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState("")

  // Most genes first, so the strongest annotations lead.
  const sorted = useMemo(
    () => [...items].sort((a, b) => b.k - a.k),
    [items],
  )
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sorted
    return sorted.filter(({ row }) =>
      `${speciesLabel(row.taxid)} ${row.assemblyName ?? ""} ${row.annotationId}`
        .toLowerCase()
        .includes(q),
    )
  }, [sorted, query, speciesLabel])

  const getHeight = useCallback(() => ROW_H, [])
  const win = useVariableVirtualWindow(scrollRef, rows.length, getHeight, 8)
  const included = items.length - excluded.size
  const strip = terms.length <= STRIP_MAX

  return (
    <section
      aria-label="Annotations in this download"
      className={cn("flex min-h-0 flex-col", className)}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-3">
        <h2 className="text-sm font-medium tabular-nums">
          {included.toLocaleString()} of {items.length.toLocaleString()}{" "}
          annotations included
        </h2>
        {excluded.size > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={onRestoreAll}
          >
            Restore {excluded.size.toLocaleString()} left out
          </Button>
        ) : null}
        <div className="relative ml-auto w-full max-w-56 sm:w-56">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search organisms…"
            aria-label="Search the annotations in this download"
            className="h-9 pl-9 pr-8 text-sm"
          />
          {query ? (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_7rem_3rem] gap-3 border-b border-border/60 px-3 pb-2 text-xs font-medium text-muted-foreground">
        <span>Organism</span>
        <span>Genes found</span>
        <span className="text-right">Found</span>
      </div>

      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          No annotation matches “{query.trim()}”.
        </p>
      ) : (
        <div
          ref={scrollRef}
          className="min-h-[20rem] flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]"
        >
          <div className="relative" style={{ height: win.totalHeight }}>
            {win.visibleIndexes.map((index) => {
              const { row, k } = rows[index]!
              const off = excluded.has(row.annotationId)
              const matched = new Set(row.matchedTerms)
              const date = formatReleaseDate(row.releaseDate)
              return (
                <div
                  key={row.annotationId}
                  className={cn(
                    "absolute left-0 grid w-full grid-cols-[minmax(0,1fr)_7rem_3rem] items-center gap-3 border-b border-border/40 px-3",
                    off && "opacity-50",
                  )}
                  style={{
                    top: win.offsetForIndex(index),
                    height: ROW_H,
                  }}
                >
                  <label className="flex min-w-0 cursor-pointer items-center gap-2.5">
                    <Checkbox
                      checked={!off}
                      onCheckedChange={() => onToggleExclude(row.annotationId)}
                      aria-label={`Include ${speciesLabel(row.taxid)}${row.assemblyName ? `, ${row.assemblyName}` : ""}`}
                    />
                    <span className="min-w-0 leading-tight">
                      <span
                        className={cn(
                          "block truncate text-sm italic",
                          off && "line-through",
                        )}
                      >
                        {speciesLabel(row.taxid)}
                      </span>
                      <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        <i
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: sourceColor(row.source) }}
                          aria-hidden
                        />
                        {sourceLabel(row.source)}
                        {row.assemblyName ? ` · ${row.assemblyName}` : ""}
                        {date ? ` · ${date}` : ""}
                      </span>
                    </span>
                  </label>
                  {strip ? (
                    <span
                      className="flex flex-wrap gap-0.5"
                      role="img"
                      aria-label={`${k} of ${terms.length} genes found: ${terms
                        .filter((t) => matched.has(t.termIndex))
                        .map((t) => t.name)
                        .join(", ")}`}
                    >
                      {terms.map((t) => (
                        <i
                          key={t.id}
                          title={`${t.name}${matched.has(t.termIndex) ? "" : " (not found)"}`}
                          className={cn(
                            "h-3 w-2 rounded-[2px] border",
                            matched.has(t.termIndex)
                              ? "border-primary bg-primary"
                              : "border-muted-foreground/40",
                          )}
                        />
                      ))}
                    </span>
                  ) : (
                    <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full bg-primary"
                        style={{ width: `${(k / terms.length) * 100}%` }}
                      />
                    </span>
                  )}
                  <span className="text-right text-xs tabular-nums text-muted-foreground">
                    {k}/{terms.length}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
