"use client"

import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { EXAMPLE_GENE_SETS } from "@/lib/genes/ui"

interface FlowHeroProps {
  /** The query bar, shown here instead of the header while this is on screen. */
  queryBar: ReactNode
  hasGenes: boolean
  onExample: (names: string[]) => void
  onContinue: () => void
}

/** The first step: one question, one box, a few ways in. */
export function FlowHero({
  queryBar,
  hasGenes,
  onExample,
  onContinue,
}: FlowHeroProps) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-1 py-12 sm:py-20">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Find genes across eukaryotes
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
          See which clades carry a gene set, then download their sequences
          without fetching any assembly.
        </p>
      </div>
      {queryBar}
      <p className="text-center text-sm text-muted-foreground">
        Type a name, or a prefix ending in <span className="font-mono">*</span>{" "}
        for a whole family, then press Enter.
      </p>
      <div className="flex flex-wrap items-baseline justify-center gap-x-4 gap-y-1 text-sm">
        <span className="text-muted-foreground">Try</span>
        {EXAMPLE_GENE_SETS.map((example) => (
          <button
            key={example.label}
            type="button"
            onClick={() => onExample(example.names)}
            className="rounded px-1 text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {example.label}
            <span className="ml-1.5 font-mono text-xs text-muted-foreground">
              {example.names.join(", ")}
            </span>
          </button>
        ))}
      </div>
      {hasGenes ? (
        <div className="flex justify-center">
          <Button type="button" className="h-9" onClick={onContinue}>
            Choose clades
          </Button>
        </div>
      ) : null}
    </div>
  )
}
