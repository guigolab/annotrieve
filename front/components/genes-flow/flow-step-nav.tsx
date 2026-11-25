"use client"

import { ChevronRight } from "lucide-react"
import type { ReactNode } from "react"

import type { FlowStep } from "@/lib/hooks/use-genes-flow"
import { cn } from "@/lib/utils"

const STEPS: { id: FlowStep; label: string }[] = [
  { id: "ask", label: "Genes" },
  { id: "explore", label: "Choose" },
  { id: "download", label: "Download" },
]

interface FlowStepNavProps {
  step: FlowStep
  /** Steps that can be opened now. */
  enabled: Record<FlowStep, boolean>
  onStepChange: (step: FlowStep) => void
  /** Right-aligned content: the live summary and the next button. */
  trailing?: ReactNode
  className?: string
}

/** Where you are in the flow, with the selection summary and the next step beside it. */
export function FlowStepNav({
  step,
  enabled,
  onStepChange,
  trailing,
  className,
}: FlowStepNavProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1",
        className,
      )}
    >
      <nav aria-label="Steps" className="flex items-center gap-0.5 text-sm">
        {STEPS.map((s, i) => {
          const active = s.id === step
          return (
            <div key={s.id} className="flex items-center gap-0.5">
              {i > 0 ? (
                <ChevronRight
                  className="h-3.5 w-3.5 text-muted-foreground/50"
                  aria-hidden
                />
              ) : null}
              <button
                type="button"
                disabled={!enabled[s.id]}
                aria-current={active ? "step" : undefined}
                onClick={() => onStepChange(s.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2 outline-none transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
                  active
                    ? "font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums",
                    active
                      ? "bg-foreground text-background"
                      : "border border-border",
                  )}
                  aria-hidden
                >
                  {i + 1}
                </span>
                <span className={cn(!active && "max-sm:sr-only")}>
                  {s.label}
                </span>
              </button>
            </div>
          )
        })}
      </nav>
      {trailing ? (
        <div className="hidden min-w-0 items-center gap-3 sm:flex">
          {trailing}
        </div>
      ) : null}
    </div>
  )
}
