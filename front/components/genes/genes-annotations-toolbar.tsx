"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Search, SlidersHorizontal, X } from "lucide-react"

import { GenesCoverageHistogram } from "@/components/genes/genes-coverage-popover"
import { GenesFacetChip } from "@/components/genes/genes-facet-chip"
import { GenesFilterChips } from "@/components/genes/genes-filter-chips"
import { GenesReleaseHistogram } from "@/components/genes/genes-release-histogram"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { formatBp } from "@/lib/genes/lengths"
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
  { id: "latest", label: "Latest per species and source" },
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
  /** Right-aligned: this tab's Download. */
  download?: ReactNode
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
  /** One-gene list: every annotation's gene length, for the Length filter; null hides it. */
  lengthValues?: number[] | null
  lengthRange?: LengthRange | null
  onLengthRangeChange?: (range: LengthRange | null) => void
  /** Phone width: search stays, the other filters move behind a Filters button. */
  narrow?: boolean
  className?: string
}

/** Inclusive gene length range in bp. */
export interface LengthRange {
  min: number
  max: number
}

/** Kilobases typed by the user → bp; blank or invalid → null. */
function parseKb(raw: string): number | null {
  const v = Number(raw.replace(",", "."))
  return raw.trim() && Number.isFinite(v) && v >= 0 ? Math.round(v * 1000) : null
}

function LengthFilter({
  values,
  range,
  onChange,
}: {
  values: number[]
  range: LengthRange | null
  onChange: (range: LengthRange | null) => void
}) {
  const sorted = useMemo(() => [...values].sort((a, b) => a - b), [values])
  const lo = sorted[0] ?? 0
  const hi = sorted[sorted.length - 1] ?? 0
  const [minDraft, setMinDraft] = useState(range ? String(range.min / 1000) : "")
  const [maxDraft, setMaxDraft] = useState(range ? String(range.max / 1000) : "")
  const min = parseKb(minDraft) ?? lo
  const max = parseKb(maxDraft) ?? hi
  const count = sorted.filter((v) => v >= min && v <= max).length
  const pct = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))] ?? 0
  const presets: { label: string; range: LengthRange }[] = sorted.length
    ? [
        { label: "Middle half", range: { min: pct(0.25), max: pct(0.75) } },
        { label: "Shortest 5%", range: { min: lo, max: pct(0.05) } },
        { label: "Longest 5%", range: { min: pct(0.95), max: hi } },
      ]
    : []
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {sorted.length.toLocaleString()} annotations, {formatBp(lo)} to {formatBp(hi)}; median {formatBp(pct(0.5))}.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setMinDraft(String(p.range.min / 1000))
              setMaxDraft(String(p.range.max / 1000))
            }}
            className="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5">
          From
          <Input value={minDraft} onChange={(e) => setMinDraft(e.target.value)} placeholder={String(lo / 1000)} className="h-8 w-20" inputMode="decimal" aria-label="Shortest length in kb" />
        </label>
        <label className="flex items-center gap-1.5">
          to
          <Input value={maxDraft} onChange={(e) => setMaxDraft(e.target.value)} placeholder={String(hi / 1000)} className="h-8 w-20" inputMode="decimal" aria-label="Longest length in kb" />
          kb
        </label>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
        <span className="text-xs tabular-nums text-muted-foreground">{count.toLocaleString()} match</span>
        <div className="flex gap-1.5">
          {range ? (
            <button type="button" className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => { setMinDraft(""); setMaxDraft(""); onChange(null) }}>
              Clear
            </button>
          ) : null}
          <button
            type="button"
            className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            onClick={() => onChange(minDraft || maxDraft ? { min, max } : null)}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * One line: search, how many annotations to keep, which sources, and a chip per chart
 * (genes found, release year) that opens the chart in a popover. Chips that come from
 * the overview (clade, gene, cell) get their own line only when present.
 */
export function GenesAnnotationsToolbar({
  download,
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
  lengthValues = null,
  lengthRange = null,
  onLengthRangeChange,
  narrow = false,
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

  const chips = !listFiltersIsEmpty(listFilters) ? (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Active filters">
      <GenesFilterChips
        listFilters={listFilters}
        taxonLabel={taxonLabel}
        onClearTaxids={() => onPatchListFilters({ includeTaxids: [] })}
        onClearNames={() => onPatchListFilters({ includeNames: [] })}
        onClearCells={() => onPatchListFilters({ includeCells: [] })}
        onRemoveTaxid={(id) =>
          onPatchListFilters({
            includeTaxids: listFilters.includeTaxids.filter((t) => t !== id),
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
            includeCells: listFilters.includeCells.filter((_, i) => i !== index),
          })
        }
      />
    </div>
  ) : null

  const searchBox = (
    <div className={cn("relative max-w-full shrink-0", narrow ? "min-w-0 flex-1" : "w-60")}>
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
  )

  const filters = (
    <>
      <GenesSegmentedControl
        label="Annotations to keep"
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
                  : "text-muted-foreground hover:text-foreground",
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
          label="Found"
          title="Filter by how many names of the set each annotation has"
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
        label="Released"
        title="Filter by release year"
        summary={release ? releaseLabel(release) : null}
      >
        <GenesReleaseHistogram
          bins={releaseBins}
          years={release}
          onChange={onReleaseChange}
        />
      </GenesFacetChip>

      {lengthValues && onLengthRangeChange ? (
        <GenesFacetChip
          label="Length"
          title="Filter by the gene's length"
          summary={lengthRange ? `${formatBp(lengthRange.min)}–${formatBp(lengthRange.max)}` : null}
        >
          <LengthFilter values={lengthValues} range={lengthRange} onChange={onLengthRangeChange} />
        </GenesFacetChip>
      ) : null}
    </>
  )

  const activeCount =
    (keep !== "all" ? 1 : 0) +
    (sources.size < SOURCE_DEFS.length ? 1 : 0) +
    (coverageActive ? 1 : 0) +
    (release ? 1 : 0) +
    (lengthRange ? 1 : 0)

  const reset = showReset ? (
    <button
      type="button"
      onClick={onReset}
      className="h-9 shrink-0 px-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
    >
      Reset
    </button>
  ) : null

  return (
    <>
      <GenesViewToolbar className={className}>
        {chips}
        {searchBox}
        {narrow ? (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
                Filters{activeCount ? ` (${activeCount})` : ""}
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-[min(22rem,calc(100vw-2rem))] flex-col items-start gap-2 p-3">
              {filters}
            </PopoverContent>
          </Popover>
        ) : (
          filters
        )}
        <div className="ml-auto flex items-center gap-1">
          {reset}
          {download}
        </div>
      </GenesViewToolbar>
    </>
  )
}
