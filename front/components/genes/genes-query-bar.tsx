"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Pencil, Search, X } from "lucide-react"

import { GenesGeneSetEditor } from "@/components/genes/genes-gene-set-editor"
import { GenesPrefixPreview } from "@/components/genes/genes-prefix-preview"
import { GenesTaxaPopover } from "@/components/genes/genes-taxa-popover"
import { Button } from "@/components/ui/button"
import type { HitTerm } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import { buildGeneSetEditorRows } from "@/lib/genes/gene-set"
import { MAX_NAMES_GET } from "@/lib/genes/prefix"
import type { SelectedTaxon } from "@/lib/genes/taxa"
import { isPrefixTerm, tokenizeGeneQuery } from "@/lib/genes/tokenize"
import { cn } from "@/lib/utils"

/** Chips shown before the rest collapse into "+N" (which opens the editor). */
const MAX_CHIPS = 10

interface GenesQueryBarProps {
  queryText: string
  onQueryTextChange: (text: string) => void
  /** Enter: add what was typed (exact names and valid prefixes). */
  onCommitDraft: () => void
  /** Keep a prefix as one term (`seleno` -> `seleno*`). */
  onKeepPrefix: (stem: string) => void
  /** Open the prefix sheet to pick individual names. */
  onOpenPrefix: () => void
  onPasteCommit: (pasted: string) => boolean
  queryNames: string[]
  nameCount: number
  hitTerms: HitTerm[]
  activeTerms: ResolvedTerm[]
  onApplyText: (names: string[]) => void
  onPreparePrefixDraft: (draft: string) => void
  onRemoveName: (name: string) => void
  onRemoveZeroHits: (names: string[]) => void
  onClearAll: () => void
  includeTaxa: SelectedTaxon[]
  excludeTaxa: SelectedTaxon[]
  onApplyTaxa: (include: SelectedTaxon[], exclude: SelectedTaxon[]) => void
  includeTaxids: number[]
  excludeTaxids: number[]
  /** Increment to open the gene-set editor (e.g. zero-hit Review). */
  editorOpenSignal?: number
  /** Right-aligned content, for example the result count and the Export menu. */
  trailing?: ReactNode
  /** `hero` is the larger bar of the start screen; `docked` (default) sits in the page header. */
  variant?: "hero" | "docked"
  className?: string
}

/**
 * One line: the genes (chips inside the field), the scope, and what came back. Everything
 * else (editing as text, picking names for a prefix) is one click away.
 */
