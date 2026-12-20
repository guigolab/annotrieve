"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Download, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { downloadLoci, lociExportUrl, searchLoci, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { LociExportPlan } from "@/lib/genes/loci-export"
import { useGenesNotice } from "@/lib/genes/notice"
import { triggerBlobDownload } from "@/lib/genes/sequences-download"


interface GenesLociExportProps {
  plan: LociExportPlan
  /** Called after a download starts (for example to close the menu). */
  onDone?: () => void
}

/**
 * Gene coordinates for the matching genes (`/loci`): one row per gene with its seqid, start,
 * end, strand and a ready GFF slice link. Follows the table (gene terms, scope, and the
 * annotations currently shown).
 */
export function GenesLociExport({ plan, onDone }: GenesLociExportProps) {
  const [includeAlias, setIncludeAlias] = useState(true)
  const [busy, setBusy] = useState(false)

  const params = { ...plan.params, alias: includeAlias ? "suggest" as const : "off" as const }

  const size = useQuery({
    queryKey: ["genes-loci-size", params],
    enabled: params.names.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: ({ signal }) => searchLoci({ ...params, dry_run: true }, { signal }),
  })

  const sizeError = xrefsErrorMessage(size.error)

  async function onDownload() {
    if (plan.method === "get") {
      // Streamed by the browser, named and described by the server: no size limit in memory.
      const a = document.createElement("a")
      a.href = lociExportUrl(params, "tsv")
      a.rel = "noopener"
      // A file saves and leaves the page alone; an error answer opens in its own tab instead of replacing it.
      a.target = "_blank"
      document.body.appendChild(a)
      a.click()
      a.remove()
      onDone?.()
      return
    }
    useGenesNotice.getState().dismiss()
    setBusy(true)
    try {
      // Ids do not fit in a URL, so this one is posted and read into memory.
      const { blob, filename } = await downloadLoci(params, "tsv")
      triggerBlobDownload(blob, filename)
      onDone?.()
    } catch {
      useGenesNotice.getState().notify("Could not export the gene list. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {size.isFetching ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Counting…
          </span>
        ) : sizeError ? (
          <span className="text-destructive">{sizeError}</span>
        ) : size.data ? (
          <>
            {size.data.n_loci_upper_bound != null ? (
              <>
                <span className="font-medium tabular-nums text-foreground">{size.data.n_loci_upper_bound.toLocaleString()}</span> genes in{" "}
              </>
            ) : (
              "Genes in "
            )}
            <span className="tabular-nums">{size.data.n_annotations.toLocaleString()}</span> annotations
            {plan.filtersDropped ? " (every annotation in scope: too many to send the list's filters)" : ""}.
          </>
        ) : null}
      </p>
      <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs">
        <input type="checkbox" checked={includeAlias} onChange={(e) => setIncludeAlias(e.target.checked)} />
        Include genes found only as an alias
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-8 gap-1.5"
        disabled={busy || !params.names.length || Boolean(sizeError)}
        onClick={onDownload}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        TSV
      </Button>
    </div>
  )
}
