"use client"

import { ChevronRight, Info } from "lucide-react"
import type { ReactNode } from "react"

import {
  FlowRankSelect,
  type GenesRankOption,
} from "@/components/genes-flow/flow-rank-select"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { BandScheme } from "@/lib/genes/flow/clades"
import type { FlowLens } from "@/lib/genes/flow/url"
import type { CladeRow, CladeSort } from "@/lib/hooks/use-genes-flow"
import { cn } from "@/lib/utils"

/** What a coverage band means, in words: "all 3 genes", "2 of 3", "40–60% of the genes". */
export function bandWords(label: string, i: number, n: number, termCount: number): string {
  if (termCount === 1) return "the gene"
  if (termCount <= 5) return i === n - 1 ? `all ${termCount} genes` : `${i + 1} of ${termCount}`
  return `${label} of the genes`
}

/** Segment opacity for band `i` of `n`: light for little coverage, solid for full. */
export function bandOpacity(i: number, n: number): number {
  if (n <= 1) return 1
  return 0.45 + (0.55 * i) / (n - 1)
}

interface FlowCladesProps {
  rows: CladeRow[]
  scheme: BandScheme
  termCount: number
  selected: Set<string>
  expanded: Set<string>
  minBand: number
  sort: CladeSort
  onSortChange: (sort: CladeSort) => void
  onToggleSelect: (id: string) => void
  onToggleExpand: (id: string) => void
  onSelectAll: () => void
  onClear: () => void
  viewRank: string | null
  rankOptions: GenesRankOption[]
  hideAutoRank: boolean
  rankSelectDisabled: boolean
  rankSelectDisabledReason: string | null
  onViewRankChange: (rank: string | null) => void
  loading?: boolean
  /** Extra controls at the end of the toolbar (the Refine button on narrow screens). */
  toolbarEnd?: ReactNode
  lens?: FlowLens
  onLensChange?: (lens: FlowLens) => void
  /** The per-gene matrix, shown in place of the bars when `lens` is "gene". */
  matrix?: ReactNode
}

