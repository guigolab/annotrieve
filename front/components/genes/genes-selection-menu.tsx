"use client"

import { Check, ChevronDown, Minus, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import { MAX_PINS } from "@/lib/genes/compare-store"
import { cn } from "@/lib/utils"

/** How a gene stands in the selection, over the listed annotations that have it. */
export interface GeneSelectionState {
  state: "all" | "some" | "none"
  /** Listed annotations that have the gene. */
  rows: number
  /** What a click adds, given the room left in the selection. */
  adds: number
}

interface GenesSelectionMenuProps {
  genes: ResolvedTerm[]
  selectionOf: (gene: ResolvedTerm) => GeneSelectionState
  onToggle: (gene: ResolvedTerm) => void
  /** Models already in the selection. */
  pinCount: number
}

/**
 * "Add to Selection": take a gene from every listed annotation that has it (its longest
 * transcript each), or take it back out. One line per gene of the set.
 */
export function GenesSelectionMenu({ genes, selectionOf, onToggle, pinCount }: GenesSelectionMenuProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 gap-1.5 px-2.5">
          <Plus className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">Add to Selection</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(70vh,28rem)] w-80 overflow-y-auto p-1.5">
        <p className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground">
          Take a gene from every listed annotation that has it, longest transcript each. Selection holds{" "}
          {MAX_PINS} models ({pinCount} now). To add one annotation&apos;s gene, open its row.
        </p>
        <ul>
          {genes.map((g) => {
            const sel = selectionOf(g)
            const full = sel.state !== "all" && sel.adds === 0
            return (
              <li key={g.id}>
                <button
                  type="button"
                  disabled={full || sel.rows === 0}
                  onClick={() => onToggle(g)}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-muted disabled:opacity-50"
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border",
                      sel.state === "none" ? "border-border" : "border-primary bg-primary text-primary-foreground",
                    )}
                    aria-hidden
                  >
                    {sel.state === "all" ? <Check className="h-3 w-3" /> : sel.state === "some" ? <Minus className="h-3 w-3" /> : null}
                  </span>
                  <span className="font-mono font-semibold uppercase">{g.name}</span>
                  <span className="ml-auto tabular-nums text-muted-foreground">
                    {sel.state === "all"
                      ? `${sel.rows.toLocaleString()} in Selection · remove`
                      : full
                        ? "Selection is full"
                        : `from ${sel.rows.toLocaleString()} listed${sel.adds < sel.rows ? ` · adds ${sel.adds}` : ""}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
