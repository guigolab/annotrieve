"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Check, Search, SlidersHorizontal, X } from "lucide-react"

import { GeneGlyph } from "@/components/genes/genes-glyph"
import { HowToRead } from "@/components/genes/genes-view-actions"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatBp } from "@/lib/genes/lengths"
import type { KeepPolicy } from "@/lib/genes/annotations-controls"
import type { GenesListFilters } from "@/lib/genes/list-filters"
import { SOURCE_DEFS } from "@/lib/genes/ui"
import { cn } from "@/lib/utils"
import { HIT_AREA_CHIP } from "@/lib/genes/hit-area"

const SHOW_OPTIONS: { id: KeepPolicy; label: string; hint: string }[] = [
  { id: "best", label: "Best per species", hint: "One per species: most of your genes, then reference genome, then newest, then RefSeq, Ensembl, GenBank" },
  { id: "all", label: "All annotations", hint: "Every annotation, several per species when there are several" },
  { id: "latest", label: "Latest per species and source", hint: "The newest annotation of each species in each source" },
]

/** "How to read" for the Annotations tab: the Your genes column and what the list shows. */
function AnnotationsHelp() {
  return (
    <>
      <section className="space-y-1.5">
        <p className="font-medium">Your genes</p>
        <p className="text-muted-foreground">One mark per gene of your set, in the order you typed them.</p>
        <ul className="space-y-1">
          <li className="flex items-center gap-2"><GeneGlyph kind="found" />Found: the annotation has it as a gene symbol</li>
          <li className="flex items-center gap-2"><GeneGlyph kind="alias" />Alias: only found under another name</li>
          <li className="flex items-center gap-2"><GeneGlyph kind="none" />None: not in this annotation</li>
        </ul>
      </section>
      <section className="space-y-1.5">
        <p className="font-medium">The list</p>
        <p className="text-muted-foreground">
          Rows are species; a chip such as +3 more opens that species&apos; other annotations. Tick rows to compare them or get their
          sequences, and open a row for its genes.
        </p>
      </section>
    </>
  )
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
  useEffect(() => {
    setMinDraft(range ? String(range.min / 1000) : "")
    setMaxDraft(range ? String(range.max / 1000) : "")
  }, [range])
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
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {formatBp(lo)} to {formatBp(hi)}; median {formatBp(pct(0.5))}.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.range)}
            className="h-8 rounded-md border border-border px-2 text-xs hover:bg-muted"
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5">
          From
          <Input value={minDraft} onChange={(e) => setMinDraft(e.target.value)} placeholder={String(lo / 1000)} className="h-8 w-20" inputMode="decimal" aria-label="Shortest length in kb" />
        </label>
        <label className="flex items-center gap-1.5">
          to
          <Input value={maxDraft} onChange={(e) => setMaxDraft(e.target.value)} placeholder={String(hi / 1000)} className="h-8 w-20" inputMode="decimal" aria-label="Longest length in kb" />
          kb
        </label>
        <button
          type="button"
          className="h-8 rounded-md border border-border px-2.5 hover:bg-muted"
          onClick={() => onChange(minDraft || maxDraft ? { min, max } : null)}
        >
          Apply · {count.toLocaleString()}
        </button>
      </div>
    </div>
  )
}

