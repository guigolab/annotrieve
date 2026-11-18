"use client"

import { useMemo, useState } from "react"
import { ChevronDown, Download, FileText, Grid3x3, MapPin, Dna } from "lucide-react"

import { GenesLociExport } from "@/components/genes/genes-loci-export"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import {
  annotationsTsv,
  downloadAnnotationsTsv,
} from "@/lib/genes/annotations-export"
import { useExportRegistry } from "@/lib/genes/export-registry"
import { planLociExport } from "@/lib/genes/loci-export"
import { GENES_TSV_DOWNLOAD_CAP } from "@/lib/genes/ui"
import type { GenesView } from "@/lib/genes/view"
import { cn } from "@/lib/utils"

interface GenesExportMenuProps {
  adapter: GenesHitsAdapter | null
  /** The annotations table for the current filters (computed on demand). */
  getPipeline: () => AnnotationsPipelineResult | null
  activeTerms: ResolvedTerm[]
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Annotations matching the active genes in scope, before table filters. */
  scopeTotal: number
  view: GenesView
  onViewChange: (view: GenesView) => void
  pinCount: number
  className?: string
}

function Row({
  icon,
  title,
  hint,
  children,
}: {
  icon: React.ReactNode
  title: string
  hint?: string
  children?: React.ReactNode
}) {
  return (
    <div className="space-y-1.5 py-2">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-muted-foreground">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-tight">{title}</p>
          {hint ? (
            <p className="text-xs text-muted-foreground">{hint}</p>
          ) : null}
        </div>
      </div>
      {children ? <div className="pl-6">{children}</div> : null}
    </div>
  )
}

/**
 * One place for every download. Each item says what it contains; the ones that need a
 * particular view (heatmap, FASTA) point there instead of being hidden.
 */
export function GenesExportMenu({
  adapter,
  getPipeline,
  activeTerms,
  includeTaxids,
  excludeTaxids,
  scopeTotal,
  view,
  onViewChange,
  pinCount,
  className,
}: GenesExportMenuProps) {
  const [open, setOpen] = useState(false)
  const [showLoci, setShowLoci] = useState(false)
  const heatmap = useExportRegistry((s) => s.exports["heatmap"])

  // Recomputed only while the menu is open.
  const pipeline = useMemo(() => (open ? getPipeline() : null), [open, getPipeline])
  const tsvInfo = useMemo(
    () => (pipeline && adapter ? annotationsTsv(pipeline, adapter) : null),
    [pipeline, adapter],
  )
  const lociPlan = useMemo(
    () =>
      planLociExport({
        names: activeTerms.map((t) => t.id),
        includeTaxids,
        excludeTaxids,
        visibleIds: (pipeline?.annotations ?? []).map((a) => a.row.annotationId),
        scopeTotal,
      }),
    [activeTerms, includeTaxids, excludeTaxids, pipeline, scopeTotal],
  )

  const total = pipeline?.annotations.length ?? 0
  const filtered = pipeline ? pipeline.annotations.length < scopeTotal : false

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setShowLoci(false)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn("h-9 shrink-0 gap-1.5 rounded-md px-3", className)}
          disabled={!adapter}
        >
          <Download className="h-3.5 w-3.5" />
          Export
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] divide-y p-3">
        <Row
          icon={<FileText className="h-4 w-4" />}
          title="Annotations"
          hint={
            pipeline
              ? `${total.toLocaleString()} annotation${total === 1 ? "" : "s"}${
                  filtered ? " (table filters applied)" : ""
                }${
                  total > GENES_TSV_DOWNLOAD_CAP
                    ? `, first ${GENES_TSV_DOWNLOAD_CAP.toLocaleString()}`
                    : ""
                } · which genes matched, per annotation`
              : "Which genes matched, per annotation"
          }
        >
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8"
            disabled={!pipeline || !adapter || total === 0}
            onClick={() => {
              if (pipeline && adapter) downloadAnnotationsTsv(pipeline, adapter)
              setOpen(false)
            }}
          >
            TSV
          </Button>
        </Row>

        <Row
          icon={<MapPin className="h-4 w-4" />}
          title="Gene coordinates"
          hint="One row per gene: seqid, start, end, strand and a GFF slice link"
        >
          {showLoci ? (
            <GenesLociExport plan={lociPlan} onDone={() => setOpen(false)} />
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-8"
              disabled={!activeTerms.length}
              onClick={() => setShowLoci(true)}
            >
              Choose format…
            </Button>
          )}
        </Row>

        <Row
          icon={<Grid3x3 className="h-4 w-4" />}
          title="Heatmap"
          hint={heatmap ? "Genes across the taxonomy, as shown" : undefined}
        >
          {heatmap ? (
            <div className="flex gap-1.5">
              {heatmap.formats.map((f) => (
                <Button
                  key={f}
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 uppercase"
                  disabled={heatmap.busy || heatmap.disabled}
                  onClick={() => {
                    void heatmap.run(f)
                    setOpen(false)
                  }}
                >
                  {f}
                </Button>
              ))}
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-xs"
              onClick={() => {
                onViewChange("distribution")
                setOpen(false)
              }}
            >
              Open Distribution to export
            </Button>
          )}
        </Row>

        <Row
          icon={<Dna className="h-4 w-4" />}
          title="Sequences"
          hint={
            pinCount
              ? `${pinCount} gene${pinCount === 1 ? "" : "s"} pinned · CDS, transcript or protein FASTA`
              : "Pin genes in Annotations, then export CDS, transcript or protein FASTA"
          }
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 px-2 text-xs"
            onClick={() => {
              onViewChange(pinCount ? "compare" : "annotations")
              setOpen(false)
            }}
          >
            {pinCount ? "Open Compare" : "Open Annotations"}
          </Button>
        </Row>
      </PopoverContent>
    </Popover>
  )
}
