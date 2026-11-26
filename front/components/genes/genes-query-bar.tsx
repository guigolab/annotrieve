"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pencil, Search, X } from "lucide-react";

import { GenesGeneSetEditor } from "@/components/genes/genes-gene-set-editor";
import { GenesPrefixPreview } from "@/components/genes/genes-prefix-preview";
import { GenesTaxaPopover } from "@/components/genes/genes-taxa-popover";
import { Button } from "@/components/ui/button";
import type { HitTerm } from "@/lib/api/xrefs-types";
import type { ResolvedTerm } from "@/lib/genes/adapter";
import { buildGeneSetEditorRows } from "@/lib/genes/gene-set";
import { MAX_NAMES_GET } from "@/lib/genes/prefix";
import type { SelectedTaxon } from "@/lib/genes/taxa";
import { isPrefixTerm, tokenizeGeneQuery } from "@/lib/genes/tokenize";
import { useGeneDraft } from "@/lib/hooks/use-gene-set-input";
import { cn } from "@/lib/utils";

/** Chips shown before the rest collapse into "+N" (which opens the editor). */
const MAX_CHIPS = 10;
/** On phones only this many chips show; the rest collapse into "+N more". */
const MOBILE_CHIPS = 3;

export interface GenesQueryBarProps {
  queryText: string;
  onQueryTextChange: (text: string) => void;
  /** Enter: add what was typed (exact names and valid prefixes). */
  onCommitDraft: () => void;
  /** Keep a prefix as one term (`seleno` -> `seleno*`). */
  onKeepPrefix: (stem: string) => void;
  /** Open the prefix sheet to pick individual names. */
  onOpenPrefix: () => void;
  onPasteCommit: (pasted: string) => boolean;
  queryNames: string[];
  nameCount: number;
  hitTerms: HitTerm[];
  activeTerms: ResolvedTerm[];
  onApplyText: (names: string[]) => void;
  onPreparePrefixDraft: (draft: string) => void;
  onRemoveName: (name: string) => void;
  onRemoveZeroHits: (names: string[]) => void;
  onClearAll: () => void;
  includeTaxa: SelectedTaxon[];
  excludeTaxa: SelectedTaxon[];
  onApplyTaxa: (include: SelectedTaxon[], exclude: SelectedTaxon[]) => void;
  includeTaxids: number[];
  excludeTaxids: number[];
  /** Increment to open the gene-set editor (e.g. zero-hit Review). */
  editorOpenSignal?: number;
  /** Right-aligned content, for example the result count and the Export menu. */
  trailing?: ReactNode;
  className?: string;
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
  className,
}: GenesQueryBarProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  /** First Backspace on an empty field arms the last chip; the second removes it. */
  const [armed, setArmed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const draftEmpty = !queryText.trim();
  const lastName = queryNames[queryNames.length - 1];
  const atLimit = nameCount >= MAX_NAMES_GET;

  useEffect(() => {
    if (editorOpenSignal > 0) setEditorOpen(true);
  }, [editorOpenSignal]);

  const rowById = useMemo(
    () =>
      new Map(
        buildGeneSetEditorRows(queryNames, hitTerms, activeTerms).map((r) => [
          r.id,
          r,
        ]),
      ),
    [queryNames, hitTerms, activeTerms],
  );
  const resolved = hitTerms.length > 0;
  const shown = queryNames.slice(0, MAX_CHIPS);
  const hidden = queryNames.length - shown.length;

  const tokens = tokenizeGeneQuery(queryText);
  const wildcard = tokens.find((t) => t.includes("*")) ?? null;
  const previewToken =
    focused && wildcard && tokens.length === 1 ? wildcard : null;
  const previewStem =
    previewToken?.replace(/\*+$/, "").trim().toLowerCase() ?? "";

  return (
    <div className={cn("relative min-w-0", className)}>
      <div>
        <div
          className={cn(
            "flex min-h-9 items-center gap-2 rounded-md border border-border bg-background py-1 pl-2.5 pr-1 transition-shadow",
            "focus-within:ring-2 focus-within:ring-ring/40",
          )}
          onClick={(e) => {
            // Only plain clicks on the field's own background focus the input. Clicks that
            // bubble from buttons (scope, edit, chips) or from popovers rendered in a portal
            // (React bubbles those too) must not steal focus, or the popover dismisses itself.
            const target = e.target as HTMLElement;
            if (!e.currentTarget.contains(target)) return;
            if (target.closest("button, input, textarea, a")) return;
            inputRef.current?.focus();
          }}
        >
          <Search
            className="h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          {/* Phone: chips on one line that scrolls sideways; wider screens wrap. */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] sm:flex-wrap">
            {shown.map((name, chipIndex) => {
              const row = rowById.get(name.toLowerCase());
              const zero = resolved && row?.zeroHits;
              const isArmed = armed && name === lastName;
              return (
                <span
                  key={name}
                  className={cn(
                    "inline-flex max-w-[11rem] items-center gap-1.5 rounded-sm bg-muted/70 px-1.5 py-0.5 text-xs font-medium",
                    chipIndex >= MOBILE_CHIPS && "max-sm:hidden",
                    zero &&
                      "text-muted-foreground line-through decoration-muted-foreground/50",
                    isArmed && "ring-2 ring-primary/60",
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
                  {zero ? (
                    <>
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                        aria-hidden
                      />
                      <span className="sr-only">No annotations for</span>
                    </>
                  ) : null}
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
                      e.stopPropagation();
                      onRemoveName(name);
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
            {queryNames.length > MOBILE_CHIPS && hidden <= 0 ? (
              <button
                type="button"
                className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted/50 sm:hidden"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditorOpen(true);
                }}
              >
                +{queryNames.length - MOBILE_CHIPS} more
              </button>
            ) : null}
            {hidden > 0 ? (
              <button
                type="button"
                className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted/50"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditorOpen(true);
                }}
              >
                +{hidden} more
              </button>
            ) : null}
            <input
              ref={inputRef}
              value={queryText}
              onChange={(e) => {
                setArmed(false);
                onQueryTextChange(e.target.value);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                setArmed(false);
                // Do not silently drop typed exact names. Wildcards stay as drafts: the
                // prefix preview/sheet is driven by them and must survive this blur.
                if (!draftEmpty && !queryText.includes("*")) onCommitDraft();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (!draftEmpty) onCommitDraft();
                } else if (
                  e.key === "Backspace" &&
                  draftEmpty &&
                  queryNames.length
                ) {
                  if (armed) {
                    setArmed(false);
                    onRemoveName(queryNames[queryNames.length - 1]!);
                  } else {
                    setArmed(true);
                  }
                } else if (e.key === "Escape") {
                  if (armed) setArmed(false);
                  else inputRef.current?.blur();
                } else if (armed) {
                  setArmed(false);
                }
              }}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                if (text && onPasteCommit(text)) e.preventDefault();
              }}
              placeholder={
                queryNames.length
                  ? "Add genes…"
                  : "Type a gene (BRCA1) or prefix (seleno*) and press Enter"
              }
              aria-label="Add gene names"
              className="min-w-[8rem] flex-1 bg-transparent py-0.5 text-sm outline-none placeholder:text-muted-foreground"
            />
            {!draftEmpty && !queryText.includes("*") ? (
              <kbd className="hidden shrink-0 rounded border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground sm:inline">
                Enter to add
              </kbd>
            ) : null}
          </div>
          {queryNames.length > 0 && nameCount >= MAX_NAMES_GET * 0.8 ? (
            <span
              className={cn(
                "shrink-0 text-xs tabular-nums text-muted-foreground",
                nameCount >= MAX_NAMES_GET * 0.9 && "font-medium text-amber-600",
              )}
              title={`Up to ${MAX_NAMES_GET} genes`}
            >
              {nameCount}/{MAX_NAMES_GET}
            </span>
          ) : null}
          <span className="h-5 w-px shrink-0 bg-border" aria-hidden />
          <GenesTaxaPopover
            includeTaxa={includeTaxa}
            excludeTaxa={excludeTaxa}
            onApply={onApplyTaxa}
          />
          <GenesGeneSetEditor
            open={editorOpen}
            onOpenChange={setEditorOpen}
            queryNames={queryNames}
            hitTerms={hitTerms}
            activeTerms={activeTerms}
            onApplyText={(names) => {
              onApplyText(names);
              setEditorOpen(false);
            }}
            onOpenPrefix={() => {
              setEditorOpen(false);
              onOpenPrefix();
            }}
            onPreparePrefixDraft={onPreparePrefixDraft}
            onRemoveName={onRemoveName}
            onRemoveZeroHits={onRemoveZeroHits}
            onClearAll={onClearAll}
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 gap-1.5 px-2 text-xs text-muted-foreground"
                title="Edit the gene set as text"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden />
                <span className="hidden sm:inline">Edit as text</span>
                <span className="sr-only sm:hidden">Edit as text</span>
              </Button>
            }
          />
        </div>

        {atLimit ? (
          <p className="mt-1 text-xs text-muted-foreground" role="status">
            Gene limit reached ({MAX_NAMES_GET}). Remove a gene to add another.
          </p>
        ) : null}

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
    </div>
  );
}

/**
 * `GenesQueryBar` wired to the draft text in the store. The draft changes on every
 * keystroke, so subscribing here (not in the page) keeps typing from re-rendering the
 * results underneath.
 */
export function GenesQueryBarConnected(
  props: Omit<GenesQueryBarProps, "queryText" | "nameCount">,
) {
  const { queryText, nameCount } = useGeneDraft();
  return (
    <GenesQueryBar {...props} queryText={queryText} nameCount={nameCount} />
  );
}
