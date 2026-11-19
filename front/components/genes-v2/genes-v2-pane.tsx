"use client"

import type { ReactNode } from "react"
import { X } from "lucide-react"

import { GenesViewToolbar } from "@/components/genes/genes-view-toolbar"
import { cn } from "@/lib/utils"

interface PaneProps {
  label: string
  className?: string
  style?: React.CSSProperties
  children: ReactNode
}

/** One card of the results screen; the overview and the list are both panes. */
export function Pane({ label, className, style, children }: PaneProps) {
  return (
    <section
      aria-label={label}
      style={style}
      className={cn(
        "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card",
        className,
      )}
    >
      {children}
    </section>
  )
}

interface PaneHeaderProps {
  title: ReactNode
  /** One quiet line under the title: the counts. */
  subtitle?: ReactNode
  /** Clears what the title says (for example the selected clade). */
  onClearTitle?: () => void
  /** Right side of the title row. */
  action?: ReactNode
  /** Second row: the controls of this pane. */
  controls?: ReactNode
}

/**
 * The same two-row header for every pane: what you are looking at (and how much of it), then
 * the controls that act on it.
 */
export function PaneHeader({
  title,
  subtitle,
  onClearTitle,
  action,
  controls,
}: PaneHeaderProps) {
  return (
    <>
      <div className="flex min-h-12 items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-sm font-semibold text-foreground">
              {title}
            </h2>
            {onClearTitle ? (
              <button
                type="button"
                onClick={onClearTitle}
                aria-label="Show all"
                title="Show all"
                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
          {subtitle ? (
            <p
              className="truncate text-xs tabular-nums text-muted-foreground"
              aria-live="polite"
            >
              {subtitle}
            </p>
          ) : null}
        </div>
        {action}
      </div>
      {controls ? <GenesViewToolbar>{controls}</GenesViewToolbar> : null}
    </>
  )
}
