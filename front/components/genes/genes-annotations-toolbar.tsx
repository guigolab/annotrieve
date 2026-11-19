"use client"

import { useRef } from "react"
import { X } from "lucide-react"

import {
  GenesFiltersMenu,
  GenesOrganismSearch,
  GenesPinModeToggle,
  useGenesListShortcuts,
} from "@/components/genes/genes-list-controls"
import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { type KeepPolicy } from "@/lib/genes/annotations-controls"
import type { CoverageRange } from "@/lib/genes/coverage"
import { isDefaultCoverageRange } from "@/lib/genes/coverage"
import { ALL_SOURCE_CODES } from "@/lib/genes/filters"
import { SOURCE_DEFS } from "@/lib/genes/ui"
import { cn } from "@/lib/utils"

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
  visibleTotal: number
  showReset: boolean
  onReset: () => void
  className?: string
}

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
  visibleTotal,
  showReset,
  onReset,
  className,
}: GenesAnnotationsToolbarProps) {
  const searchRef = useRef<HTMLInputElement>(null)
  useGenesListShortcuts(searchRef)

  const chips: { key: string; label: string; onRemove: () => void }[] = []
  if (keep !== "all") {
    chips.push({
      key: "keep",
      label: keep === "best" ? "Best match" : "Latest",
      onRemove: () => onKeepChange("all"),
    })
  }
  if (sources.size < ALL_SOURCE_CODES.length) {
    for (const def of SOURCE_DEFS) {
      if (sources.has(def.code)) continue
      chips.push({
        key: `src-${def.code}`,
        label: `No ${def.label}`,
        onRemove: () => onToggleSource(def.code),
      })
    }
  }
  if (coverage != null && !isDefaultCoverageRange(coverage, termCount)) {
    chips.push({
      key: "cov",
      label:
        coverage.min === coverage.max
          ? `Coverage ${coverage.min}/${termCount}`
          : `Coverage ${coverage.min}–${coverage.max}/${termCount}`,
      onRemove: () => onCoverageChange(null),
    })
  }

  return (
    <>
      <GenesViewToolbar className={cn(className)}>
        <GenesOrganismSearch
          value={search}
          onChange={onSearchChange}
          inputRef={searchRef}
        />
        <GenesPinModeToggle />
        <GenesFiltersMenu
          keep={keep}
          onKeepChange={onKeepChange}
          sources={sources}
          sourceCounts={sourceCounts}
          onToggleSource={onToggleSource}
          termCount={termCount}
          coverage={coverage}
          onCoverageChange={onCoverageChange}
          matchedCounts={matchedCounts}
          showReset={showReset}
          onReset={onReset}
        />
      </GenesViewToolbar>
      {chips.length ? (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Active filters"
        >
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Remove filter ${chip.label}`}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-muted/50 px-2 text-xs text-foreground hover:bg-muted"
            >
              {chip.label}
              <X className="h-3 w-3 text-muted-foreground" aria-hidden />
            </button>
          ))}
          {showReset ? (
            <button
              type="button"
              onClick={onReset}
              className="h-6 px-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Reset all
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
