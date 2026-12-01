"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { GenesCompareView } from "@/components/genes/genes-compare-view"
import { GenesSharedSelectionPrompt, GenesShareSelection, useCaptureSharedSelection } from "@/components/genes/genes-shared-selection"
import { GenesSelectionDownload } from "@/components/genes/genes-selection-download"
import { usePinValidation } from "@/lib/hooks/use-pin-validation"

/** `/genes/compare`: the pinned gene models, with the page's own title and a way back. */
export function GenesComparePageContent() {
  const router = useRouter()
  usePinValidation()
  useCaptureSharedSelection()
  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] max-w-[1400px] flex-col gap-3 px-3 py-3">
      <header className="shrink-0 space-y-1">
        <Link
          href="/genes"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Genes
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">Compare genes</h1>
        <p className="text-sm text-muted-foreground">
          Gene models you pinned from annotations, side by side. Pins stay in this browser.
        </p>
      </header>
      <GenesSharedSelectionPrompt />
      <section
        aria-label="Pinned genes"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background px-3 sm:px-4"
      >
        <GenesCompareView
          className="h-full min-h-0"
          onGoToAnnotations={() => router.push("/genes")}
          download={
            <>
              <GenesShareSelection />
              <GenesSelectionDownload />
            </>
          }
        />
      </section>
    </div>
  )
}
