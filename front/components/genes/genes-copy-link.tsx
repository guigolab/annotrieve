"use client"

import { Link2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"

/** Above this many characters a pasted link is at risk of being cut by chat and mail apps. */
export const LINK_SOFT_LIMIT = 2000

/** The whole page state lives in the URL, so sharing it is one copy. */
export function GenesCopyLink() {
  const copy = async () => {
    try {
      const link = window.location.href
      await navigator.clipboard.writeText(link)
      if (link.length > LINK_SOFT_LIMIT) {
        // Chat and mail apps often cut a link somewhere around here; browsers and the server do not.
        toast.warning("Link copied, but it is long", {
          description: `${link.length.toLocaleString()} characters. Some chat and mail apps cut links over ${LINK_SOFT_LIMIT.toLocaleString()}. Fewer taxa or list filters make it shorter.`,
          duration: 8000,
        })
      } else {
        toast.success("Link copied")
      }
    } catch {
      toast.error("Could not copy the link")
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-9 shrink-0 gap-1.5 px-2.5"
      aria-label="Copy link to this view"
      title="Copy link to this view"
      onClick={() => void copy()}
    >
      <Link2 className="h-4 w-4" aria-hidden />
      <span className="hidden sm:inline">Copy link</span>
    </Button>
  )
}
