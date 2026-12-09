import type { Metadata } from "next"
import { Suspense } from "react"

import { GenesPageContent } from "@/components/genes/genes-page-content"

export const metadata: Metadata = {
  title: "Genes - Annotrieve",
  description:
    "Explore and download genome annotations that contain a gene set across the eukaryotic taxonomy.",
}

/**
 * Server shell. The content is a client component that reads `useSearchParams`, which
 * (with `output: "export"`) must sit under a Suspense boundary.
 */
export default function GenesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100dvh-4rem)] items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-muted border-t-primary" />
        </div>
      }
    >
      <GenesPageContent />
    </Suspense>
  )
}