export function GenesQueryBar({
  queryText,
  onQueryTextChange,
  onCommitDraft,
  onKeepPrefix,
  onOpenPrefix,
  onPasteCommit,
  queryNames,
  nameCount,
  hitTerms,
  activeTerms,
  onApplyText,
  onPreparePrefixDraft,
  onRemoveName,
  onRemoveZeroHits,
  onClearAll,
  includeTaxa,
  excludeTaxa,
  onApplyTaxa,
  includeTaxids,
  excludeTaxids,
  editorOpenSignal = 0,
  trailing,
  variant = "docked",
  className,
}: GenesQueryBarProps) {
  const [editorOpen, setEditorOpen] = useState(false)
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const draftEmpty = !queryText.trim()
  const atLimit = nameCount >= MAX_NAMES_GET

  useEffect(() => {
    if (editorOpenSignal > 0) setEditorOpen(true)
  }, [editorOpenSignal])

  const rowById = useMemo(
    () =>
      new Map(
        buildGeneSetEditorRows(queryNames, hitTerms, activeTerms).map((r) => [
          r.id,
          r,
        ]),
      ),
    [queryNames, hitTerms, activeTerms],
  )
  const hero = variant === "hero"
  const resolved = hitTerms.length > 0
  const shown = queryNames.slice(0, MAX_CHIPS)
  const hidden = queryNames.length - shown.length

  const tokens = tokenizeGeneQuery(queryText)
  const wildcard = tokens.find((t) => t.includes("*")) ?? null
  const previewToken = focused && wildcard && tokens.length === 1 ? wildcard : null
  const previewStem = previewToken?.replace(/\*+$/, "").trim().toLowerCase() ?? ""

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2",
        hero && "justify-center",
        className,
      )}
    >
      <div className="relative min-w-0 flex-1 basis-[16rem]">
        <div
          className={cn(
            "flex flex-wrap items-center gap-1 rounded-md border bg-background px-2 py-1",
            hero ? "min-h-12 gap-1.5 px-3 py-2 text-base" : "min-h-9",
            "focus-within:ring-2 focus-within:ring-ring/50",
          )}
          onClick={() => inputRef.current?.focus()}
        >
          <Search
            className="h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          {shown.map((name) => {
            const row = rowById.get(name.toLowerCase())
            const zero = resolved && row?.zeroHits
            return (
              <span
                key={name}
                className={cn(
                  "inline-flex max-w-[11rem] items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
                  zero
                    ? "border-amber-400/60 bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                    : "bg-muted/50",
                )}
                title={
                  row?.isPrefix && row.expandedNames.length
                    ? `${name} → ${row.expandedNames.join(", ")}`
                    : zero
                      ? `${name}: no annotations`
                      : row
                        ? `${name}: ${row.count.toLocaleString()} annotations`
                        : name
                }
              >
                <span className="truncate font-mono">{name}</span>
                {row?.isPrefix && row.expandedNames.length ? (
                  <span className="text-muted-foreground tabular-nums">
                    {row.expandedNames.length}
                  </span>
                ) : null}
                <button
                  type="button"
                  className="rounded-full text-muted-foreground hover:text-foreground"
                  aria-label={`Remove ${name}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemoveName(name)
                  }}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )
          })}
          {hidden > 0 ? (
            <button
              type="button"
              className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted/50"
              onClick={(e) => {
                e.stopPropagation()
                setEditorOpen(true)
              }}
            >
              +{hidden} more
            </button>
          ) : null}
          <input
            ref={inputRef}
            value={queryText}
            onChange={(e) => onQueryTextChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                if (!draftEmpty) onCommitDraft()
              } else if (e.key === "Backspace" && draftEmpty && queryNames.length) {
                onRemoveName(queryNames[queryNames.length - 1]!)
              } else if (e.key === "Escape") {
                inputRef.current?.blur()
              }
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text")
              if (text && onPasteCommit(text)) e.preventDefault()
            }}
            autoFocus={hero}
            placeholder={
              queryNames.length
                ? "Add genes…"
                : hero
                  ? "TP53, BRCA1 or seleno*"
                  : "Add genes (BRCA1, TP53 or prefix*)…"
            }
            aria-label="Add gene names"
            disabled={atLimit && draftEmpty}
            className={cn(
              "min-w-[8rem] flex-1 bg-transparent py-0.5 outline-none placeholder:text-muted-foreground",
              hero ? "text-base" : "text-sm",
            )}
          />
          {queryNames.length > 0 ? (
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {nameCount}/{MAX_NAMES_GET}
            </span>
          ) : null}
        </div>

        {previewToken ? (
          <GenesPrefixPreview
            token={previewToken}
            includeTaxids={includeTaxids}
            excludeTaxids={excludeTaxids}
            alreadyInSet={
              isPrefixTerm(previewToken) &&
              queryNames.some((n) => n.toLowerCase() === `${previewStem}*`)
            }
            onKeep={onKeepPrefix}
            onPick={onOpenPrefix}
          />
        ) : null}
      </div>

      <GenesGeneSetEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        queryNames={queryNames}
        hitTerms={hitTerms}
        activeTerms={activeTerms}
        onApplyText={(names) => {
          onApplyText(names)
          setEditorOpen(false)
        }}
        onOpenPrefix={() => {
          setEditorOpen(false)
          onOpenPrefix()
        }}
        onPreparePrefixDraft={onPreparePrefixDraft}
        onRemoveName={onRemoveName}
        onRemoveZeroHits={onRemoveZeroHits}
        onClearAll={onClearAll}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn("shrink-0", hero ? "h-12 w-12" : "h-9 w-9")}
            aria-label="Edit gene set as text"
            title="Edit gene set as text"
          >
            <Pencil className="h-4 w-4" />
          </Button>
        }
      />

      <span className="shrink-0 text-sm text-muted-foreground">in</span>
      <GenesTaxaPopover
        includeTaxa={includeTaxa}
        excludeTaxa={excludeTaxa}
        onApply={onApplyTaxa}
      />

      {trailing}
    </div>
  )
}
