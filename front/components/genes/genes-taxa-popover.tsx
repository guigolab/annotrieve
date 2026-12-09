"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown, Globe, Minus, Plus } from "lucide-react"

import { FilterChip } from "@/components/annotations/active-filters/filter-chip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { formatScopeSummary } from "@/lib/genes/gene-set"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { MAX_TAXIDS } from "@/lib/genes/prefix"
import type { SelectedTaxon } from "@/lib/genes/taxa"
import { sameTaxa } from "@/lib/genes/taxa"
import { createTaxonSearchModel } from "@/lib/search-models"
import { cn } from "@/lib/utils"

export type { SelectedTaxon }

const NO_TAXA: SelectedTaxon[] = []

export const TAXON_CHIP_COLORS = {
  bg: "bg-card/70",
  bgHover: "hover:bg-card",
  border: "border-border/70",
  text: "text-foreground",
}

export function IncludeTaxonIcon({ className }: { className?: string }) {
  return <Plus className={cn("h-3.5 w-3.5 text-primary", className)} aria-hidden />
}

export function ExcludeTaxonIcon({ className }: { className?: string }) {
  return <Minus className={cn("h-3.5 w-3.5 text-destructive", className)} aria-hidden />
}

interface GenesTaxaPopoverProps {
  includeTaxa: SelectedTaxon[]
  excludeTaxa: SelectedTaxon[]
  onApply: (includeTaxa: SelectedTaxon[], excludeTaxa: SelectedTaxon[]) => void
  disabled?: boolean
  className?: string
  /** A muted word before the scope ("Search in"); replaces the globe icon. */
  label?: string
}

