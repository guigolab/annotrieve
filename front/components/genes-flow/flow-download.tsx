"use client"

import { ArrowLeft, ListChecks } from "lucide-react"
import { useState, type ReactNode } from "react"

import { FlowOutput } from "@/components/genes-flow/flow-output"
import { FlowReview } from "@/components/genes-flow/flow-review"
import { GenesSegmentedControl } from "@/components/genes/genes-segmented-control"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { SizeLevel } from "@/lib/genes/flow/clades"
import type { TranscriptPreset } from "@/lib/api/xrefs-types"
import type { Selection } from "@/lib/genes/flow/clades"

interface FlowDownloadProps {
  /** Items before unticking, and the ids that remain after it. */
  baseItems: Selection["items"]
  annotationIds: string[]
  excluded: Set<string>
  onToggleExclude: (annotationId: string) => void
  onRestoreAll: () => void
  terms: ResolvedTerm[]
  speciesLabel: (taxid: number) => string
  names: string[]
  includeTaxids: number[]
  excludeTaxids: number[]
  rule: TranscriptPreset
  onRuleChange: (rule: TranscriptPreset) => void
  sequences: number
  seconds: number
  level: SizeLevel
  onBack: () => void
  /** Gene-structure comparison, offered next to the download. */
  compare?: ReactNode
}

/** The last step: what is included on the left, what to get on the right. */
export function FlowDownload(p: FlowDownloadProps) {
  const [mode, setMode] = useState<"get" | "compare">("get")
  const review = (
    <FlowReview
      items={p.baseItems}
      excluded={p.excluded}
      onToggleExclude={p.onToggleExclude}
      onRestoreAll={p.onRestoreAll}
      terms={p.terms}
      speciesLabel={p.speciesLabel}
      className="h-full"
    />
  )
  const included = p.baseItems.length - p.excluded.size

  return (
    <div className="space-y-4">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-2 h-8 gap-1.5 text-muted-foreground"
        onClick={p.onBack}
      >
        <ArrowLeft className="h-4 w-4" />
        Change selection
      </Button>
      {p.compare ? (
        <GenesSegmentedControl
          label="What to do with the selection"
          value={mode}
          size="sm"
          onChange={setMode}
          options={[
            { id: "get", label: "Download" },
            { id: "compare", label: "Compare gene structure" },
          ]}
        />
      ) : null}
      {mode === "compare" && p.compare ? (
        p.compare
      ) : (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="order-2 hidden min-h-0 lg:order-1 lg:block lg:h-[calc(100dvh-17rem)]">
          {review}
        </div>
        <div className="order-1 space-y-3 lg:order-2 lg:sticky lg:top-0 lg:self-start">
          <FlowOutput
            names={p.names}
            includeTaxids={p.includeTaxids}
            excludeTaxids={p.excludeTaxids}
            annotationIds={p.annotationIds}
            rule={p.rule}
            onRuleChange={p.onRuleChange}
            sequences={p.sequences}
            seconds={p.seconds}
            level={p.level}
          />
          <Sheet>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-9 w-full justify-between lg:hidden"
              >
                <span className="inline-flex items-center gap-2">
                  <ListChecks className="h-4 w-4" />
                  Review {included.toLocaleString()} annotations
                </span>
                {p.excluded.size > 0 ? (
                  <span className="text-xs text-muted-foreground">
                    {p.excluded.size.toLocaleString()} left out
                  </span>
                ) : null}
              </Button>
            </SheetTrigger>
            <SheetContent
              side="bottom"
              className="flex h-[85dvh] flex-col px-4 pb-4 pt-4"
            >
              <SheetHeader>
                <SheetTitle className="sr-only">
                  Annotations in this download
                </SheetTitle>
              </SheetHeader>
              <div className="min-h-0 flex-1">{review}</div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
      )}
    </div>
  )
}
