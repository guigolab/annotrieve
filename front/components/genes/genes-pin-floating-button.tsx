"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Pin } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useCompareStore } from "@/lib/genes/compare-store"

/**
 * Bottom-right, where the favorites button sits elsewhere in the app: always visible, with the
 * number of pinned genes. It opens the compare page.
 */
export function GenesPinFloatingButton() {
  const router = useRouter()
  const count = useCompareStore((s) => s.pins.length)
  const [mounted, setMounted] = useState(false)
  // The count comes from localStorage: show it only after mount to avoid a hydration mismatch.
  useEffect(() => setMounted(true), [])

  return (
    <Button
      size="lg"
      variant="accent"
      onClick={() => router.push("/genes/compare")}
      className="fixed bottom-6 right-6 z-40 h-14 w-14 rounded-full shadow-lg transition-all hover:shadow-xl"
      title="Compare pinned genes"
      aria-label={mounted && count > 0 ? `Compare pinned genes (${count} pinned)` : "Compare pinned genes"}
    >
      <div className="relative">
        <Pin className="h-6 w-6" aria-hidden />
        {mounted && count > 0 ? (
          <span className="absolute -right-5 -top-5 flex h-5 min-w-5 items-center justify-center rounded-full bg-secondary px-1 text-xs font-bold tabular-nums text-secondary-foreground">
            {count}
          </span>
        ) : null}
      </div>
    </Button>
  )
}