export function GenesTaxaPopover({
  includeTaxa,
  excludeTaxa,
  onApply,
  disabled,
  className,
  label,
}: GenesTaxaPopoverProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [draftInclude, setDraftInclude] = useState<SelectedTaxon[]>([])
  const [draftExclude, setDraftExclude] = useState<SelectedTaxon[]>([])
  const model = useMemo(() => createTaxonSearchModel(8), [])
  const debounced = useDebouncedValue(query.trim(), 250)

  const search = useQuery({
    queryKey: ["genes-taxon-search", debounced],
    enabled: open && debounced.length >= 2,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<SelectedTaxon[]> => {
      const items = await model.fetchResults(debounced, model.limit ?? 8)
      return (items ?? []).map((item) => ({
        taxid: Number(model.getId(item)),
        label: model.getTitle(item) || String(model.getId(item)),
      }))
    },
  })
  const searchActive = open && debounced.length >= 2
  const results = searchActive ? (search.data ?? NO_TAXA) : NO_TAXA
  const searching = searchActive && search.isFetching
  const failed = searchActive && search.isError

  const assign = (taxon: SelectedTaxon, side: "include" | "exclude") => {
    if (!Number.isFinite(taxon.taxid)) return
    const inInclude = draftInclude.some((item) => item.taxid === taxon.taxid)
    const inExclude = draftExclude.some((item) => item.taxid === taxon.taxid)
    const without = (list: SelectedTaxon[]) =>
      list.filter((item) => item.taxid !== taxon.taxid)
    if (side === "include") {
      if (inInclude) return setDraftInclude(without(draftInclude))
      if (draftInclude.length >= MAX_TAXIDS) return
      setDraftExclude(without(draftExclude))
      setDraftInclude([...draftInclude, taxon])
      return
    }
    if (inExclude) return setDraftExclude(without(draftExclude))
    if (draftExclude.length >= MAX_TAXIDS) return
    setDraftInclude(without(draftInclude))
    setDraftExclude([...draftExclude, taxon])
  }

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setDraftInclude([...includeTaxa])
      setDraftExclude([...excludeTaxa])
      setQuery("")
      setOpen(true)
      return
    }
    // Closing without Apply (Escape, outside click, Cancel) discards the draft.
    setOpen(false)
  }

  const changed =
    !sameTaxa(draftInclude, includeTaxa) || !sameTaxa(draftExclude, excludeTaxa)

  const applyDraft = () => {
    setOpen(false)
    if (changed) onApply(draftInclude, draftExclude)
  }

  const scopeLabel = formatScopeSummary(includeTaxa, excludeTaxa)

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-8 max-w-[14rem] shrink-0 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground outline-none transition-colors",
            "hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50",
            className,
          )}
          disabled={disabled}
          title={`Scope: ${scopeLabel}`}
          aria-label={`Scope: ${scopeLabel}`}
        >
          {label ? (
            <span className="shrink-0">{label}</span>
          ) : (
            <Globe className="h-4 w-4 shrink-0" aria-hidden />
          )}
          <span className="min-w-0 truncate text-foreground">{scopeLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(24rem,calc(100vw-2rem))] space-y-2 p-3"
      >
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search a taxon (2+ letters)"
          className="h-9"
        />
        <div className="max-h-48 overflow-y-auto">
          {searching && (
            <p className="px-1 py-2 text-sm text-muted-foreground">Searching…</p>
          )}
          {!searching && failed && (
            <p className="px-1 py-2 text-sm text-destructive" role="alert">
              Taxon search is unavailable. Check your connection and try again.
            </p>
          )}
          {!searching && !failed && query.trim().length === 1 && (
            <p className="px-1 py-2 text-sm text-muted-foreground">
              Type at least 2 letters.
            </p>
          )}
          {!searching && !failed && debounced.length >= 2 && results.length === 0 && (
            <p className="px-1 py-2 text-sm text-muted-foreground">No taxa found.</p>
          )}
          {results.map((taxon) => {
            const included = draftInclude.some((item) => item.taxid === taxon.taxid)
            const excluded = draftExclude.some((item) => item.taxid === taxon.taxid)
            return (
              <div
                key={taxon.taxid}
                className="flex items-center gap-2 rounded-md px-1 py-1.5"
              >
                <span className="min-w-0 flex-1 truncate text-sm" title={taxon.label}>
                  {taxon.label}
                </span>
                <button
                  type="button"
                  aria-pressed={included}
                  aria-label={`Include ${taxon.label}`}
                  onClick={() => assign(taxon, "include")}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
                    included
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Plus className="h-3 w-3" aria-hidden />
                  Include
                </button>
                <button
                  type="button"
                  aria-pressed={excluded}
                  aria-label={`Exclude ${taxon.label}`}
                  onClick={() => assign(taxon, "exclude")}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
                    excluded
                      ? "border-destructive bg-destructive/10 text-destructive"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Minus className="h-3 w-3" aria-hidden />
                  Exclude
                </button>
              </div>
            )
          })}
        </div>
        <DraftList
          title="Include"
          side="include"
          taxa={draftInclude}
          onRemove={(taxid) =>
            setDraftInclude(draftInclude.filter((item) => item.taxid !== taxid))
          }
        />
        <DraftList
          title="Exclude"
          side="exclude"
          taxa={draftExclude}
          onRemove={(taxid) =>
            setDraftExclude(draftExclude.filter((item) => item.taxid !== taxid))
          }
        />
        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            disabled={!draftInclude.length && !draftExclude.length}
            onClick={() => {
              setDraftInclude([])
              setDraftExclude([])
            }}
          >
            Clear scope
          </Button>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8"
              disabled={!changed}
              onClick={applyDraft}
            >
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function DraftList({
  title,
  side,
  taxa,
  onRemove,
}: {
  title: string
  side: "include" | "exclude"
  taxa: SelectedTaxon[]
  onRemove: (taxid: number) => void
}) {
  const Icon = side === "include" ? IncludeTaxonIcon : ExcludeTaxonIcon
  if (taxa.length === 0) return null
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon />
        {title}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {taxa.map((taxon) => (
          <FilterChip
            key={taxon.taxid}
            label={taxon.label}
            value={String(taxon.taxid)}
            icon={<Icon />}
            colorScheme={TAXON_CHIP_COLORS}
            onRemove={() => onRemove(taxon.taxid)}
          />
        ))}
      </div>
    </div>
  )
}
