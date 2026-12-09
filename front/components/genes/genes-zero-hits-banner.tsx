"use client"

import { AlertTriangle } from "lucide-react"

import { Button } from "@/components/ui/button"

interface GenesZeroHitsBannerProps {
  names: string[]
  onReview: () => void
  onRemove: (names: string[]) => void
}

const SHOWN = 3

/** Genes that matched no annotation, with the two things you can do about it. */
export function GenesZeroHitsBanner({
  names,
  onReview,
  onRemove,
}: GenesZeroHitsBannerProps) {
  const shown = names.slice(0, SHOWN)
  const more = names.length - shown.length
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-1 text-xs"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
      <p className="min-w-0 flex-1 text-muted-foreground">
        <span className="font-medium text-foreground">
          {names.length.toLocaleString()} gene{names.length === 1 ? "" : "s"} not
          found:
        </span>{" "}
        <span className="font-mono">{shown.join(", ")}</span>
        {more > 0 ? ` +${more} more` : ""}
      </p>
      <div className="flex shrink-0 gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={onReview}
        >
          Review
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => onRemove(names)}
        >
          Remove
        </Button>
      </div>
    </div>
  )
}