export function FlowClades({
  rows,
  scheme,
  termCount,
  selected,
  expanded,
  minBand,
  sort,
  onSortChange,
  onToggleSelect,
  onToggleExpand,
  onSelectAll,
  onClear,
  viewRank,
  rankOptions,
  hideAutoRank,
  rankSelectDisabled,
  rankSelectDisabledReason,
  onViewRankChange,
  loading,
  toolbarEnd,
  lens = "bars",
  onLensChange,
  matrix,
}: FlowCladesProps) {
  // Bars are scaled within their own level so children stay readable next to a huge parent.
  const maxByDepth = new Map<number, number>()
  for (const r of rows) {
    maxByDepth.set(
      r.depth,
      Math.max(maxByDepth.get(r.depth) ?? 0, r.stat.species),
    )
  }

  const gene = lens === "gene" && Boolean(matrix)

  return (
    <section aria-label="Clades" className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-3">
        <div className="flex items-center gap-1.5">
          <span className="text-sm text-muted-foreground">Group by</span>
          <FlowRankSelect
            viewRank={viewRank}
            options={rankOptions}
            hideAuto={hideAutoRank}
            disabled={rankSelectDisabled}
            disabledReason={rankSelectDisabledReason}
            onViewRankChange={onViewRankChange}
            triggerClassName="h-8 w-auto gap-1.5 border-transparent bg-transparent px-2 text-sm font-medium hover:bg-muted/60"
          />
        </div>
        {onLensChange && termCount >= 2 ? (
          <GenesSegmentedControl
            label="View"
            value={lens}
            size="sm"
            onChange={onLensChange}
            options={[
              { id: "bars", label: "Completeness" },
              { id: "gene", label: "Per gene" },
            ]}
          />
        ) : null}
        {gene ? null : (
        <GenesSegmentedControl
          label="Sort clades"
          value={sort}
          size="sm"
          onChange={onSortChange}
          options={[
            { id: "complete", label: "Most complete" },
            { id: "size", label: "Largest" },
            { id: "name", label: "A–Z" },
          ]}
        />
        )}
        <div className="ml-auto flex items-center gap-1">
          {toolbarEnd}
          {selected.size ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={onClear}
            >
              Clear {selected.size}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={onSelectAll}
            >
              Select all
            </Button>
          )}
        </div>
      </div>

      {gene ? (
        loading ? null : matrix
      ) : (
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 text-xs text-muted-foreground"
        aria-label="Bar legend"
      >
        <span>Species that have</span>
        {scheme.labels.map((label, i) => (
          <span key={label} className="inline-flex items-center gap-1">
            <i
              className="h-2.5 w-2.5 rounded-sm bg-primary"
              style={{ opacity: bandOpacity(i, scheme.labels.length) }}
              aria-hidden
            />
            {bandWords(label, i, scheme.labels.length, termCount)}
          </span>
        ))}
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="How to read the bars"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-1.5 text-xs">
            <p>
              Bar length is the number of species, scaled within each level.
              The colours split those species by how much of your gene set they
              carry.
            </p>
            <p className="text-muted-foreground">
              The number on the right is species
              {termCount > 1 ? " and the average share of the gene set they hold" : ""}.
              Tick a clade to select it, use the arrow to open it.
            </p>
          </PopoverContent>
        </Popover>
      </div>
      )}

      {gene ? null : loading ? (
        <div className="space-y-2" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-9 animate-pulse rounded-md bg-muted/50" />
          ))}
        </div>
      ) : (
        <div role="tree" aria-label="Clades with their species">
          {rows.map((r) => {
            const on = selected.has(r.node.id)
            const open = expanded.has(r.node.id)
            const hasKids = r.node.children.length > 0
            const max = maxByDepth.get(r.depth) || 1
            const width = Math.max(2, (r.stat.species / max) * 100)
            const floor = Math.min(minBand, scheme.labels.length - 1)
            return (
              <div
                key={r.node.id}
                role="treeitem"
                aria-selected={on}
                aria-expanded={hasKids ? open : undefined}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-md px-1.5 py-1 transition-colors sm:grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)_6.5rem]",
                  on ? "bg-primary/10" : "hover:bg-muted/50",
                )}
              >
                <div
                  className="flex min-w-0 items-center gap-0.5"
                  style={{ paddingLeft: r.depth * 18 }}
                >
                  {hasKids ? (
                    <button
                      type="button"
                      aria-label={`${open ? "Collapse" : "Expand"} ${r.node.label}`}
                      onClick={() => onToggleExpand(r.node.id)}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <ChevronRight
                        className={cn(
                          "h-4 w-4 transition-transform",
                          open && "rotate-90",
                        )}
                      />
                    </button>
                  ) : (
                    <span className="h-6 w-6 shrink-0" aria-hidden />
                  )}
                  <Checkbox
                    checked={on}
                    onCheckedChange={() => onToggleSelect(r.node.id)}
                    aria-label={`Select ${r.node.label}`}
                    className="mx-1.5 shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => onToggleSelect(r.node.id)}
                    className="min-w-0 truncate rounded px-1 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title={`${r.node.label}${r.node.rank ? ` (${r.node.rank})` : ""}`}
                  >
                    <span className={cn(on && "font-medium")}>
                      {r.node.label}
                    </span>
                    {r.node.rank ? (
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {r.node.rank}
                      </span>
                    ) : null}
                  </button>
                </div>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden
                  onClick={() => onToggleSelect(r.node.id)}
                  className="flex h-4 min-w-0 items-center max-sm:order-last max-sm:col-span-2"
                >
                  <span
                    className="flex h-4 overflow-hidden rounded-[3px]"
                    style={{ width: `${width}%` }}
                  >
                    {r.stat.bands.map((v, i) => (
                      <i
                        key={i}
                        title={`${termCount === 1 ? "Has the gene" : scheme.labels[i]}: ${v.toLocaleString()} species`}
                        className="block h-full bg-primary"
                        style={{
                          width: `${(v / r.stat.species) * 100}%`,
                          opacity:
                            bandOpacity(i, scheme.labels.length) *
                            (i >= floor ? 1 : 0.25),
                        }}
                      />
                    ))}
                  </span>
                </button>

                <span className="text-right text-xs tabular-nums text-muted-foreground">
                  {r.stat.species.toLocaleString()}
                  {termCount > 1 ? ` · ${Math.round(r.share * 100)}%` : ""}
                </span>
              </div>
            )
          })}
          {!rows.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No clade carries these genes under the current filters.
            </p>
          ) : null}
        </div>
      )}
    </section>
  )
}
