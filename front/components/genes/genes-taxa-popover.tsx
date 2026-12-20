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
import { describeNestedExclusion, formatScopeSummary } from "@/lib/genes/gene-set"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { MAX_TAXIDS } from "@/lib/genes/prefix"
import type { SelectedTaxon } from "@/lib/genes/taxa"
import { sameTaxa, scopeBlock } from "@/lib/genes/taxa"
import { buildTaxonIndex } from "@/lib/genes/taxon-index"
import { useFlattenedTreeStore } from "@/lib/stores/flattened-tree"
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
}

export function GenesTaxaPopover({
  includeTaxa,
  excludeTaxa,
  onApply,
  disabled,
  className,
}: GenesTaxaPopoverProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [draftInclude, setDraftInclude] = useState<SelectedTaxon[]>([])
  const [draftExclude, setDraftExclude] = useState<SelectedTaxon[]>([])
  const model = useMemo(() => createTaxonSearchModel(8), [])
  // The scope picker never takes a clade and one inside it on opposite sides: it says why instead.
  const flatNodes = useFlattenedTreeStore((s) => s.flatNodes)
  const index = buildTaxonIndex(flatNodes)
  const parentOf = (taxid: string) => index.get(taxid)?.parentId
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
    if (scopeBlock(taxon, side, draftInclude, draftExclude, parentOf)) return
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
    // Escape and Cancel discard the draft; a click outside applies it (see onPointerDownOutside).
    setOpen(false)
  }

  const changed =
    !sameTaxa(draftInclude, includeTaxa) || !sameTaxa(draftExclude, excludeTaxa)
  // A scope that came in on a link can already clash: it has to be fixed before it is applied.
  const clash = describeNestedExclusion(draftInclude, draftExclude, parentOf)

  const applyDraft = () => {
    setOpen(false)
    if (changed) onApply(draftInclude, draftExclude)
  }

  const scopeLabel = formatScopeSummary(includeTaxa, excludeTaxa)

  // Modal, so the click that closes it does not also open a row of the list behind.
  return (
    <Popover open={open} onOpenChange={handleOpenChange} modal>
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
          <Globe className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 truncate text-foreground">{scopeLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Search scope"
        className="w-[min(24rem,calc(100vw-2rem))] space-y-2 p-3"
        // A clash stays open, with the reason in view; the library would close it unless told not to.
        onPointerDownOutside={(event) => (clash ? event.preventDefault() : applyDraft())}
      >
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Latin name, e.g. Aves"
          aria-label="Search a taxon by its Latin name"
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
            const noInclude = included ? null : scopeBlock(taxon, "include", draftInclude, draftExclude, parentOf)
            const noExclude = excluded ? null : scopeBlock(taxon, "exclude", draftInclude, draftExclude, parentOf)
            const why = noInclude ?? noExclude
            return (
              <div key={taxon.taxid} className="rounded-md px-1 py-1.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm" title={taxon.label}>
                  {taxon.label}
                </span>
                <SideButton side="include" taxon={taxon} on={included} blocked={noInclude} onClick={() => assign(taxon, "include")} />
                <SideButton side="exclude" taxon={taxon} on={excluded} blocked={noExclude} onClick={() => assign(taxon, "exclude")} />
              </div>
              {why ? (
                <p id={`taxon-why-${taxon.taxid}`} className="mt-1 text-xs leading-snug text-amber-700 dark:text-amber-400">
                  {why}
                </p>
              ) : null}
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
        {clash ? (
          <p role="alert" className="text-xs leading-snug text-amber-700 dark:text-amber-400">
            {clash} Nothing would be left: remove one of them.
          </p>
        ) : null}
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
              disabled={!changed || clash != null}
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

/** Include or Exclude for one search result. Blocked: dimmed, and the row says why (`taxon-why-<id>`). */
function SideButton({
  side,
  taxon,
  on,
  blocked,
  onClick,
}: {
  side: "include" | "exclude"
  taxon: SelectedTaxon
  on: boolean
  blocked: string | null
  onClick: () => void
}) {
  const Icon = side === "include" ? Plus : Minus
  const word = side === "include" ? "Include" : "Exclude"
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${word} ${taxon.label}`}
      aria-disabled={blocked != null}
      aria-describedby={blocked ? `taxon-why-${taxon.taxid}` : undefined}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
        blocked && "cursor-not-allowed opacity-40",
        on
          ? side === "include"
            ? "border-primary bg-primary/10 text-primary"
            : "border-destructive bg-destructive/10 text-destructive"
          : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {word}
    </button>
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
