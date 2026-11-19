"use client"

import { useRef } from "react"
import { Pin } from "lucide-react"

import { GenesAnnotationsView } from "@/components/genes/genes-annotations-view"
import { GenesFilterChips } from "@/components/genes/genes-filter-chips"
import {
  GenesFiltersMenu,
  GenesOrganismSearch,
  GenesPinModeToggle,
  useGenesListShortcuts,
} from "@/components/genes/genes-list-controls"
import { formatGenesStat } from "@/components/genes/genes-stat"
import { FilterChip } from "@/components/annotations/active-filters/filter-chip"
import { Pane, PaneHeader } from "@/components/genes-v2/genes-v2-pane"
import { Button } from "@/components/ui/button"
import { useCompareStore } from "@/lib/genes/compare-store"
import {
  isDefaultCoverageRange,
  namesMatchedChipLabel,
} from "@/lib/genes/coverage"
import { ALL_SOURCE_CODES } from "@/lib/genes/filters"
import { toastUndo } from "@/lib/genes/toast-undo"
import { SOURCE_DEFS } from "@/lib/genes/ui"
import type { GenesExplorer } from "@/lib/hooks/use-genes-explorer"
import { cn } from "@/lib/utils"

const CHIP_COLORS = {
  bg: "bg-card",
  bgHover: "hover:bg-muted/50",
  border: "border-border",
  text: "text-foreground",
}

interface GenesV2ListPaneProps {
  explorer: GenesExplorer
  onGoToCompare: () => void
  onCoverageChange: (range: GenesExplorer["coverage"]) => void
  className?: string
}

/** Pinned genes: how many, and the way to Compare. Lives in the header, not in a floating tray. */
function PinsAction({ onGoToCompare }: { onGoToCompare: () => void }) {
  const pins = useCompareStore((s) => s.pins)
  const clearPins = useCompareStore((s) => s.clearPins)
  const setPins = useCompareStore((s) => s.setPins)
  if (!pins.length) return null

  const onClear = () => {
    const snapshot = [...useCompareStore.getState().pins]
    if (!snapshot.length) return
    clearPins()
    toastUndo(
      `Cleared ${snapshot.length} pin${snapshot.length === 1 ? "" : "s"} · Undo`,
      () => setPins(snapshot),
    )
  }

  return (
    <div
      role="group"
      aria-label="Pinned genes"
      className="flex shrink-0 items-center gap-1"
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 text-xs"
        onClick={onClear}
      >
        Clear
      </Button>
      <Button
        type="button"
        size="sm"
        className="h-8 gap-1.5 text-xs"
        onClick={onGoToCompare}
      >
        <Pin className="h-3.5 w-3.5 fill-current" aria-hidden />
        Compare {pins.length.toLocaleString()}
      </Button>
    </div>
  )
}

