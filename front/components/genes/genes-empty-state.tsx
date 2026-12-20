"use client"

import { MAX_NAMES_GET } from "@/lib/genes/prefix"
import { EXAMPLE_GENE_SETS } from "@/lib/genes/ui"

interface GenesEmptyStateProps {
  onExample: (names: string[]) => void
}

export function GenesEmptyState({ onExample }: GenesEmptyStateProps) {
  return (
    <div className="mx-auto w-full max-w-[44rem] px-4 pb-10 pt-12 sm:pt-24">
      <h2 className="text-lg font-semibold">Find the annotations that contain your genes</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Type gene symbols above, or paste a list of up to {MAX_NAMES_GET}. Type the start of a name (seleno) to see the genes
        that match.
      </p>

      <p className="mt-8 text-xs text-muted-foreground" id="genes-examples">
        Try one
      </p>
      <ul className="mt-2" aria-labelledby="genes-examples">
        {EXAMPLE_GENE_SETS.map((example) => {
          const prefix = example.names.some((n) => n.includes("*"))
          return (
            <li key={example.label}>
              <button
                type="button"
                onClick={() => onExample(example.names)}
                className="grid w-full grid-cols-1 items-baseline gap-x-3 gap-y-0.5 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[9rem_16rem_1fr]"
              >
                <span className="text-sm">{example.label}</span>
                <span className="font-mono text-sm">{example.names.join(", ")}</span>
                <span className="text-xs text-muted-foreground">
                  {prefix ? "a prefix: you pick the genes" : `${example.names.length} exact names`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <p className="mt-8 text-xs text-muted-foreground">
        Genes are matched by name, not by orthology. A gene that is not found may exist under another name.
      </p>
    </div>
  )
}
