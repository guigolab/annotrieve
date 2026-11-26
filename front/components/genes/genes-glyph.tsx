import { cn } from "@/lib/utils"

/** The page's glossary of match states, drawn the same way on every level. */
export type GeneGlyphKind = "found" | "alias" | "none" | "hatched"

const BASE = "inline-block h-2.5 w-3 shrink-0 rounded-[3px]"

/**
 * ■ found as a gene symbol · ▢ alias only · · not found · ▨ no gene names. Decorative by
 * default; pass `label` when the glyph is the only carrier of the state.
 */
export function GeneGlyph({
  kind,
  label,
  className,
}: {
  kind: GeneGlyphKind
  label?: string
  className?: string
}) {
  const a11y = label ? { role: "img" as const, "aria-label": label, title: label } : { "aria-hidden": true }
  if (kind === "found") return <span className={cn(BASE, "bg-primary", className)} {...a11y} />
  if (kind === "alias") return <span className={cn(BASE, "border-2 border-primary", className)} {...a11y} />
  if (kind === "hatched") {
    return (
      <span
        className={cn(BASE, "border border-border opacity-60", className)}
        style={{ backgroundImage: "repeating-linear-gradient(135deg, var(--muted-foreground) 0 1px, transparent 1px 4px)" }}
        {...a11y}
      />
    )
  }
  return (
    <span className={cn("inline-flex h-2.5 w-3 shrink-0 items-center justify-center", className)} {...a11y}>
      <span className="h-1 w-1 rounded-full bg-muted-foreground/60" />
    </span>
  )
}
