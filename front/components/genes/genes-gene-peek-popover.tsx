"use client"

import { useEffect, useMemo } from "react"

import {
  GenesAnnotationDetail,
  type GenesAnnotationTarget,
} from "@/components/genes/genes-annotation-detail"
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import { cn } from "@/lib/utils"

export interface GenePeekState {
  annotationId: string
  species: string
  source: number
  localId: number | null
  geneName: string
  anchorRect: {
    top: number
    left: number
    width: number
    height: number
  }
}

interface GenesGenePeekPopoverProps {
  peek: GenePeekState | null
  adapter: GenesHitsAdapter | null
  activeNames: string[]
  termCount: number
  onClose: () => void
  onSetGene: (localId: number | null) => void
  /** The pointer is over the card: keep it open. */
  onPointerEnter?: () => void
  /** The pointer left the card: the view may close it shortly. */
  onPointerLeave?: () => void
  className?: string
}

export function GenesGenePeekPopover({
  peek,
  adapter,
  activeNames,
  termCount,
  onClose,
  onSetGene,
  onPointerEnter,
  onPointerLeave,
  className,
}: GenesGenePeekPopoverProps) {
  const open = Boolean(peek)

  const target: GenesAnnotationTarget | null = useMemo(() => {
    if (!peek) return null
    return {
      annotationId: peek.annotationId,
      localId: peek.localId,
      species: peek.species,
      source: peek.source,
    }
  }, [peek])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open, onClose])

  if (!peek || !target) return null

  const { anchorRect } = peek

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      modal={false}
    >
      <PopoverAnchor asChild>
        <div
          aria-hidden
          className="pointer-events-none fixed z-50"
          style={{
            top: anchorRect.top,
            left: anchorRect.left,
            width: Math.max(anchorRect.width, 1),
            height: Math.max(anchorRect.height, 1),
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        // Up and to the right of the tile: the cells below and to the left stay clickable.
        align="end"
        side="right"
        sideOffset={10}
        alignOffset={-4}
        collisionPadding={12}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        className={cn(
          "flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-0 overflow-hidden p-0",
          "max-h-[min(70vh,28rem)]",
          className,
        )}
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          <GenesAnnotationDetail
            adapter={adapter}
            target={target}
            activeNames={activeNames}
            termCount={termCount}
            onToggleGene={onSetGene}
            onClose={onClose}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
