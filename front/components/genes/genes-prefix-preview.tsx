"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { canonicalTaxidCsv, searchNames, XrefsApiError } from "@/lib/api/xrefs"
import { isPrefixTerm } from "@/lib/genes/tokenize"

interface GenesPrefixPreviewProps {
  /** The token being typed, for example `seleno*`. */
  token: string
  includeTaxids: number[]
  excludeTaxids: number[]
  alreadyInSet: boolean
  onKeep: (prefix: string) => void
  onPick: () => void
}

/**
 * Shown under the add-genes field while a prefix is typed: what it expands to, and the two ways
 * to use it. Nothing is added until the user chooses.
 */
export function GenesPrefixPreview({
  token,
  includeTaxids,
  excludeTaxids,
  alreadyInSet,
  onKeep,
  onPick,
}: GenesPrefixPreviewProps) {
  const valid = isPrefixTerm(token)
  const stem = token.replace(/\*+$/, "").trim().toLowerCase()
  const [debounced, setDebounced] = useState(stem)

  useEffect(() => {
    const id = setTimeout(() => setDebounced(stem), 250)
    return () => clearTimeout(id)
  }, [stem])

  const query = useQuery({
    queryKey: [
      "genes-prefix-preview",
      debounced,
      canonicalTaxidCsv(includeTaxids) ?? "",
      canonicalTaxidCsv(excludeTaxids) ?? "",
    ],
    enabled: valid && debounced.length >= 3,
    staleTime: 10 * 60 * 1000,
    queryFn: ({ signal }) =>
      searchNames(
        {
          prefix: debounced,
          include_taxids: includeTaxids.length ? includeTaxids : null,
          exclude_taxids: excludeTaxids.length ? excludeTaxids : null,
        },
        { signal },
      ),
  })

  const results = query.data?.results ?? []
  const error =
    query.error instanceof XrefsApiError
      ? query.error.detail?.message ?? query.error.message
      : query.error
        ? String((query.error as Error).message)
        : null

  return (
    <div
      role="status"
      className="absolute left-0 right-0 top-full z-30 mt-1 rounded-md border bg-popover p-3 text-sm shadow-md"
    >
      {!valid ? (
        <p className="text-xs text-muted-foreground">
          A prefix needs at least 3 characters before the <code>*</code>, for example{" "}
          <span className="font-mono">seleno*</span>.
        </p>
      ) : query.isFetching ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Looking up {stem}*…
        </p>
      ) : error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : results.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No gene names start with <span className="font-mono">{stem}</span>.
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs">
            <span className="font-mono font-semibold">{stem}*</span> expands to{" "}
            <span className="tabular-nums font-medium">
              {results.length.toLocaleString()}
            </span>{" "}
            name{results.length === 1 ? "" : "s"}:{" "}
            <span className="font-mono text-muted-foreground">
              {results
                .slice(0, 6)
                .map((r) => r.name)
                .join(", ")}
              {results.length > 6 ? ` +${results.length - 6}` : ""}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              className="h-8"
              disabled={alreadyInSet}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onKeep(stem)}
            >
              {alreadyInSet ? "Already in set" : `Keep as one term (Enter)`}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onPick}
            >
              Pick names…
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
