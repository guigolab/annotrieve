"use client"

import type { ReactNode } from "react"
import { ChevronDown } from "lucide-react"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

interface GenesFacetChipProps {
  label: string
  /** What is selected, shown in the chip; null when the facet is not filtering. */
  summary: string | null
  /** Accessible name of the popover. */
  title: string
  children: ReactNode
  className?: string
}

/** A filter chip that opens its chart in a popover; it carries the active selection. */
export function GenesFacetChip({
  label,
  summary,
  title,
  children,
  className,
}: GenesFacetChipProps) {
  const active = summary != null
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-9 max-w-[16rem] items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            active
              ? "border-primary/40 bg-primary/10 text-foreground"
              : "border-border bg-background text-muted-foreground hover:text-foreground",
            className,
          )}
        >
          <span className="shrink-0">{label}</span>
          {active ? (
            <span className="min-w-0 truncate tabular-nums text-primary">
              {summary}
            </span>
          ) : null}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={title}
        className="w-[min(24rem,calc(100vw-2rem))] space-y-2 p-3"
      >
        <p className="text-xs font-medium">{title}</p>
        {children}
      </PopoverContent>
    </Popover>
  )
}
