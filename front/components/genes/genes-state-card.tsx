"use client"

import type { ReactNode } from "react"

import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface GenesStateCardProps {
  icon: ReactNode
  title: string
  hint?: ReactNode
  /** Optional call to action (a Button). */
  action?: ReactNode
  className?: string
}

/** The one empty-state look used by every step: icon, title, one hint, one action. */
export function GenesStateCard({
  icon,
  title,
  hint,
  action,
  className,
}: GenesStateCardProps) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col items-center justify-center p-6",
        className,
      )}
    >
      <Card className="w-full max-w-sm border-2 border-dashed p-8 text-center">
        <div className="mx-auto mb-3 flex justify-center text-muted-foreground/50 [&>svg]:h-10 [&>svg]:w-10">
          {icon}
        </div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        {hint ? (
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        ) : null}
        {action ? <div className="mt-4">{action}</div> : null}
      </Card>
    </div>
  )
}
