"use client"

import { Button } from "@/components/ui/button"
import { X, Download, Copy, Check, Eye, Activity, ExternalLink, MoreVertical, FileDown, FileJson, ChevronDown } from "lucide-react"
import { useState, useEffect } from "react"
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
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
} from 'chart.js'
import { SourceFileOverview } from "./file-overview-dialog/source-file-overview"
import { FeaturesSummary } from "./file-overview-dialog/features-summary"
import { BuscoScoreSection } from "./file-overview-dialog/busco-score-section"
import { OverviewSection } from "./file-overview-dialog/overview-section"
import { GenesSheetGenesTab } from "@/components/genes/genes-sheet-genes-tab"
import type { GenesSheetContext } from "@/lib/genes/sheet-context"

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
)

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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [primaryActionsOpen, setPrimaryActionsOpen] = useState(false)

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

  useEffect(() => {
    if (!open) {
      setMoreMenuOpen(false)
      setPrimaryActionsOpen(false)
    }
  }, [open])

  const handleBackdropClose = () => {
    if (moreMenuOpen || primaryActionsOpen) return
    onOpenChange(false)
  }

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
      alert(`Error downloading contigs: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setDownloadingContigs(false)
    }
  }


  // Close on escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onOpenChange(false)
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [open, onOpenChange])


  if (!annotation) return null

  const sourceUrl = (annotation.source_file_info as { url_path?: string } | undefined)?.url_path
  const bgzipUrl = annotation.indexed_file_info?.bgzipped_path
    ? `https://genome.crg.es/annotrieve/files${annotation.indexed_file_info.bgzipped_path}`
    : undefined
  const showViewInBrowser = !browserGateLoading && canViewInBrowser
  const hasPrimaryToolbarActions = Boolean(sourceUrl || bgzipUrl || showViewInBrowser)

  return (
    <>
      {/* Overlay */}
      <div
        className={cn(
          "fixed inset-0 bg-black/50 z-40 transition-opacity duration-300 ease-in-out",
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) handleBackdropClose()
        }}
      />

      {/* Sidebar */}
      <div
        className={cn(
          "fixed top-0 right-0 h-full z-50 bg-background border-l shadow-lg",
          "transition-transform duration-300 ease-in-out",
          "flex flex-col",
          open ? "translate-x-0" : "translate-x-full"
        )}
        style={{ width: 'min(800px, 90vw)' }}
      >
        {/* Header: identity, Files menu, More, close */}
        <div className="flex flex-col border-b flex-shrink-0 bg-muted/30">
          <div className="flex items-start gap-3 px-4 pt-4 pb-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2
                  className="truncate text-lg font-semibold italic"
                  title={annotation.organism_name || "Annotation"}
                >
                  {annotation.organism_name || "Annotation"}
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0"
                  onClick={() => router.push(buildEntityDetailsUrl("taxon", annotation.taxid))}
                  title="View organism details"
                  aria-label="View organism details"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                <span className="truncate" title={annotation.assembly_name || annotation.assembly_accession}>
                  {annotation.assembly_name || annotation.assembly_accession}
                </span>
                {annotation.assembly_accession ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-5 w-5 shrink-0"
                    onClick={() => router.push(buildEntityDetailsUrl("assembly", annotation.assembly_accession))}
                    title="View assembly details"
                    aria-label="View assembly details"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                ) : null}
              </div>
              <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                <span className="truncate font-mono" title={annotation.annotation_id}>
                  {annotation.annotation_id}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 shrink-0"
                  onClick={copyAnnotationId}
                  title="Copy annotation ID"
                  aria-label="Copy annotation ID"
                >
                  {copiedId ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />}
                </Button>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {hasPrimaryToolbarActions && (
                <DropdownMenu modal={false} open={primaryActionsOpen} onOpenChange={setPrimaryActionsOpen}>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 gap-1.5" title="Download and view">
                      <Download className="h-4 w-4 shrink-0" />
                      <span>Files</span>
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="z-[100] w-72">
                    <DropdownMenuLabel>Download &amp; view</DropdownMenuLabel>
                    {sourceUrl && (
                      <DropdownMenuItem onClick={() => handleDownload(sourceUrl)} className="items-start">
                        <FileDown className="mr-2 mt-0.5 h-4 w-4 shrink-0" />
                        <span className="flex flex-col">
                          <span>Download source GFF</span>
                          <span className="text-xs text-muted-foreground">The original file from the source.</span>
                        </span>
                      </DropdownMenuItem>
                    )}
                    {bgzipUrl && (
                      <DropdownMenuItem onClick={() => handleDownload(bgzipUrl)} className="items-start">
                        <Download className="mr-2 mt-0.5 h-4 w-4 shrink-0" />
                        <span className="flex flex-col">
                          <span>Download BGZip</span>
                          <span className="text-xs text-muted-foreground">Sorted and tabix-ready.</span>
                        </span>
                      </DropdownMenuItem>
                    )}
                    {showViewInBrowser && (
                      <DropdownMenuItem
                        className="items-start"
                        onClick={() =>
                          router.push(
                            `/jbrowse/?accession=${annotation.assembly_accession}&annotationId=${annotation.annotation_id}`,
                          )
                        }
                      >
                        <Eye className="mr-2 mt-0.5 h-4 w-4 shrink-0" />
                        <span className="flex flex-col">
                          <span>View in genome browser</span>
                          <span className="text-xs text-muted-foreground">Opens JBrowse on this annotation.</span>
                        </span>
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* More: contigs, JSON, copy URLs */}
              <DropdownMenu modal={false} open={moreMenuOpen} onOpenChange={setMoreMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5" title="More actions">
                    <MoreVertical className="h-4 w-4 shrink-0" />
                    <span>More</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="z-[100] w-56">
                  <DropdownMenuLabel>Downloads</DropdownMenuLabel>
                  <DropdownMenuItem onClick={handleDownloadContigs} disabled={downloadingContigs || !hasContigsFile}>
                    {downloadingContigs ? (
                      <>
                        <Activity className="h-4 w-4 mr-2 animate-pulse" />
                        <span>Downloading file...</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4 mr-2" />
                        <span>Contigs file</span>
                      </>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={downloadAsJSON}>
                    <FileJson className="h-4 w-4 mr-2" />
                    <span>Metadata as JSON</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Copy URLs</DropdownMenuLabel>
                  {sourceUrl && (
                    <DropdownMenuItem onClick={() => copyToClipboard(sourceUrl, "source")}>
                      <Copy className="h-4 w-4 mr-2" />
                      <span>Copy Source URL</span>
                      {copiedUrl === "source" && <Check className="h-3.5 w-3.5 ml-auto text-green-600" />}
                    </DropdownMenuItem>
                  )}
                  {bgzipUrl && (
                    <DropdownMenuItem onClick={() => copyToClipboard(bgzipUrl, "bgzip")}>
                      <Copy className="h-4 w-4 mr-2" />
                      <span>Copy BGZip URL</span>
                      {copiedUrl === "bgzip" && <Check className="h-3.5 w-3.5 ml-auto text-green-600" />}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-8 w-8 p-0"
                title="Close"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Tabs */}
          <div role="tablist" aria-label="Annotation sections" className="flex gap-1 px-4">
            {(["overview", "genes"] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`sheet-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`sheet-panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    e.preventDefault()
                    setTab(id === "overview" ? "genes" : "overview")
                  }
                }}
                className={cn(
                  "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  tab === id
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {id === "overview" ? "Overview" : "Genes"}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        {tab === "genes" ? (
          <div
            role="tabpanel"
            id="sheet-panel-genes"
            aria-labelledby="sheet-tab-genes"
            className="flex min-h-0 flex-1 flex-col"
          >
            <GenesSheetGenesTab annotation={annotation} context={geneContext ?? null} open={open} />
          </div>
        ) : (
          <div
            role="tabpanel"
            id="sheet-panel-overview"
            aria-labelledby="sheet-tab-overview"
            className="flex-1 overflow-y-auto p-4 space-y-6"
          >
            <SourceFileOverview annotation={annotation} />

            <FeaturesSummary annotation={annotation} />

            {annotation.busco && <BuscoScoreSection annotation={annotation} />}

            {(annotation as any).features_statistics && (
              <OverviewSection stats={(annotation as any).features_statistics} />
            )}
          </div>
        )}
      </div>
    </>
  )
}
