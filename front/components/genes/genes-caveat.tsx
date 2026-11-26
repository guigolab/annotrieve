"use client"

import { useCallback, useSyncExternalStore } from "react"
import { useQuery } from "@tanstack/react-query"
import { Info, X } from "lucide-react"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { getXrefsHealth } from "@/lib/api/xrefs"
import { usePhone } from "@/lib/hooks/use-media-query"
import { cn } from "@/lib/utils"

const STORAGE_KEY = "annotrieve.genes.caveat-collapsed"
const CHANGE_EVENT = "annotrieve:genes-caveat"

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener("storage", onChange)
  }
}

/**
 * Whether the visitor folded the caveat into its pill. Remembered per browser; a phone
 * starts folded (`defaultCollapsed`).
 */
export function useCaveatCollapsed(defaultCollapsed = false) {
  const collapsed = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        return raw == null ? defaultCollapsed : raw === "1"
      } catch {
        return defaultCollapsed
      }
    },
    () => defaultCollapsed,
  )
  const setCollapsed = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0")
    } catch {
      // Private mode or blocked storage: the choice lasts for this page only.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])
  return { collapsed, setCollapsed }
}

/** Share of the corpus whose GFF carries gene names, from `/health` (newer index builds). */
export function useCorpusCoverage() {
  const query = useQuery({
    queryKey: ["xrefs-health-corpus"],
    queryFn: ({ signal }) => getXrefsHealth({ signal }),
    staleTime: 60 * 60 * 1000,
    retry: false,
  })
  const corpus = query.data?.corpus
  if (!corpus || corpus.n_annotations <= 0) return null
  return {
    total: corpus.n_annotations,
    named: corpus.n_annotations_with_names,
    share: corpus.n_annotations_with_names / corpus.n_annotations,
  }
}

function coverageSentence(coverage: ReturnType<typeof useCorpusCoverage>): string {
  if (!coverage) return "only part of the corpus carries gene names"
  const pct = Math.round(coverage.share * 100)
  return `${pct}% of annotations carry gene names`
}

function CaveatDetails() {
  const coverage = useCorpusCoverage()
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      <p className="font-medium text-foreground">What this page measures</p>
      <p className="text-muted-foreground">
        It looks for the names you typed among the gene symbols and aliases written in
        each GFF file, ignoring case. A match says the file uses that name; it says nothing
        about orthology or function.
      </p>
      <p className="text-muted-foreground">
        A name found only as an alias is drawn hollow and is not counted in
        &ldquo;found&rdquo;.
      </p>
      <p className="text-muted-foreground">
        {coverage
          ? `${coverage.named.toLocaleString()} of ${coverage.total.toLocaleString()} annotations (${Math.round(coverage.share * 100)}%) carry gene names. The others cannot be searched by name, so “not found” never means “absent”.`
          : "Only part of the corpus carries gene names. Annotations without names cannot be searched, so “not found” never means “absent”."}
      </p>
    </div>
  )
}

/** One line under the query: name match, not orthology. Folds into a pill. */
export function GenesCaveatLine({ className }: { className?: string }) {
  const phone = usePhone()
  const { collapsed, setCollapsed } = useCaveatCollapsed(phone)
  const coverage = useCorpusCoverage()
  if (collapsed) return null
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2 text-xs text-muted-foreground",
        className,
      )}
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 items-center gap-1.5 rounded-sm text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              <span className="font-medium text-foreground">
                Name match, not orthology:
              </span>{" "}
              symbols and aliases written in GFF files; {coverageSentence(coverage)}.
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 p-3">
          <CaveatDetails />
        </PopoverContent>
      </Popover>
      <button
        type="button"
        onClick={() => setCollapsed(true)}
        className="ml-auto shrink-0 rounded-sm p-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Fold this note into a pill"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

/** The folded caveat, beside the steps. Opens the same explanation; can unfold it. */
export function GenesCaveatPill({ className }: { className?: string }) {
  const phone = usePhone()
  const { collapsed, setCollapsed } = useCaveatCollapsed(phone)
  if (!collapsed) return null
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-border px-2.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <Info className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">Name match</span>
          <span className="sr-only sm:hidden">Name match, not orthology</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3 p-3">
        <CaveatDetails />
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          Show the note under the search again
        </button>
      </PopoverContent>
    </Popover>
  )
}

