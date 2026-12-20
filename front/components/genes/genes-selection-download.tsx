"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Download } from "lucide-react"

import {
  FastaJobPanel,
  SequenceOptions,
  NcbiNotice,
  useFastaQuotaNote,
} from "@/components/genes/genes-download-parts"
import { DownloadItem, GenesDownloadButton } from "@/components/genes/genes-view-actions"
import { Button } from "@/components/ui/button"
import { estimateDownload, xrefsErrorMessage } from "@/lib/api/xrefs"
import { useCompareStore } from "@/lib/genes/compare-store"
import { useDownloadJob } from "@/lib/genes/download-job"
import { buildSequencesBody, type SequencesDownloadParams } from "@/lib/genes/sequences-download"

/** "Download selection": the sequences of the pinned gene models. */
export function GenesSelectionDownload() {
  const [open, setOpen] = useState(false)
  const pins = useCompareStore((s) => s.pins)
  const resolved = useCompareStore((s) => s.resolved)
  const busy = useDownloadJob((s) => s.job.phase === "active")
  const startDownload = useDownloadJob((s) => s.start)
  const [seq, setSeq] = useState<SequencesDownloadParams>({ action: "cds" })

  const body = useMemo(() => buildSequencesBody(pins, resolved, seq), [pins, resolved, seq])
  const estimate = useQuery({
    queryKey: ["genes-selection-fasta-size", body && { ...body, action: "cds", buffer_bp: 0, include_exon_coords: false }],
    enabled: open && body != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => estimateDownload(body!, { signal }),
  })
  const n = estimate.data?.n_genes ?? estimate.data?.n_genes_at_least
  const quotaNote = useFastaQuotaNote(open, n ?? null)

  return (
    <GenesDownloadButton
      label="Export sequences"
      context={`${pins.length} pinned gene model${pins.length === 1 ? "" : "s"}, as drawn here.`}
      disabled={!pins.length}
      open={open}
      onOpenChange={setOpen}
      jobPanel={<FastaJobPanel />}
      footer={quotaNote}
    >
      <DownloadItem
        title="Sequences (FASTA)"
        what={
          seq.action === "genomic"
            ? "One record per selected gene: the whole gene, whatever transcript is drawn."
            : "One sequence per selected model, from the transcript drawn for it."
        }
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
        <NcbiNotice open={open} />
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
        </div>
      </DownloadItem>
    </GenesDownloadButton>
  )
}
