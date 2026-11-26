"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Copy, Download } from "lucide-react"

import {
  copyText,
  curlFor,
  FastaJobPanel,
  SequenceOptions,
  useFastaQuotaNote,
} from "@/components/genes/genes-download-parts"
import { DownloadItem, GenesDownloadButton } from "@/components/genes/genes-view-actions"
import { Button } from "@/components/ui/button"
import { estimateDownload, xrefsErrorMessage } from "@/lib/api/xrefs"
import { useCompareStore } from "@/lib/genes/compare-store"
import { useDownloadJob } from "@/lib/genes/download-job"
import { buildSequencesBody, type SequencesDownloadParams } from "@/lib/genes/sequences-download"

/** "Download selection": the sequences of the selected gene models. */
export function GenesSelectionDownload() {
  const [open, setOpen] = useState(false)
  const pins = useCompareStore((s) => s.pins)
  const resolved = useCompareStore((s) => s.resolved)
  const busy = useDownloadJob((s) => s.job.phase === "active")
  const startDownload = useDownloadJob((s) => s.start)
  const [seq, setSeq] = useState<SequencesDownloadParams>({ action: "cds" })
  const quotaNote = useFastaQuotaNote(open)

  const body = useMemo(() => buildSequencesBody(pins, resolved, seq), [pins, resolved, seq])
  const estimate = useQuery({
    queryKey: ["genes-selection-fasta-size", body && { ...body, action: "cds", buffer_bp: 0, include_exon_coords: false }],
    enabled: open && body != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload(body!, { signal }),
  })
  const n = estimate.data?.n_genes ?? estimate.data?.n_genes_at_least

  return (
    <GenesDownloadButton
      label="Download selection"
      context={`${pins.length} selected gene model${pins.length === 1 ? "" : "s"}, as drawn here.`}
      disabled={!pins.length}
      open={open}
      onOpenChange={setOpen}
      jobPanel={<FastaJobPanel />}
      footer={quotaNote}
    >
      <DownloadItem
        title="Sequences (FASTA)"
        what="One sequence per selected model, from the transcript drawn for it."
      >
        <SequenceOptions value={seq} onChange={setSeq} idPrefix="sel-seq" />
        <p className="text-xs text-muted-foreground">
          {estimate.isFetching
            ? "Counting sequences…"
            : estimate.error
              ? xrefsErrorMessage(estimate.error)
              : n != null
                ? `${n.toLocaleString()} sequence${n === 1 ? "" : "s"}${estimate.data?.cached ? " · already prepared" : ""}`
                : null}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5"
            disabled={!body || busy}
            onClick={() => body && void startDownload(body)}
          >
            <Download className="h-3.5 w-3.5" /> Download FASTA
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 px-2"
            disabled={!body}
            onClick={() => body && void copyText(curlFor(body), "API request")}
          >
            <Copy className="h-3.5 w-3.5" /> Copy API request
          </Button>
        </div>
      </DownloadItem>
    </GenesDownloadButton>
  )
}