/** One applied filter, removable. */
function Chip({ label, title, onRemove }: { label: string; title?: string; onRemove: () => void }) {
  return (
    <span
      className="inline-flex h-8 max-w-[18rem] items-center gap-1 rounded-md bg-primary/10 pl-2.5 text-xs font-medium text-foreground"
      title={title ?? label}
    >
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-r-md text-muted-foreground hover:bg-primary/15 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Remove ${label}`}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  )
}

/** A block of the Filters popover. `onClear` is its "Clear" link, null when nothing is set. */
function Section({ title, onClear, children }: { title: string; onClear: (() => void) | null; children: ReactNode }) {
  return (
    <section className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex h-5 items-center justify-between">
        <p className="text-xs font-medium">{title}</p>
        {onClear ? (
          <button
            type="button"
            onClick={onClear}
            className={cn(HIT_AREA_CHIP, "rounded-sm text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
          >
            Clear
          </button>
        ) : null}
      </div>
      {children}
    </section>
  )
}

interface GenesAnnotationsToolbarProps {
  /** Right-aligned: this tab's Download. */
  download?: ReactNode
  /** Right after the download button (Compare). */
  compare?: ReactNode
  search: string
  onSearchChange: (q: string) => void
  keep: KeepPolicy
  onKeepChange: (k: KeepPolicy) => void
  /** Rows the table shows, and how many it chose them from (they differ with a keep policy). */
  shownCount: number
  candidateCount: number
  /** No results yet: there is no count to show. */
  loading?: boolean
  sources: Set<number>
  sourceCounts: Map<number, number>
  onToggleSource: (code: number) => void
  listFilters: GenesListFilters
  taxonLabel: (taxid: string) => string
  onPatchListFilters: (patch: Partial<GenesListFilters>) => void
  showReset: boolean
  onReset: () => void
  /** One-gene list: every annotation's gene length, for the Length filter; null hides it. */
  lengthValues?: number[] | null
  lengthRange?: LengthRange | null
  onLengthRangeChange?: (range: LengthRange | null) => void
  /** Phone width: the search takes the row's width. */
  narrow?: boolean
  className?: string
}

/**
 * The Annotations toolbar: search, what to show (best per species, all, latest), one Filters
 * button for source and length, and every applied filter as a chip.
 */
export function GenesAnnotationsToolbar({
  download,
  compare,
  search,
  onSearchChange,
  keep,
  onKeepChange,
  shownCount,
  candidateCount,
  loading,
  sources,
  sourceCounts,
  onToggleSource,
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

  const sourcesActive = sources.size < SOURCE_DEFS.length
  const keepActive = keep !== "best"
  // "Show" lives in Filters, so it counts there.
  const facetCount = (keepActive ? 1 : 0) + (sourcesActive ? 1 : 0) + (lengthRange ? 1 : 0)
  const countLabel =
    shownCount < candidateCount
      ? `${shownCount.toLocaleString()} of ${candidateCount.toLocaleString()}`
      : shownCount.toLocaleString()
  const show = SHOW_OPTIONS.find((o) => o.id === keep) ?? SHOW_OPTIONS[0]!
  // Every applied filter as one chip: where the list came from, then the Filters' facets.
  const chips: { key: string; label: string; onRemove: () => void }[] = [
    ...listFilters.includeCells.map((c, i) => ({
      key: `cell:${i}`,
      label: `${taxonLabel(c.taxid)} × ${c.gene}`,
      onRemove: () => onPatchListFilters({ includeCells: listFilters.includeCells.filter((_, j) => j !== i) }),
    })),
    ...listFilters.includeTaxids.map((id) => ({
      key: `taxid:${id}`,
      label: taxonLabel(id),
      onRemove: () => onPatchListFilters({ includeTaxids: listFilters.includeTaxids.filter((t) => t !== id) }),
    })),
    ...listFilters.includeNames.map((name) => ({
      key: `name:${name}`,
      label: name,
      onRemove: () =>
        onPatchListFilters({ includeNames: listFilters.includeNames.filter((n) => n.toLowerCase() !== name.toLowerCase()) }),
    })),
    ...(keepActive ? [{ key: "keep", label: show.label, onRemove: () => onKeepChange("best") }] : []),
    ...(sourcesActive
      ? [
          {
            key: "sources",
            label: SOURCE_DEFS.filter((s) => sources.has(s.code)).map((s) => s.label).join(", ") || "No source",
            onRemove: () => SOURCE_DEFS.forEach((s) => (!sources.has(s.code) ? onToggleSource(s.code) : null)),
          },
        ]
      : []),
    ...(lengthRange && onLengthRangeChange
      ? [{ key: "length", label: `Length ${formatBp(lengthRange.min)}–${formatBp(lengthRange.max)}`, onRemove: () => onLengthRangeChange(null) }]
      : []),
  ]

  // One choice; it says what it means only for the one picked.
  const showOptions = (
    <div role="radiogroup" aria-label="Show" className="-mx-1 space-y-0.5">
      {SHOW_OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === keep}
          onClick={() => onKeepChange(o.id)}
          className="flex w-full items-start gap-2 rounded-sm px-1 py-1.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Check className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", o.id === keep ? "opacity-100" : "opacity-0")} aria-hidden />
          <span>
            <span className="block text-sm">{o.label}</span>
            {o.id === keep ? <span className="block text-xs text-muted-foreground">{o.hint}</span> : null}
          </span>
        </button>
      ))}
    </div>
  )
  const clearSources = sourcesActive ? () => SOURCE_DEFS.forEach((s) => (!sources.has(s.code) ? onToggleSource(s.code) : null)) : null

  const countEl = loading ? null : (
    <span className="shrink-0 text-xs tabular-nums text-muted-foreground" title={`${show.label}: ${countLabel} annotations listed`}>
      {countLabel}
      {/* The noun, where there is room: a bare "3,015 of 4,660" does not say what is counted. */}
      <span className="max-md:sr-only"> annotations</span>
    </span>
  )

  const control = cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    // A plain button; an applied facet shows in its "· N" and its colour.
    "px-2.5 text-[13px]",
    facetCount && "text-primary",
  )

  return (
    <div className={cn("space-y-1.5 py-2", className)}>
      <GenesViewToolbar
        className="py-0"
        trailing={
          <>
            <span className="mr-2 flex">{countEl}</span>
            {download}
            {compare}
          </>
        }
      >
        <div className={cn("relative max-w-full", narrow ? "min-w-0 flex-1 basis-full" : "min-w-40 shrink basis-[250px]")}>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            ref={searchRef}
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Species or assembly"
            title="Press / to search"
            aria-keyshortcuts="/"
            aria-label="Search species, assemblies and accessions"
            className="h-9 pl-9 pr-8 text-sm"
          />
          {searchDraft ? (
            <button
              type="button"
              className="absolute right-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className={control}>
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              Filters{facetCount ? ` · ${facetCount}` : ""}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            aria-label="Filters"
            className="max-h-[min(var(--radix-popover-content-available-height),40rem)] w-[min(25rem,calc(100vw-2rem))] overflow-y-auto p-3"
          >
            <div className="divide-y divide-border/60">
            <Section title="Show" onClear={null}>{showOptions}</Section>
            <Section title="Source" onClear={clearSources}>
              <div className="flex flex-wrap gap-1.5">
                {SOURCE_DEFS.map((s) => {
                  const on = sources.has(s.code)
                  return (
                    <button
                      key={s.code}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onToggleSource(s.code)}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs",
                        on ? "border-border bg-background text-foreground" : "border-dashed border-border text-muted-foreground",
                      )}
                    >
                      <span className={cn("h-2 w-2 rounded-full", !on && "opacity-40")} style={{ backgroundColor: s.color }} aria-hidden />
                      {s.label}
                      <span className="tabular-nums text-muted-foreground">{(sourceCounts.get(s.code) ?? 0).toLocaleString()}</span>
                    </button>
                  )
                })}
              </div>
            </Section>
            {lengthValues && onLengthRangeChange ? (
              <Section title="Gene length" onClear={lengthRange ? () => onLengthRangeChange(null) : null}>
                <LengthFilter values={lengthValues} range={lengthRange} onChange={onLengthRangeChange} />
              </Section>
            ) : null}
            </div>
            <HowToRead className="mt-3 border-t border-border/60 pt-2"><AnnotationsHelp /></HowToRead>
          </PopoverContent>
        </Popover>

        {showReset ? (
          <button
            type="button"
            onClick={onReset}
            className="h-9 shrink-0 px-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Reset
          </button>
        ) : null}
      </GenesViewToolbar>

      {chips.length ? (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Applied filters">
          {chips.map((c) => (
            <Chip key={c.key} label={c.label} onRemove={c.onRemove} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
