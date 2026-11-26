"use client"

import { useEffect, useMemo, useState, type CSSProperties } from "react"
import Link from "next/link"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronRight, Download, ExternalLink, Loader2, X } from "lucide-react"
import { toast } from "sonner"

import { GenesAnnotationDetail } from "@/components/genes/genes-annotation-detail"
import { Checkbox } from "@/components/ui/checkbox"
import { annotationGffUrl } from "@/lib/api/annotations"
import { listAnnotationGenes, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import { MAX_PINS, pinIdFor, useCompareStore } from "@/lib/genes/compare-store"
import { formatBp } from "@/lib/genes/lengths"
import { formatReleaseDate, sourceColor, sourceLabel } from "@/lib/genes/hits"
import { pinInputFromGene } from "@/lib/genes/pin-gene"
import { cn } from "@/lib/utils"

/** The annotation the panel shows, and which of its genes is open. */
export interface PanelTarget {
  annotationId: string
  species: string
  source: number
  taxid: number
  assemblyName: string | null
  assemblyAccession: string | null
  releaseDate: string | null
  /** Names of the set this annotation has (symbol or alias), in column order. */
  names: string[]
  /** Names it has only as an alias. */
  aliasNames: string[]
  /** The name whose tile was clicked; opens first. */
  focus: string | null
}

interface GenesAnnotationPanelProps {
  target: PanelTarget
  adapter: GenesHitsAdapter | null
  activeNames: string[]
  termCount: number
  onClose: () => void
  className?: string
  style?: CSSProperties
}

/** Which query name a gene answers to: its symbol, or the first of its matches. */
function nameOf(gene: AnnotationGeneRow, names: string[]): string {
  const lower = names.map((n) => n.toLowerCase())
  const primary = gene.primary_name?.toLowerCase()
  if (primary && lower.includes(primary)) return names[lower.indexOf(primary)]!
  const m = gene.matches?.find((x) => lower.includes(x.input.toLowerCase()))
  return m ? names[lower.indexOf(m.input.toLowerCase())]! : gene.primary_name ?? `gene ${gene.local_id}`
}

/**
 * Docked beside the list (a sheet on narrow screens): one annotation, one section per gene of the
 * set it has. The clicked gene is open; the others are one line each with a select box.
 */
export function GenesAnnotationPanel({
  target,
  adapter,
  activeNames,
  termCount,
  onClose,
  className,
  style,
}: GenesAnnotationPanelProps) {
  const pins = useCompareStore((s) => s.pins)
  const togglePin = useCompareStore((s) => s.togglePin)

  const genesQuery = useQuery({
    queryKey: ["genes-panel-genes", target.annotationId, target.names.map((n) => n.toLowerCase()).sort().join(",")],
    enabled: target.names.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10 * 60 * 1000,
    queryFn: ({ signal }) =>
      listAnnotationGenes(target.annotationId, { names: target.names, limit: 100, offset: 0 }, { signal }),
  })

  const genes = useMemo(() => {
    const rows = genesQuery.data?.results ?? []
    const order = target.names.map((n) => n.toLowerCase())
    return [...rows]
      .map((g) => ({ gene: g, name: nameOf(g, target.names) }))
      .sort((a, b) => order.indexOf(a.name.toLowerCase()) - order.indexOf(b.name.toLowerCase()) || a.gene.local_id - b.gene.local_id)
  }, [genesQuery.data, target.names])

  const [openId, setOpenId] = useState<number | null>(null)
  // Open the clicked name's gene once the genes arrive (or when another tile is clicked).
  useEffect(() => {
    const focus = target.focus?.toLowerCase()
    const hit = genes.find((g) => g.name.toLowerCase() === focus) ?? genes[0]
    setOpenId(hit ? hit.gene.local_id : null)
  }, [genes, target.focus, target.annotationId])

  const pinned = useMemo(() => new Set(pins.map((p) => p.id)), [pins])

  const toggle = (gene: AnnotationGeneRow, name: string) => {
    const input = pinInputFromGene(target.annotationId, target.species, target.source, gene, name)
    if (!input) return
    if (!togglePin(input)) toast.error(`Selection is full (${MAX_PINS} gene models)`)
  }

  const errorMessage = xrefsErrorMessage(genesQuery.error)
  const release = formatReleaseDate(target.releaseDate)

  return (
    <aside
      style={style}
      className={cn("flex min-h-0 flex-col overflow-hidden border-l border-border bg-background", className)}
      aria-label={`Genes of ${target.species}, ${target.assemblyName ?? target.annotationId}`}
    >
      <header className="shrink-0 space-y-1 border-b border-border px-3 py-2.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold italic leading-tight">{target.species}</p>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sourceColor(target.source) }} aria-hidden />
              <span className="truncate">
                {sourceLabel(target.source)} · {target.assemblyName ?? target.annotationId}
                {release ? ` · ${release}` : ""}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close the gene panel (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <a
            href={annotationGffUrl(target.annotationId)}
            className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
            title="The annotation's whole GFF, as plain text"
          >
            <Download className="h-3 w-3" aria-hidden />
            Whole GFF
          </a>
        {target.assemblyAccession ? (
          <Link
            href={`/annotations/details?taxon=${target.taxid}&assembly=${encodeURIComponent(target.assemblyAccession)}`}
            className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
          >
            {target.assemblyAccession} in Annotrieve
            <ExternalLink className="h-3 w-3" aria-hidden />
          </Link>
        ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {genesQuery.isLoading ? (
          <p className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading genes…
          </p>
        ) : errorMessage ? (
          <p className="px-3 py-6 text-sm text-destructive">{errorMessage}</p>
        ) : !genes.length ? (
          <p className="px-3 py-6 text-sm text-muted-foreground">No gene of the set could be read in this annotation.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {genes.map(({ gene, name }) => {
              const open = openId === gene.local_id
              const selected = pinned.has(pinIdFor(target.annotationId, gene.local_id))
              const alias = target.aliasNames.some((a) => a.toLowerCase() === name.toLowerCase())
              const span = gene.end - gene.start + 1
              return (
                <li key={gene.local_id}>
                  <div className={cn("flex items-center gap-2 px-3 py-2", open && "bg-muted/40")}>
                    <Checkbox
                      checked={selected}
                      onCheckedChange={() => toggle(gene, name)}
                      aria-label={`${selected ? "Remove" : "Add"} ${name} ${selected ? "from" : "to"} the selection`}
                    />
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : gene.local_id)}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        className={cn(
                          "inline-block h-2.5 w-3 shrink-0 rounded-[3px]",
                          alias ? "border-2 border-primary" : "bg-primary",
                        )}
                        aria-hidden
                      />
                      <span className="shrink-0 font-mono text-xs font-semibold uppercase">{name}</span>
                      <span className="min-w-0 truncate text-xs tabular-nums text-muted-foreground">
                        {gene.seqid}:{gene.start.toLocaleString()}–{gene.end.toLocaleString()} ({gene.strand ?? "."}) · {formatBp(span)}
                        {alias ? " · alias only" : ""}
                      </span>
                      <ChevronRight
                        className={cn("ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
                        aria-hidden
                      />
                    </button>
                  </div>
                  {open ? (
                    <div className="border-t border-border/40">
                      <GenesAnnotationDetail
                        adapter={adapter}
                        target={{
                          annotationId: target.annotationId,
                          localId: gene.local_id,
                          species: target.species,
                          source: target.source,
                        }}
                        activeNames={activeNames}
                        termCount={termCount}
                        onToggleGene={(id) => setOpenId(id)}
                        hideSiblings
                      />
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </aside>
  )
}
