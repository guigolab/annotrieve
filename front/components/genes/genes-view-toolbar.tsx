"use client"

import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

interface GenesViewToolbarProps {
  children: ReactNode
  className?: string
}

/** Slim single-row toolbar wrapper shared by Genes views. */
export function GenesViewToolbar({
  children,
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
    </div>
  )
}