/** Right pane: the annotations of the selected taxon. */
export function GenesV2ListPane({
  explorer,
  onGoToCompare,
  onCoverageChange,
  className,
}: GenesV2ListPaneProps) {
  const searchRef = useRef<HTMLInputElement>(null)
  useGenesListShortcuts(searchRef)

  const {
    listFilters,
    patchListFilters,
    taxonIndex,
    termCount,
    sources,
    coverage,
    keep,
  } = explorer
  const taxid =
    listFilters.includeTaxids.length === 1
      ? listFilters.includeTaxids[0]!
      : null
  const taxonLabel = (id: string) => taxonIndex.get(id)?.scientific_name ?? id
  const title =
    listFilters.includeTaxids.length > 1
      ? `${listFilters.includeTaxids.length} taxa`
      : taxid
        ? taxonLabel(taxid)
        : "All annotations"

  const sourceChip =
    sources.size < ALL_SOURCE_CODES.length
      ? SOURCE_DEFS.filter((s) => sources.has(s.code))
          .map((s) => s.label)
          .join(", ") || "none"
      : null
  const coverageChip =
    coverage != null && !isDefaultCoverageRange(coverage, termCount)
      ? namesMatchedChipLabel(coverage, termCount)
      : null

  return (
    <Pane label="Annotations" className={cn(className)}>
      <GenesAnnotationsView
        className="min-h-0 flex-1"
        adapter={explorer.adapter}
        filter={explorer.filter}
        hasExcludedNames={explorer.excluded.size > 0}
        taxonIndex={taxonIndex}
        listFilters={listFilters}
        onPatchListFilters={patchListFilters}
        pipeline={explorer.annotationsPipeline}
        overviewTotal={explorer.overviewAnnotationTotal}
        activeTerms={explorer.adapterTerms}
        activeNames={explorer.active}
        sources={sources}
        sourceCounts={explorer.sourceCounts}
        onToggleSource={explorer.toggleSource}
        coverage={coverage}
        onCoverageChange={onCoverageChange}
        matchedCounts={explorer.coverageData.matchedCounts}
        termCount={termCount}
        keep={keep}
        onKeepChange={explorer.setKeep}
        sort={explorer.sort}
        sortDir={explorer.sortDir}
        onSortChange={explorer.setSort}
        search={explorer.search}
        onSearchChange={explorer.setSearch}
        onReset={explorer.resetViewFilters}
        drawer={explorer.drawer}
        onOpenDrawer={explorer.openDrawer}
        onSetDrawerGene={explorer.setDrawerGene}
        onCloseDrawer={explorer.closeDrawer}
        onGoToCompare={onGoToCompare}
        loading={explorer.isLoading}
        renderToolbar={({ showReset, visibleTotal, visibleSpecies }) => (
          <>
            <PaneHeader
              title={title}
              subtitle={formatGenesStat(visibleTotal, visibleSpecies, {
                speciesLabel: "organisms",
                ofTotal:
                  explorer.overviewAnnotationTotal > visibleTotal &&
                  keep === "all"
                    ? explorer.overviewAnnotationTotal
                    : undefined,
              })}
              onClearTitle={
                listFilters.includeTaxids.length
                  ? () => patchListFilters({ includeTaxids: [] })
                  : undefined
              }
              action={<PinsAction onGoToCompare={onGoToCompare} />}
              controls={
                <>
                  <GenesOrganismSearch
                    value={explorer.search}
                    onChange={explorer.setSearch}
                    inputRef={searchRef}
                  />
                  <GenesPinModeToggle />
                  <GenesFiltersMenu
                    keep={keep}
                    onKeepChange={explorer.setKeep}
                    sources={sources}
                    sourceCounts={explorer.sourceCounts}
                    onToggleSource={explorer.toggleSource}
                    termCount={termCount}
                    coverage={coverage}
                    onCoverageChange={onCoverageChange}
                    matchedCounts={explorer.coverageData.matchedCounts}
                    showReset={showReset}
                    onReset={explorer.resetViewFilters}
                  />
                </>
              }
            />
            {sourceChip ||
            coverageChip ||
            keep !== "all" ||
            listFilters.includeNames.length ||
            listFilters.includeCells.length ? (
              <div
                className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-2 sm:px-4"
                role="group"
                aria-label="Active filters"
              >
                {sourceChip ? (
                  <FilterChip
                    label={`Sources: ${sourceChip}`}
                    value="sources"
                    colorScheme={CHIP_COLORS}
                    onRemove={() => {
                      for (const code of ALL_SOURCE_CODES) {
                        if (!sources.has(code)) explorer.toggleSource(code)
                      }
                    }}
                  />
                ) : null}
                {coverageChip ? (
                  <FilterChip
                    label={coverageChip}
                    value="coverage"
                    colorScheme={CHIP_COLORS}
                    onRemove={() => onCoverageChange(null)}
                  />
                ) : null}
                {keep !== "all" ? (
                  <FilterChip
                    label={
                      keep === "best" ? "Keep: Best match" : "Keep: Latest"
                    }
                    value="keep"
                    colorScheme={CHIP_COLORS}
                    onRemove={() => explorer.setKeep("all")}
                  />
                ) : null}
                <GenesFilterChips
                  className="px-0"
                  omit={["taxids"]}
                  listFilters={listFilters}
                  taxonLabel={taxonLabel}
                  onClearTaxids={() => patchListFilters({ includeTaxids: [] })}
                  onClearNames={() => patchListFilters({ includeNames: [] })}
                  onClearCells={() => patchListFilters({ includeCells: [] })}
                  onRemoveName={(name) =>
                    patchListFilters({
                      includeNames: listFilters.includeNames.filter(
                        (n) => n.toLowerCase() !== name.toLowerCase(),
                      ),
                    })
                  }
                  onRemoveCell={(index) =>
                    patchListFilters({
                      includeCells: listFilters.includeCells.filter(
                        (_, i) => i !== index,
                      ),
                    })
                  }
                />
              </div>
            ) : null}
          </>
        )}
      />
    </Pane>
  )
}
