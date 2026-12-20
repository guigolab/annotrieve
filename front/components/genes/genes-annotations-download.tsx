"use client"

import { useMemo, useState } from "react"

import { GenesLociExport } from "@/components/genes/genes-loci-export"
import { DownloadItem, FormatButtons, GenesDownloadButton } from "@/components/genes/genes-view-actions"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { downloadAnnotationsTsv } from "@/lib/genes/annotations-export"
import { planLociExport } from "@/lib/genes/loci-export"
import { orderTermsAsTyped } from "@/lib/genes/typed-order"
import { tsvCommentHeader } from "@/lib/genes/tsv-header"
import { GENES_TSV_DOWNLOAD_CAP } from "@/lib/genes/ui"

interface GenesAnnotationsDownloadProps {
  adapter: GenesHitsAdapter | null
  /** The annotations list for the current filters. */
  pipeline: AnnotationsPipelineResult | null
  activeTerms: ResolvedTerm[]
  /** The gene names as typed, to put the genes in that order. */
  queryNames: string[]
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Annotations matching the active genes in scope, before the list filters. */
  scopeTotal: number
}

/** "Export": the listed annotations as a table, and their matched genes' coordinates. FASTA is "Get sequences". */
export function GenesAnnotationsDownload({
  adapter,
  pipeline,
  activeTerms,
  queryNames,
  includeTaxids,
  excludeTaxids,
  scopeTotal,
}: GenesAnnotationsDownloadProps) {
  const [open, setOpen] = useState(false)
  const listIds = useMemo(() => (pipeline?.annotations ?? []).map((a) => a.row.annotationId), [pipeline])
  const genes = useMemo(() => orderTermsAsTyped(activeTerms, queryNames, adapter?.terms), [activeTerms, queryNames, adapter])
  const names = useMemo(() => genes.map((t) => t.id), [genes])
  const lociPlan = useMemo(
    () => planLociExport({ names, includeTaxids, excludeTaxids, visibleIds: listIds, scopeTotal }),
    [names, includeTaxids, excludeTaxids, listIds, scopeTotal],
  )
  const n = pipeline?.annotations.length ?? 0
  const capped = n > GENES_TSV_DOWNLOAD_CAP

  return (
    <GenesDownloadButton
      label="Export"
      iconOnly
      context={pipeline ? `The ${n.toLocaleString()} annotation${n === 1 ? "" : "s"} listed now.` : undefined}
      // No list, or an empty one, must not fall through to the coordinates of the whole scope.
      disabled={!adapter || !pipeline || n === 0}
      open={open}
      onOpenChange={setOpen}
    >
      <DownloadItem
        title="Annotation list"
        what={`One row per annotation: species, assembly, source, release, genes found and genes found only as an alias.${capped ? ` First ${GENES_TSV_DOWNLOAD_CAP.toLocaleString()} rows.` : ""}`}
      >
        <FormatButtons
          formats={[{ id: "tsv", label: "TSV" }]}
          disabled={!pipeline || !adapter || n === 0}
          onPick={() => {
            if (pipeline && adapter) {
              downloadAnnotationsTsv(
                pipeline,
                adapter,
                genes,
                tsvCommentHeader({
                  what: "annotation list",
                  names,
                  includeTaxids,
                  excludeTaxids,
                  dataVersion: adapter.hits.data_version,
                  extra: [
                    `rows: ${Math.min(n, GENES_TSV_DOWNLOAD_CAP).toLocaleString()} of ${scopeTotal.toLocaleString()} annotations in scope${
                      n < scopeTotal ? ", as the list shows them (its filters, search and best-per-species choice applied)" : ""
                    }`,
                    "n_matched counts genes found as a symbol and genes found only as an alias (alias_only_names)",
                  ],
                }),
              )
            }
            setOpen(false)
          }}
        />
      </DownloadItem>
      <DownloadItem title="Gene coordinates" what="One row per matched gene: seqid, start, end, strand, GFF link.">
        {names.length ? <GenesLociExport plan={lociPlan} onDone={() => setOpen(false)} /> : null}
      </DownloadItem>
    </GenesDownloadButton>
  )
}
