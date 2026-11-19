"use client"

import { Dna, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { EXAMPLE_GENE_SETS } from "@/lib/genes/ui"

interface GenesV2StartProps {
  queryText: string
  onQueryTextChange: (text: string) => void
  /** Enter: search what was typed (names, or a prefix ending in `*`). */
  onSubmit: () => void
  onPaste: (pasted: string) => boolean
  onExample: (names: string[]) => void
}

/** First screen: one box, a few examples, nothing else. */
export function GenesV2Start({
  queryText,
  onQueryTextChange,
  onSubmit,
  onPaste,
  onExample,
}: GenesV2StartProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl space-y-6 text-center">
        <div className="space-y-2">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Dna className="h-6 w-6" aria-hidden />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Find genes across annotations
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Search by gene symbol or alias. Get where each gene is and download
            its sequences.
          </p>
        </div>

        <form
          role="search"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit()
          }}
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              autoFocus
              value={queryText}
              onChange={(e) => onQueryTextChange(e.target.value)}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text")
                if (onPaste(text)) e.preventDefault()
              }}
              placeholder="TP53, BRCA1 or seleno*"
              aria-label="Gene names"
              autoComplete="off"
              spellCheck={false}
              className="h-12 w-full rounded-md border border-input bg-background pl-10 pr-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <Button type="submit" className="h-12 px-5">
            Search
          </Button>
        </form>

        <div className="space-y-2">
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
      </div>
    </div>
  )
}
