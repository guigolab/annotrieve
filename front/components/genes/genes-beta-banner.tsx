"use client"

import { useState } from "react"
import { X } from "lucide-react"

import { Button } from "@/components/ui/button"

// The same key is read by the script in app/layout.tsx. Bump the "v1" to show the notice again to everyone.
const DISMISSED_KEY = "annotrieve.genes.beta-banner-dismissed-v1"

/** A bottom bar, in the page flow (it never covers the list): the page is in beta. Dismissed for good on this browser. */
export function GenesBetaBanner() {
  // Open in the HTML so there is no jump when the page loads; a script in the layout hides it before paint for people who dismissed it.
  const [open, setOpen] = useState(true)
  if (!open) return null
  const dismiss = () => {
    setOpen(false)
    // Also what the layout script does on load: coming back to this page in the same visit keeps it hidden.
    document.documentElement.dataset.genesBetaDismissed = "1"
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1")
    } catch {
      /* storage blocked: it is gone for this visit */
    }
  }
  return (
    <div role="region" aria-label="Beta notice" className="genes-beta-banner flex shrink-0 items-center gap-3 border-t border-border bg-muted/60 px-3 py-1.5 text-sm lg:px-4">
      <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-wide text-secondary-foreground">
        Beta
      </span>
      <p className="min-w-0 flex-1 text-muted-foreground">
        The Genes page is in beta, so it might change in the future.
      </p>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Dismiss the beta notice" onClick={dismiss}>
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  )
}
