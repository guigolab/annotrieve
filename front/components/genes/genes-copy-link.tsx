"use client"

import { Link2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"

/** The whole page state lives in the URL, so sharing it is one copy. */
export function GenesCopyLink() {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success("Link copied")
    } catch {
      toast.error("Could not copy the link")
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-9 w-9 shrink-0"
      aria-label="Copy link to this view"
      title="Copy link to this view"
      onClick={() => void copy()}
    >
      <Link2 className="h-4 w-4" />
    </Button>
  )
}
