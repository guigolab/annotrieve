"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Download, Loader2, MapPin } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  downloadLoci,
  lociExportUrl,
  searchLoci,
  XrefsApiError,
} from "@/lib/api/xrefs"
import type { LociExportPlan } from "@/lib/genes/loci-export"
import { triggerBlobDownload } from "@/lib/genes/sequences-download"

type Format = "tsv" | "bed"

interface GenesLociExportProps {
  plan: LociExportPlan
  disabled?: boolean
}

/**
 * Gene coordinates for the matching genes (`/loci`): one row per gene with its seqid, start,
 * end, strand and a ready GFF slice link. Follows the table (gene terms, scope, and the
 * annotations currently shown).
 */
export function GenesLociExport({ plan, disabled }: GenesLociExportProps) {
  const [open, setOpen] = useState(false)
  const [format, setFormat] = useState<Format>("tsv")
  const [includeAlias, setIncludeAlias] = useState(true)
  const [busy, setBusy] = useState(false)

  const params = { ...plan.params, alias: includeAlias ? "suggest" as const : "off" as const }

  const size = useQuery({
    queryKey: ["genes-loci-size", params],
    enabled: open && params.names.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: ({ signal }) => searchLoci({ ...params, dry_run: true }, { signal }),
  })

  const sizeError =
    size.error instanceof XrefsApiError
      ? size.error.message
      : size.error
        ? String((size.error as Error).message)
        : null

  async function onDownload() {
    if (plan.method === "get") {
      // Streamed by the browser: no size limit in memory.
      const a = document.createElement("a")
      a.href = lociExportUrl(params, format)
      a.rel = "noopener"
      document.body.appendChild(a)
      a.click()
      a.remove()
      setOpen(false)
      return
    }
    setBusy(true)
    try {
      const { blob, filename } = await downloadLoci(params, format)
      triggerBlobDownload(blob, filename)
      setOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Locus export failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 text-xs"
          disabled={disabled}
        >
          <MapPin className="h-3.5 w-3.5" />
          Loci
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 p-3">
        <div className="space-y-0.5">
          <p className="text-sm font-semibold tracking-tight">Gene coordinates</p>
          <p className="text-xs text-muted-foreground">
            One row per matching gene, with seqid, start, end, strand and a link to
            the GFF slice.
          </p>
        </div>

        <div className="rounded-md bg-muted/40 px-2.5 py-2 text-xs">
          {size.isFetching ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Counting…
            </span>
          ) : sizeError ? (
            <span className="text-destructive">{sizeError}</span>
          ) : size.data ? (
            <>
              <span className="tabular-nums font-medium">
                {size.data.n_annotations.toLocaleString()}
              </span>{" "}
              annotations, up to{" "}
              <span className="tabular-nums font-medium">
                {size.data.n_loci_upper_bound.toLocaleString()}
              </span>{" "}
              genes
            </>
          ) : null}
        </div>

        <p className="text-xs text-muted-foreground">
          {plan.restrictedToVisible
            ? "Only the annotations shown in the table."
            : plan.filtersDropped
              ? "The table has too many annotations to send as a list, so this covers every annotation in scope (table filters are not applied)."
              : "Every annotation in scope."}
        </p>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Format</span>
          {(["tsv", "bed"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              className={
                f === format
                  ? "rounded-full border border-primary bg-primary/10 px-2.5 py-0.5 font-medium"
                  : "rounded-full border px-2.5 py-0.5 text-muted-foreground hover:bg-muted/50"
              }
            >
              {f.toUpperCase()}
            </button>
          ))}
        </div>

        <label className="flex cursor-pointer items-start gap-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={includeAlias}
            onChange={(e) => setIncludeAlias(e.target.checked)}
          />
          <span>
            Include genes found only through an alias
            <span className="block text-muted-foreground">
              Marked <code>matched_via=alias</code> in the TSV.
            </span>
          </span>
        </label>

        <Button
          type="button"
          size="sm"
          className="h-9 w-full gap-1.5"
          disabled={busy || !params.names.length || Boolean(sizeError)}
          onClick={onDownload}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          Download {format.toUpperCase()}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
