"use client"

import { AlertTriangle } from "lucide-react"

import { Button } from "@/components/ui/button"

interface GenesZeroHitsBannerProps {
  /** Names that are in no annotation at all. */
  notFound: string[]
  /** Names that exist, but not inside the taxon scope. */
  outOfScope: string[]
  /** "in Fungi", "outside Mammalia". */
  where: string | null
  /** Why a scope leaves nothing, when one included clade sits inside an excluded one. */
  hint?: string | null
  onReview: () => void
  onRemove: (names: string[]) => void
  onSearchAll: () => void
}

const SHOWN = 3

function Names({ names }: { names: string[] }) {
  const more = names.length - SHOWN
  return (
    <>
      <span className="font-mono">{names.slice(0, SHOWN).join(", ")}</span>
      {more > 0 ? ` +${more} more` : ""}
    </>
  )
}

/** Genes with no annotations in the results, with what you can do about each kind. */
export function GenesZeroHitsBanner({
  notFound,
  outOfScope,
  where,
  hint = null,
  onReview,
  onRemove,
  onSearchAll,
}: GenesZeroHitsBannerProps) {
  if (!notFound.length && !outOfScope.length) return null
  return (
    // One line for both kinds, each action right after what it acts on.
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-1 text-xs"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
      {notFound.length ? (
        <span className="flex flex-wrap items-center gap-x-1">
          <span className="font-medium">
            {notFound.length.toLocaleString()} gene{notFound.length === 1 ? "" : "s"} not found:
          </span>
          <span className="text-muted-foreground">
            <Names names={notFound} />
          </span>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onReview}>
            Review
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onRemove(notFound)}>
            Remove
          </Button>
        </span>
      ) : null}
      {outOfScope.length ? (
        <span className="flex flex-wrap items-center gap-x-1">
          <span className="font-medium">
            No <Names names={outOfScope} /> {where}
          </span>
          {hint ? <span className="text-muted-foreground">{hint}</span> : null}
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onSearchAll}>
            Search all eukaryotes
          </Button>
        </span>
      ) : null}
    </div>
  )
}
