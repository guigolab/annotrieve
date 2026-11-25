"use client"

import { SlidersHorizontal } from "lucide-react"

import { bandOpacity } from "@/components/genes-flow/flow-clades"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { ALL_SOURCE_CODES } from "@/lib/genes/filters"
import type { BandScheme } from "@/lib/genes/flow/clades"
import { SOURCE_DEFS, TOGGLE_CHIP_CLASS } from "@/lib/genes/ui"
import type { ThinRank } from "@/lib/hooks/use-genes-flow"
import { cn } from "@/lib/utils"

export interface FlowRefineProps {
  scheme: BandScheme
  termCount: number
  histogram: number[]
  scopeLabel: string
  minBand: number
  onMinBandChange: (band: number) => void
  oneBest: boolean
  onOneBestChange: (on: boolean) => void
  thinRank: ThinRank
  onThinRankChange: (rank: ThinRank) => void
  sources: Set<number>
  sourceCounts: Map<number, number>
  onToggleSource: (code: number) => void
  onReset: () => void
}

const THIN_NONE = "__none__"

/** How many of the four controls differ from their defaults. */
export function refineActiveCount(p: {
  termCount: number
  minBand: number
  oneBest: boolean
  thinRank: ThinRank
  sources: Set<number>
}): number {
  let n = 0
  if (p.termCount > 1 && p.minBand > 0) n += 1
  if (!p.oneBest) n += 1
  if (p.thinRank) n += 1
  if (p.sources.size < ALL_SOURCE_CODES.length) n += 1
  return n
}

function RefineBody(p: FlowRefineProps) {
  const max = Math.max(1, ...p.histogram)
  const active = refineActiveCount(p)
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          Refine
          {active > 0 ? (
            <span className="ml-2 rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-primary">
              {active}
            </span>
          ) : null}
        </h3>
        {active > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={p.onReset}
          >
            Reset
          </Button>
        ) : null}
      </div>

      <div>
        <h4 className="text-sm">
          {p.termCount === 1 ? "Species with the gene" : "Coverage"}
        </h4>
        <p className="pb-2 text-xs text-muted-foreground">
          {p.scopeLabel}
          {p.termCount > 1
            ? ". Click a bar to keep that coverage and above."
            : ""}
        </p>
        <div className="flex gap-1.5">
          {p.histogram.map((v, i) => (
            <button
              key={p.scheme.labels[i]}
              type="button"
              disabled={p.termCount === 1}
              aria-pressed={i === p.minBand && p.minBand > 0}
              onClick={() => p.onMinBandChange(p.minBand === i ? 0 : i)}
              className="group flex min-w-0 flex-1 flex-col items-center gap-1 outline-none disabled:cursor-default"
              title={`${p.scheme.labels[i]}: ${v.toLocaleString()} species`}
            >
              <span className="flex h-16 w-full items-end justify-center">
                <span
                  className="w-3/4 rounded-t-[3px] bg-primary transition-opacity group-focus-visible:ring-2 group-focus-visible:ring-ring"
                  style={{
                    height: `${Math.max(3, (v / max) * 100)}%`,
                    opacity:
                      bandOpacity(i, p.scheme.labels.length) *
                      (i >= p.minBand ? 1 : 0.25),
                  }}
                />
              </span>
              <span className="w-full truncate text-center text-[10px] text-muted-foreground">
                {p.termCount === 1 ? "Has it" : p.scheme.labels[i]}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <label className="flex items-start justify-between gap-3 text-sm">
          <span>
            One annotation per species
            <span className="block text-xs text-muted-foreground">
              The one with the most genes, then the newest.
            </span>
          </span>
          <Switch checked={p.oneBest} onCheckedChange={p.onOneBestChange} />
        </label>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span>
            Thin by taxonomy
            <span className="block text-xs text-muted-foreground">
              Keep one species per group.
            </span>
          </span>
          <Select
            value={p.thinRank ?? THIN_NONE}
            onValueChange={(v) =>
              p.onThinRankChange(v === THIN_NONE ? null : (v as ThinRank))
            }
          >
            <SelectTrigger
              className="h-8 w-32 text-xs"
              aria-label="Thin by taxonomy"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={THIN_NONE}>Off</SelectItem>
              <SelectItem value="genus">1 per genus</SelectItem>
              <SelectItem value="family">1 per family</SelectItem>
              <SelectItem value="order">1 per order</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <p className="pb-1.5 text-sm">Source</p>
          <div role="group" aria-label="Source" className="flex flex-wrap gap-1.5">
            {SOURCE_DEFS.map((source) => {
              const on = p.sources.has(source.code)
              return (
                <button
                  key={source.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => p.onToggleSource(source.code)}
                  className={cn(
                    TOGGLE_CHIP_CLASS,
                    on
                      ? "border-border bg-background text-foreground"
                      : "border-transparent bg-muted/50 text-muted-foreground opacity-60",
                  )}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: source.color }}
                    aria-hidden
                  />
                  {source.label}
                  <span className="tabular-nums text-muted-foreground">
                    {(p.sourceCounts.get(source.code) ?? 0).toLocaleString()}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The refining controls as a side panel (wide screens). */
export function FlowRefine(p: FlowRefineProps) {
  return (
    <aside aria-label="Refine the selection">
      <RefineBody {...p} />
    </aside>
  )
}

/** The same controls behind a button, for narrow screens. */
export function FlowRefineSheet({
  className,
  ...p
}: FlowRefineProps & { className?: string }) {
  const active = refineActiveCount(p)
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("h-8 gap-1.5 text-xs", className)}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Refine
          {active > 0 ? (
            <span className="rounded-full bg-primary/10 px-1.5 text-xs font-semibold tabular-nums text-primary">
              {active}
            </span>
          ) : null}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto px-4 pb-6 pt-4">
        <SheetHeader>
          <SheetTitle className="sr-only">Refine the selection</SheetTitle>
        </SheetHeader>
        <RefineBody {...p} />
      </SheetContent>
    </Sheet>
  )
}
