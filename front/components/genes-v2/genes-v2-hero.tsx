"use client"

import { Dna } from "lucide-react"

import { Button } from "@/components/ui/button"
import { EXAMPLE_GENE_SETS } from "@/lib/genes/ui"

/** Title above the search bar on the first screen. */
export function GenesV2Hero() {
  return (
    <div className="space-y-2 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Dna className="h-6 w-6" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Find genes across annotations
      </h1>
      <p className="text-sm text-muted-foreground sm:text-base">
        Search by gene symbol or alias. See where each gene is and download its
        sequences.
      </p>
    </div>
  )
}

/** Example gene sets under the search bar on the first screen. */
export function GenesV2Examples({
  onExample,
}: {
  onExample: (names: string[]) => void
}) {
  return (
    <div className="space-y-2 text-center">
      <p className="text-xs text-muted-foreground">
        Separate names with commas or paste a list. End with{" "}
        <span className="font-mono">*</span> for a family.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {EXAMPLE_GENE_SETS.map((example) => (
          <Button
            key={example.label}
            type="button"
            variant="outline"
            size="sm"
            className="h-9 rounded-md text-xs"
            onClick={() => onExample(example.names)}
          >
            {example.label}
          </Button>
        ))}
      </div>
    </div>
  )
}
