"use client"

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react"

import {
  type ReleaseBin,
  type ReleaseYears,
} from "@/lib/genes/release"
import { cn } from "@/lib/utils"

interface GenesReleaseHistogramProps {
  bins: ReleaseBin[]
  years: ReleaseYears | null
  onChange: (years: ReleaseYears | null) => void
  className?: string
}

/**
 * Annotations per release year. Click bars to toggle years (any combination);
 * drag across bars to add a run of years. Same gestures as the genes-found chart.
 */
export function GenesReleaseHistogram({
  bins,
  years,
  onChange,
  className,
}: GenesReleaseHistogramProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const [focus, setFocus] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  const selected = new Set(years ?? [])
  const max = bins.reduce((m, b) => Math.max(m, b.count), 0)

  const indexAt = (clientX: number): number => {
    const el = ref.current
    if (!el || !bins.length) return 0
    const rect = el.getBoundingClientRect()
    const t = (clientX - rect.left) / Math.max(1, rect.width)
    return Math.max(0, Math.min(bins.length - 1, Math.floor(t * bins.length)))
  }

  const commit = (next: Set<number>) => {
    // Selecting every year is the same as no filter.
    if (!next.size || next.size === bins.length) {
      onChange(null)
      return
    }
    onChange([...next].sort((a, b) => a - b))
  }

  const toggle = (i: number) => {
    const next = new Set(selected)
    const y = bins[i]!.year
    if (next.has(y)) next.delete(y)
    else next.add(y)
    commit(next)
  }

  const addRun = (a: number, b: number) => {
    const next = new Set(selected)
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(bins[i]!.year)
    commit(next)
  }

  const onPointerDown = (e: PointerEvent) => {
    if (!bins.length) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const i = indexAt(e.clientX)
    setDrag({ from: i, to: i })
  }
  const onPointerMove = (e: PointerEvent) => {
    const i = indexAt(e.clientX)
    setHover(i)
    if (drag && i !== drag.to) setDrag({ from: drag.from, to: i })
  }
  const onPointerUp = () => {
    if (!drag) return
    if (drag.from === drag.to) toggle(drag.from)
    else addRun(drag.from, drag.to)
    setDrag(null)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!bins.length) return
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault()
      setFocus((i) =>
        Math.max(0, Math.min(bins.length - 1, i + (e.key === "ArrowRight" ? 1 : -1))),
      )
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      toggle(focus)
    } else if (e.key === "Escape" && years) {
      e.stopPropagation()
      onChange(null)
    }
  }

  if (!bins.length) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        No release dates in this list.
      </p>
    )
  }

  const preview = new Set(selected)
  if (drag) {
    for (let i = Math.min(drag.from, drag.to); i <= Math.max(drag.from, drag.to); i++) {
      preview.add(bins[i]!.year)
    }
  }
  const anySelected = preview.size > 0
  const tip = bins[hover ?? focus]
  const first = bins[0]!.year
  const last = bins[bins.length - 1]!.year

  return (
    <div className={cn("space-y-1.5", className)}>
      <div
        ref={ref}
        role="listbox"
        aria-multiselectable
        aria-label="Filter annotations by release year"
        tabIndex={0}
        className="flex h-20 touch-none select-none items-end gap-px focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKeyDown}
      >
        {bins.map((bin) => {
          const on = preview.has(bin.year)
          return (
            <div
              key={bin.year}
              role="option"
              aria-selected={on}
              aria-label={`${bin.year}: ${bin.count.toLocaleString()} annotations`}
              className="flex h-full min-w-[3px] flex-1 items-end"
            >
              <span
                className={cn(
                  "w-full rounded-t-sm",
                  on
                    ? "bg-primary"
                    : anySelected
                      ? "bg-muted-foreground/20"
                      : "bg-muted-foreground/45",
                )}
                style={{
                  height: `${max > 0 ? Math.max((bin.count / max) * 100, bin.count > 0 ? 6 : 0) : 0}%`,
                }}
              />
            </div>
          )
        })}
      </div>
      <p className="flex items-baseline justify-between gap-3 text-xs tabular-nums text-muted-foreground">
        <span className="min-w-0 truncate">
          {tip
            ? `${tip.year} · ${tip.count.toLocaleString()} ${tip.count === 1 ? "annotation" : "annotations"}`
            : "Click bars to multi-select; drag to add a range."}
        </span>
        <span className="shrink-0">
          {first}…{last}
        </span>
      </p>
    </div>
  )
}
