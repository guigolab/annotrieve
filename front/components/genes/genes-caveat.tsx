"use client"

import { useQuery } from "@tanstack/react-query"
import { Info } from "lucide-react"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { getXrefsHealth } from "@/lib/api/xrefs"
import { cn } from "@/lib/utils"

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

/** "Name match": what this page measures, always one click away beside the tabs. */
export function GenesCaveatPill({ className }: { className?: string }) {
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
      <PopoverContent align="end" className="w-80 p-3">
        <CaveatDetails />
      </PopoverContent>
    </Popover>
  )
}
