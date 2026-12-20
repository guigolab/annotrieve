"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Link2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useGenesNotice } from "@/lib/genes/notice"

/** Copies the address bar: the page keeps it as the link to what is on screen (see use-genes-url-sync). */
export function GenesCopyLink() {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      useGenesNotice.getState().dismiss()
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      useGenesNotice.getState().notify("Could not copy the link. Copy it from the address bar.")
    }
  }

  return (
    <Button type="button" size="sm" variant="outline" className="h-10 shrink-0 gap-1.5 px-3" onClick={copy} title="Copy a link to this search, its filters and the ticked annotations">
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Link2 className="h-3.5 w-3.5" aria-hidden />}
      <span className="max-sm:sr-only">{copied ? "Link copied" : "Copy link"}</span>
      <span className="sr-only" role="status" aria-live="polite">{copied ? "Link copied" : ""}</span>
    </Button>
  )
}
