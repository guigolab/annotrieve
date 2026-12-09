"use client"

import type { CSSProperties, ReactNode } from "react"

import type { LegendContent } from "@/lib/genes/compare-legend"
import { categoryTint, GENE_CATEGORY_STYLE } from "@/lib/genes/gene-category"
import { cn } from "@/lib/utils"

export type CompareFeatureMode = "all" | "exons" | "cds"

interface GenesCompareLegendProps {
  featureMode: CompareFeatureMode
  /** What the models in the view are and draw. */
  content: LegendContent
  className?: string
  style?: CSSProperties
}

function Swatch({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      {children}
      <span>{label}</span>
    </span>
  )
}

export function GenesCompareLegend({
  featureMode,
  content,
  className,
  style,
}: GenesCompareLegendProps) {
  const { categories } = content
  const showIntron = content.intron
  const showExon = content.exon && featureMode !== "cds"
  const showUtr = content.utr && featureMode === "all"
  const showCds = content.cds && featureMode !== "exons"
  const hasShapes = showIntron || showExon || showUtr || showCds
  if (!hasShapes && !categories.length) return null

  // One category: the shapes wear its colour. Several: grey, so they are not read as any of them.
  const sample = categories.length === 1 ? GENE_CATEGORY_STYLE[categories[0]!].token : "var(--muted-foreground)"

  return (
    <div
      className={cn(
        "pointer-events-none sticky bottom-3 left-0 z-20 flex justify-center px-3",
        className,
      )}
      style={style}
    >
      <div
        role="group"
        aria-label="Legend"
        className={cn(
          "pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-border bg-background/95 px-3 py-2 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/80",
        )}
      >
        {showIntron ? (
          <Swatch label="Intron">
            <span
              className="block h-px w-4"
              style={{ backgroundColor: categoryTint(sample, 65) }}
              aria-hidden
            />
          </Swatch>
        ) : null}
        {showExon ? (
          <Swatch label="Exon">
            <span
              className="block h-2.5 w-4 rounded-sm border"
              style={{
                backgroundColor: content.outlinedExons ? categoryTint(sample, 22) : sample,
                borderColor: sample,
              }}
              aria-hidden
            />
          </Swatch>
        ) : null}
        {showUtr ? (
          <Swatch label="UTR">
            <span
              className="block h-2.5 w-4 rounded-sm"
              style={{
                backgroundColor: categoryTint(sample, 55),
                opacity: 0.85,
              }}
              aria-hidden
            />
          </Swatch>
        ) : null}
        {showCds ? (
          <Swatch label="CDS">
            <span
              className="block h-2.5 w-4 rounded-sm"
              style={{ backgroundColor: sample }}
              aria-hidden
            />
          </Swatch>
        ) : null}

        {hasShapes && categories.length ? <span className="hidden h-3 w-px bg-border sm:block" aria-hidden /> : null}

        {categories.map((cat) => {
          const style = GENE_CATEGORY_STYLE[cat]
          return (
            <Swatch key={cat} label={style.label}>
              <span
                className="block h-2 w-2 rounded-full"
                style={{ backgroundColor: style.token }}
                aria-hidden
              />
            </Swatch>
          )
        })}
      </div>
    </div>
  )
}
