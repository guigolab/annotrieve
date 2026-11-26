"use client"

import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

interface GenesViewToolbarProps {
  children: ReactNode
  /** Right-aligned: the tab's "How to read" and Download. */
  trailing?: ReactNode
  className?: string
}

/** The one toolbar row every tab draws: its own controls, then help and download on the right. */
export function GenesViewToolbar({
  children,
  trailing,
  className,
}: GenesViewToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 py-2",
        className,
      )}
    >
      {children}
      {trailing ? <div className="ml-auto flex shrink-0 items-center gap-1">{trailing}</div> : null}
    </div>
  )
}
