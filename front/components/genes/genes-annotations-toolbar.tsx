"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Search, X } from "lucide-react"

import { GenesCoverageHistogram } from "@/components/genes/genes-coverage-popover"
import { GenesFacetChip } from "@/components/genes/genes-facet-chip"
import { GenesFilterChips } from "@/components/genes/genes-filter-chips"
import { GenesReleaseHistogram } from "@/components/genes/genes-release-histogram"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { Input } from "@/components/ui/input"
import { type KeepPolicy } from "@/lib/genes/annotations-controls"
import type { CoverageRange } from "@/lib/genes/coverage"
import { isDefaultCoverageRange } from "@/lib/genes/coverage"
import {
  listFiltersIsEmpty,
  type GenesListFilters,
} from "@/lib/genes/list-filters"
import {
  releaseLabel,
  type ReleaseBin,
  type ReleaseYears,
} from "@/lib/genes/release"
import { SOURCE_DEFS } from "@/lib/genes/ui"
import { cn } from "@/lib/utils"

const KEEP_OPTIONS: { id: KeepPolicy; label: string }[] = [
  { id: "all", label: "All" },
  { id: "best", label: "Best per species" },
  { id: "latest", label: "Latest per species" },
]

/** `2–4`, or `1, 3–4` for a multi-select. */
function coverageLabel(range: CoverageRange): string {
  const parts = range.segments?.length
    ? range.segments
    : [{ min: range.min, max: range.max }]
  return parts
    .map((s) => (s.min === s.max ? String(s.min) : `${s.min}–${s.max}`))
    .join(", ")
}

interface GenesAnnotationsToolbarProps {
  search: string
  onSearchChange: (q: string) => void
  keep: KeepPolicy
  onKeepChange: (k: KeepPolicy) => void
  sources: Set<number>
  sourceCounts: Map<number, number>
  onToggleSource: (code: number) => void
  termCount: number
  coverage: CoverageRange | null
  onCoverageChange: (range: CoverageRange | null) => void
  matchedCounts: number[]
  release: ReleaseYears | null
  onReleaseChange: (years: ReleaseYears | null) => void
  releaseBins: ReleaseBin[]
  listFilters: GenesListFilters
  taxonLabel: (taxid: string) => string
  onPatchListFilters: (patch: Partial<GenesListFilters>) => void
  showReset: boolean
  onReset: () => void
  /** The view's Download menu, last on the row. */
  trailing?: ReactNode
  className?: string
}

/**
 * One line: search, how many annotations to keep, which sources, and a chip per chart
 * (genes found, release year) that opens the chart in a popover. Chips that come from
 * the overview (clade, gene, cell) get their own line only when present.
 */
export function GenesAnnotationsToolbar({
  search,
  onSearchChange,
  keep,
  onKeepChange,
  sources,
  sourceCounts,
  onToggleSource,
  termCount,
  coverage,
  onCoverageChange,
  matchedCounts,
  release,
  onReleaseChange,
  releaseBins,
  listFilters,
  taxonLabel,
  onPatchListFilters,
  showReset,
  onReset,
  trailing,
  className,
}: GenesAnnotationsToolbarProps) {
  const searchRef = useRef<HTMLInputElement>(null)
  const [searchDraft, setSearchDraft] = useState(search)

  useEffect(() => {
    setSearchDraft(search)
  }, [search])

  useEffect(() => {
    if (searchDraft === search) return
    const t = window.setTimeout(() => onSearchChange(searchDraft), 150)
    return () => window.clearTimeout(t)
  }, [searchDraft, search, onSearchChange])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const coverageActive =
    coverage != null && !isDefaultCoverageRange(coverage, termCount)

  return (
    <>
      <GenesViewToolbar className={className}>
        <div className="relative w-64 max-w-full shrink-0">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            ref={searchRef}
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search organism, assembly…  ( / )"
            aria-label="Search organisms, assemblies and accessions"
            className="h-9 pl-9 pr-8 text-sm"
          />
          {searchDraft ? (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              onClick={() => {
                setSearchDraft("")
                onSearchChange("")
              }}
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <GenesSegmentedControl
          label="Annotations to show"
          value={keep}
          onChange={onKeepChange}
          options={KEEP_OPTIONS}
        />

        <div
          role="group"
          aria-label="Source"
          className="inline-flex h-9 items-center rounded-md border border-border bg-muted/40 p-0.5"
        >
          {SOURCE_DEFS.map((source) => {
            const on = sources.has(source.code)
            const count = sourceCounts.get(source.code) ?? 0
            return (
              <button
                key={source.code}
                type="button"
                aria-pressed={on}
                title={`${source.label} · ${count.toLocaleString()} annotations`}
                onClick={() => onToggleSource(source.code)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  on
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground/70 hover:text-foreground",
                )}
              >
                <span
                  className={cn("h-2 w-2 shrink-0 rounded-full", !on && "opacity-40")}
                  style={{ backgroundColor: source.color }}
                  aria-hidden
                />
                {source.label}
              </button>
            )
          })}
        </div>

        {termCount >= 2 ? (
          <GenesFacetChip
            label="Genes found"
            title="Filter by number of genes found"
            summary={coverageActive ? coverageLabel(coverage!) : null}
          >
            <GenesCoverageHistogram
              matchedCounts={matchedCounts}
              termCount={termCount}
              range={coverage}
              onChange={onCoverageChange}
            />
          </GenesFacetChip>
        ) : null}

        <GenesFacetChip
          label="Release year"
          title="Filter by release year"
          summary={release ? releaseLabel(release) : null}
        >
          <GenesReleaseHistogram
            bins={releaseBins}
            years={release}
            onChange={onReleaseChange}
          />
        </GenesFacetChip>

        <div className="ml-auto flex items-center gap-2">
          {showReset ? (
            <button
              type="button"
              onClick={onReset}
              className="h-9 px-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Reset all
            </button>
          ) : null}
          {trailing}
        </div>
      </GenesViewToolbar>

      {!listFiltersIsEmpty(listFilters) ? (
        <div
          className="flex flex-wrap items-center gap-1.5 pb-3"
          role="group"
          aria-label="Active filters"
        >
          <GenesFilterChips
            listFilters={listFilters}
            taxonLabel={taxonLabel}
            onClearTaxids={() => onPatchListFilters({ includeTaxids: [] })}
            onClearNames={() => onPatchListFilters({ includeNames: [] })}
            onClearCells={() => onPatchListFilters({ includeCells: [] })}
            onRemoveTaxid={(id) =>
              onPatchListFilters({
                includeTaxids: listFilters.includeTaxids.filter(
                  (t) => t !== id,
                ),
              })
            }
            onRemoveName={(name) =>
              onPatchListFilters({
                includeNames: listFilters.includeNames.filter(
                  (n) => n.toLowerCase() !== name.toLowerCase(),
                ),
              })
            }
            onRemoveCell={(index) =>
              onPatchListFilters({
                includeCells: listFilters.includeCells.filter(
                  (_, i) => i !== index,
                ),
              })
            }
          />
        </div>
      ) : null}
    </>
  )
}
