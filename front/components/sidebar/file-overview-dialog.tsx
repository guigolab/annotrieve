"use client"

import { Button } from "@/components/ui/button"
import { X, Download, Copy, Check, Eye, Activity, ExternalLink, FileDown, FileJson, ChevronDown } from "lucide-react"
import { useState, useEffect, useRef } from "react"
import { toast } from "sonner"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import type { PortalAnnotation } from "@/lib/types"
import { buildEntityDetailsUrl, cn } from "@/lib/utils"
import { useRouter } from "next/navigation"
import { downloadContigs } from "@/lib/api/annotations"
import { getAssembly } from "@/lib/api/assemblies"
import { assemblyHasChromosomesFile, contigsFileUrl, headFile } from "@/lib/api/files"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SourceFileOverview } from "./file-overview-dialog/source-file-overview"
import { FeaturesSummary } from "./file-overview-dialog/features-summary"
import { BuscoScoreSection } from "./file-overview-dialog/busco-score-section"
import { OverviewSection } from "./file-overview-dialog/overview-section"
import { GenesSheetGenesTab } from "@/components/genes/genes-sheet-genes-tab"
import type { GenesSheetContext } from "@/lib/genes/sheet-context"

interface FileOverviewSidebarProps {
  annotation: PortalAnnotation | null
  /** Set when opened from the Genes page: the sheet then opens on its Genes tab. */
  geneContext?: GenesSheetContext | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function FileOverviewSidebar({ annotation, geneContext, open, onOpenChange }: FileOverviewSidebarProps) {
  const router = useRouter()
  const [copiedId, setCopiedId] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
  const [downloadingContigs, setDownloadingContigs] = useState(false)
  const [tab, setTab] = useState<"overview" | "genes">(geneContext ? "genes" : "overview")
  const [canViewInBrowser, setCanViewInBrowser] = useState(false)
  const [browserGateLoading, setBrowserGateLoading] = useState(false)
  const [hasContigsFile, setHasContigsFile] = useState(false)
  const tabRefs = useRef<Record<"overview" | "genes", HTMLButtonElement | null>>({ overview: null, genes: null })

  useEffect(() => {
    if (
      annotation == null ||
      !annotation.assembly_accession ||
      !annotation.taxid ||
      !open
    ) {
      setCanViewInBrowser(false)
      setHasContigsFile(false)
      setBrowserGateLoading(false)
      return
    }

    const ann = annotation
    let cancelled = false
    setBrowserGateLoading(true)
    setCanViewInBrowser(false)

    async function checkGates() {
      try {
        let paired: string | undefined
        try {
          const assembly = await getAssembly(ann.assembly_accession)
          paired = assembly.paired_assembly_accession ?? undefined
        } catch {
          paired = undefined
        }
        if (cancelled) return
        const hasChromosomes = await assemblyHasChromosomesFile(
          ann.taxid,
          ann.assembly_accession,
          paired,
        )
        if (!cancelled) setCanViewInBrowser(hasChromosomes)

        if (ann.indexed_file_info?.bgzipped_path) {
          const contigsOk = await headFile(
            contigsFileUrl(ann.indexed_file_info.bgzipped_path),
          )
          if (!cancelled) setHasContigsFile(contigsOk)
        } else if (!cancelled) {
          setHasContigsFile(false)
        }
      } catch {
        if (!cancelled) {
          setCanViewInBrowser(false)
          setHasContigsFile(false)
        }
      } finally {
        if (!cancelled) setBrowserGateLoading(false)
      }
    }

    checkGates()
    return () => {
      cancelled = true
    }
  }, [
    annotation?.assembly_accession,
    annotation?.taxid,
    annotation?.indexed_file_info?.bgzipped_path,
    open,
  ])

  // Each opening starts on the tab that fits where it came from.
  useEffect(() => {
    if (open) setTab(geneContext ? "genes" : "overview")
  }, [open, annotation?.annotation_id, geneContext])

  const copyAnnotationId = async () => {
    if (!annotation) return
    try {
      await navigator.clipboard.writeText(annotation.annotation_id)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  const copyToClipboard = async (text: string, urlId: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedUrl(urlId)
      setTimeout(() => setCopiedUrl(null), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  const handleDownload = (url: string) => {
    const link = document.createElement('a')
    link.href = url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const downloadAsJSON = () => {
    if (!annotation) return
    const dataStr = JSON.stringify(annotation, null, 2)
    const dataBlob = new Blob([dataStr], { type: 'application/json' })
    const url = URL.createObjectURL(dataBlob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${annotation.annotation_id}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleDownloadContigs = async () => {
    if (!annotation) return
    setDownloadingContigs(true)
    try {
      const response = await downloadContigs(
        annotation.annotation_id,
        annotation.indexed_file_info?.bgzipped_path,
      )
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `${annotation.annotation_id}_contigs.txt`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
    } catch (error) {
      console.error("Error downloading contigs:", error)
      toast.error(`Could not download the contigs file: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setDownloadingContigs(false)
    }
  }


  if (!annotation) return null

  const sourceUrl = (annotation.source_file_info as { url_path?: string } | undefined)?.url_path
  const bgzipUrl = annotation.indexed_file_info?.bgzipped_path
    ? `https://genome.crg.es/annotrieve/files${annotation.indexed_file_info.bgzipped_path}`
    : undefined
  const showViewInBrowser = !browserGateLoading && canViewInBrowser
  const TABS = ["overview", "genes"] as const

  const moveTab = (from: (typeof TABS)[number], key: string) => {
    const i = TABS.indexOf(from)
    const next =
      key === "ArrowRight" ? TABS[(i + 1) % TABS.length] : key === "ArrowLeft" ? TABS[(i - 1 + TABS.length) % TABS.length] : key === "Home" ? TABS[0] : key === "End" ? TABS[TABS.length - 1] : null
    if (!next) return false
    setTab(next)
    tabRefs.current[next]?.focus()
    return true
  }

  const title = annotation.organism_name || "Annotation"
  const assemblyLabel = annotation.assembly_name || annotation.assembly_accession

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" hideClose className="z-50 w-full gap-0 p-0 sm:max-w-[800px]">
        <SheetDescription className="sr-only">Details of this annotation: source, file, statistics and genes.</SheetDescription>

        <div className="shrink-0 border-b bg-muted/30">
          <div className={"flex items-start gap-3 px-4 pb-3 pt-4"}>
            <div className="min-w-0 flex-1 space-y-1">
              <SheetTitle asChild>
                <h2 className="min-w-0 text-lg font-semibold italic leading-tight">
                  <button
                    type="button"
                    className="group inline-flex max-w-full items-center gap-1.5 rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => router.push(buildEntityDetailsUrl("taxon", annotation.taxid))}
                    title="View organism details"
                  >
                    <span className="truncate">{title}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-50 group-hover:opacity-100" aria-hidden />
                  </button>
                </h2>
              </SheetTitle>
              {assemblyLabel ? (
                annotation.assembly_accession ? (
                  <button
                    type="button"
                    className="group flex max-w-full items-center gap-1.5 rounded-sm text-left text-sm text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => router.push(buildEntityDetailsUrl("assembly", annotation.assembly_accession))}
                    title="View assembly details"
                  >
                    <span className="truncate">{assemblyLabel}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 opacity-50 group-hover:opacity-100" aria-hidden />
                  </button>
                ) : (
                  <p className="truncate text-sm text-muted-foreground">{assemblyLabel}</p>
                )
              ) : null}
              <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                <span className="truncate font-mono" title={annotation.annotation_id}>
                  {annotation.annotation_id}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={copyAnnotationId}
                  title="Copy annotation ID"
                  aria-label="Copy annotation ID"
                >
                  {copiedId ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 gap-1.5">
                    <Download className="h-4 w-4 shrink-0" aria-hidden />
                    <span>Download</span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="z-[100] w-72">
                  <DropdownMenuLabel>Files</DropdownMenuLabel>
                  {sourceUrl && (
                    <DropdownMenuItem onClick={() => handleDownload(sourceUrl)} className="items-start">
                      <FileDown className="mr-2 mt-0.5 h-4 w-4 shrink-0" />
                      <span className="flex flex-col">
                        <span>Source GFF</span>
                        <span className="text-xs text-muted-foreground">The original file from the source.</span>
                      </span>
                    </DropdownMenuItem>
                  )}
                  {bgzipUrl && (
                    <DropdownMenuItem onClick={() => handleDownload(bgzipUrl)} className="items-start">
                      <Download className="mr-2 mt-0.5 h-4 w-4 shrink-0" />
                      <span className="flex flex-col">
                        <span>BGZip GFF</span>
                        <span className="text-xs text-muted-foreground">Sorted and tabix-ready.</span>
                      </span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={handleDownloadContigs} disabled={downloadingContigs || !hasContigsFile}>
                    {downloadingContigs ? <Activity className="mr-2 h-4 w-4 animate-pulse" /> : <Download className="mr-2 h-4 w-4" />}
                    <span>{downloadingContigs ? "Downloading…" : "Contigs file"}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={downloadAsJSON}>
                    <FileJson className="mr-2 h-4 w-4" />
                    <span>Metadata as JSON</span>
                  </DropdownMenuItem>
                  {sourceUrl || bgzipUrl ? <DropdownMenuSeparator /> : null}
                  {sourceUrl && (
                    <DropdownMenuItem onClick={() => copyToClipboard(sourceUrl, "source")}>
                      <Copy className="mr-2 h-4 w-4" />
                      <span>Copy source URL</span>
                      {copiedUrl === "source" && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  )}
                  {bgzipUrl && (
                    <DropdownMenuItem onClick={() => copyToClipboard(bgzipUrl, "bgzip")}>
                      <Copy className="mr-2 h-4 w-4" />
                      <span>Copy BGZip URL</span>
                      {copiedUrl === "bgzip" && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  )}
                  {showViewInBrowser && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="items-start"
                        onClick={() =>
                          router.push(`/jbrowse/?accession=${annotation.assembly_accession}&annotationId=${annotation.annotation_id}`)
                        }
                      >
                        <Eye className="mr-2 mt-0.5 h-4 w-4 shrink-0" />
                        <span className="flex flex-col">
                          <span>View in genome browser</span>
                          <span className="text-xs text-muted-foreground">Opens JBrowse on this annotation.</span>
                        </span>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="h-8 w-8" title="Close" aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div role="tablist" aria-label="Annotation sections" className={"flex gap-1 px-4"}>
            {TABS.map((id) => (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[id] = el
                }}
                type="button"
                role="tab"
                id={`sheet-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`sheet-panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
                onKeyDown={(e) => {
                  if (moveTab(id, e.key)) e.preventDefault()
                }}
                className={cn(
                  "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  tab === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {id === "overview" ? "Overview" : "Genes"}
              </button>
            ))}
          </div>
        </div>

        {tab === "genes" ? (
          <div role="tabpanel" id="sheet-panel-genes" aria-labelledby="sheet-tab-genes" tabIndex={-1} className="flex min-h-0 flex-1 flex-col">
            <GenesSheetGenesTab annotation={annotation} context={geneContext ?? null} open={open} />
          </div>
        ) : (
          <div role="tabpanel" id="sheet-panel-overview" aria-labelledby="sheet-tab-overview" tabIndex={0} className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 focus-visible:outline-none">
            <SourceFileOverview annotation={annotation} />
            <FeaturesSummary annotation={annotation} />
            {annotation.busco && <BuscoScoreSection annotation={annotation} />}
            {(annotation as any).features_statistics && <OverviewSection stats={(annotation as any).features_statistics} />}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
