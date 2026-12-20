"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import { StructureTrack, TrackTooltip, type TrackTooltipHandle } from "@/components/genes/genes-compare-tracks"
import type { GeneCategory } from "@/lib/genes/gene-category"
import { cdsLength, type GffTranscript } from "@/lib/genes/gff"
import { displayTranscriptId, structureScale, type StructureLayoutOptions } from "@/lib/genes/structure-layout"

const PAD = 2

/** What a transcript is, in one line: "XM_… · mrna · 11 exons · 394 aa". */
function describe(t: GffTranscript): string {
  const aa = cdsLength(t.cds)
  return [
    t.synthetic ? "gene structure" : displayTranscriptId(t.id),
    t.synthetic ? null : t.type || null,
    t.exons.length ? `${t.exons.length} exon${t.exons.length === 1 ? "" : "s"}` : null,
    aa > 0 ? `${Math.floor(aa / 3).toLocaleString()} aa` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

/**
 * A gene's transcripts as full-width tracks on one shared scale. Introns compressed, the exons
 * are the drawing; uncompressed, the tracks show the true genomic spans.
 */
export function GenesTranscriptStack({
  transcripts,
  category,
  compressIntrons,
}: {
  transcripts: GffTranscript[]
  category: GeneCategory
  compressIntrons: boolean
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<TrackTooltipHandle | null>(null)
  const [width, setWidth] = useState(360)

  useEffect(() => {
    const el = hostRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const measure = () => setWidth(Math.max(200, Math.floor(el.clientWidth)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const layout = useMemo<StructureLayoutOptions>(() => ({ orient: "tx", compressIntrons }), [compressIntrons])
  const scale = useMemo(() => structureScale(transcripts, width - PAD * 2, PAD, layout), [transcripts, width, layout])

  return (
    <div ref={hostRef} className="space-y-2">
      {transcripts.map((t) => {
        const text = describe(t)
        return (
          <div key={t.id}>
            <p className="truncate font-mono text-[11px] text-muted-foreground" title={text}>
              {text}
            </p>
            <StructureTrack
              transcript={t}
              category={category}
              scale={scale}
              width={width}
              featureMode="all"
              layout={layout}
              label={text}
              tipRef={tipRef}
            />
          </div>
        )
      })}
      <TrackTooltip ref={tipRef} />
    </div>
  )
}
