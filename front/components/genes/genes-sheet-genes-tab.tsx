"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { keepPreviousData, useInfiniteQuery, type InfiniteData } from "@tanstack/react-query"
import { Check, ChevronRight, Loader2, Pin, Search, X } from "lucide-react"
import { toast } from "sonner"

import { GenesAnnotationDetail } from "@/components/genes/genes-annotation-detail"
import { GenesSequencesButton } from "@/components/genes/genes-sequences-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { listAnnotationGenes, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { AnnotationGeneRow, AnnotationGenesResponse } from "@/lib/api/xrefs-types"
import { MAX_PINS, pinIdFor, useCompareStore } from "@/lib/genes/compare-store"
import { formatBp } from "@/lib/genes/lengths"
import { pinInputFromGene } from "@/lib/genes/pin-gene"
import type { GenesSheetContext } from "@/lib/genes/sheet-context"
import { buildLociBody } from "@/lib/genes/sequences-download"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import type { PortalAnnotation } from "@/lib/types"
import { cn } from "@/lib/utils"

const PAGE = 50
const SOURCE_CODE: Record<string, number> = { Ensembl: 1, GenBank: 2, RefSeq: 3 }

function geneLabel(g: AnnotationGeneRow): string {
  return g.primary_name || g.matches?.[0]?.input || `gene ${g.local_id}`
}

interface GenesSheetGenesTabProps {
  annotation: PortalAnnotation
  context: GenesSheetContext | null
  open: boolean
}

/**
 * The sheet's Genes tab: search the genes of this annotation (starts on the page's query), pin
 * them, read their structure and cross-references, and download their sequences.
 */
export function GenesSheetGenesTab({ annotation, context, open }: GenesSheetGenesTabProps) {
  const router = useRouter()
  const annotationId = annotation.annotation_id
  const species = annotation.organism_name || "this species"
  const source = SOURCE_CODE[annotation.source_file_info?.source_database ?? ""] ?? 0

  const [chips, setChips] = useState<string[]>(context?.names ?? [])
  const [text, setText] = useState("")
  const [openId, setOpenId] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // A new annotation or a new query from the page starts the search again.
  const contextKey = `${annotationId}|${(context?.names ?? []).join(",")}|${context?.focus ?? ""}`
  useEffect(() => {
    setChips(context?.names ?? [])
    setText("")
    setOpenId(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKey, open])

  const stem = useDebouncedValue(text.trim().replace(/\*+$/, "").toLowerCase(), 250)
  const prefix = stem.length >= 3 ? stem : null
  const mode: "prefix" | "names" | "all" = prefix ? "prefix" : chips.length ? "names" : "all"
  const names = mode === "names" ? chips : null

  const query = useInfiniteQuery<AnnotationGenesResponse, Error, InfiniteData<AnnotationGenesResponse, number>, unknown[], number>({
    queryKey: ["genes-sheet-genes", annotationId, mode, prefix ?? "", (names ?? []).map((n) => n.toLowerCase()).sort().join(",")],
    enabled: open,
    placeholderData: keepPreviousData,
    staleTime: 10 * 60 * 1000,
    retry: false,
    initialPageParam: 0,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((s, p) => s + p.results.length, 0)
      return loaded < last.total ? loaded : undefined
    },
    queryFn: ({ signal, pageParam }) =>
      listAnnotationGenes(
        annotationId,
        { names: names ?? undefined, prefix: prefix ?? undefined, limit: PAGE, offset: pageParam },
        { signal },
      ),
  })

  const genes = useMemo(() => {
    const all = query.data?.pages.flatMap((p) => p.results) ?? []
    if (mode !== "names") return all
    // Name searches list the genes in the order of the names, as the page's query has them.
    const order = new Map(chips.map((c, i) => [c.toLowerCase(), i]))
    const rank = (g: AnnotationGeneRow) => {
      const hits = [g.matches?.[0]?.input, g.primary_name].map((n) => order.get((n ?? "").toLowerCase()))
      return hits.find((i) => i != null) ?? order.size
    }
    return [...all].sort((a, b) => rank(a) - rank(b))
  }, [query.data, mode, chips])
  const total = query.data?.pages[0]?.total ?? 0

  // The gene asked for on arrival opens once it is listed.
  useEffect(() => {
    const focus = context?.focus?.toLowerCase()
    if (!focus) return
    const hit = genes.find((g) => geneLabel(g).toLowerCase() === focus)
    if (hit) setOpenId(hit.local_id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genes.length, context?.focus, annotationId])

  const pins = useCompareStore((s) => s.pins)
  const togglePin = useCompareStore((s) => s.togglePin)
  const pinMany = useCompareStore((s) => s.pinMany)
  const pinned = useMemo(() => new Set(pins.map((p) => p.id)), [pins])

  const openCompare = () => router.push("/genes/compare")
  const toastPinned = (what: string) => toast.message(what, { action: { label: "Open compare", onClick: openCompare } })

  const toggle = (gene: AnnotationGeneRow, isPinned: boolean) => {
    const name = geneLabel(gene)
    const input = pinInputFromGene(annotationId, species, source, gene, name)
    if (!input) return
    if (!togglePin(input)) {
      toast.error(`The comparison is full (${MAX_PINS} gene models)`)
      return
    }
    if (!isPinned) toastPinned(`Pinned ${name} of ${species}`)
  }

  const pinAll = () => {
    const inputs = genes
      .map((g) => pinInputFromGene(annotationId, species, source, g, geneLabel(g)))
      .filter((x): x is NonNullable<typeof x> => x != null)
    const { added, truncated } = pinMany(inputs)
    if (truncated) toast.error(`Pinned ${added}; the comparison holds ${MAX_PINS} gene models at most`)
    else if (added) toastPinned(`Pinned ${added} gene${added === 1 ? "" : "s"} of ${species}`)
    else toast.message("Those genes are already pinned")
  }

  const addChip = () => {
    const v = text.trim().replace(/\*+$/, "")
    if (!v) return
    if (!chips.some((c) => c.toLowerCase() === v.toLowerCase())) setChips([...chips, v])
    setText("")
  }

  const error = query.error
  const shardMissing = (error as { code?: string } | null)?.code === "shard_not_found" || /shard_not_found/.test(String((error as Error | null)?.message ?? ""))
  const allPinned = genes.length > 0 && genes.every((g) => pinned.has(pinIdFor(annotationId, g.local_id)))
  const listedIds = useMemo(() => genes.map((g) => g.local_id), [genes])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-2 border-b border-border px-4 py-3">
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring"
          onClick={() => inputRef.current?.focus()}
        >
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          {chips.map((c) => (
            <span key={c} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs uppercase">
              {c}
              <button
                type="button"
                className="rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Remove ${c}`}
                onClick={(e) => {
                  e.stopPropagation()
                  setChips(chips.filter((x) => x !== c))
                }}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <Input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                addChip()
              } else if (e.key === "Backspace" && !text && chips.length) {
                setChips(chips.slice(0, -1))
              }
            }}
            placeholder={chips.length ? "Add a gene or a prefix" : "Search genes: TP53, or seleno for a prefix"}
            aria-label="Search the genes of this annotation"
            className="h-7 min-w-[10rem] flex-1 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-xs text-muted-foreground" role="status" aria-live="polite">
            {query.isFetching && !genes.length
              ? "Searching…"
              : mode === "prefix"
                ? `${total.toLocaleString()} gene${total === 1 ? "" : "s"} start with “${prefix}”`
                : mode === "names"
                  ? `${total.toLocaleString()} gene${total === 1 ? "" : "s"} for ${chips.length} name${chips.length === 1 ? "" : "s"}`
                  : `${total.toLocaleString()} genes in this annotation`}
            {text.trim() && !prefix ? " · Enter adds the name" : ""}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            disabled={!genes.length || allPinned}
            onClick={pinAll}
            title="Pin every listed gene to compare it across annotations"
          >
            <Pin className="h-4 w-4" aria-hidden />
            {allPinned ? "All pinned" : `Pin ${genes.length > 1 ? "all " + genes.length : "gene"}`}
          </Button>
          <GenesSequencesButton
            label={`Get sequences for ${genes.length} listed`}
            idPrefix="sheet-all"
            disabled={!genes.length}
            buildBody={(seq) => buildLociBody(annotationId, listedIds, seq)}
            note={genes.length < total ? `Only the ${genes.length} listed genes; load more to include the rest.` : undefined}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.isLoading ? (
          <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading genes…
          </p>
        ) : shardMissing ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Gene names are not available for this annotation yet, so it cannot be searched here.
          </p>
        ) : error ? (
          <p className="px-4 py-6 text-sm text-destructive">{xrefsErrorMessage(error)}</p>
        ) : !genes.length ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            {mode === "all" ? "No genes were read for this annotation." : "No gene matches. Names are matched by symbol or alias."}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border/60">
              {genes.map((gene) => {
                const name = geneLabel(gene)
                const isOpen = openId === gene.local_id
                const isPinned = pinned.has(pinIdFor(annotationId, gene.local_id))
                const span = gene.end - gene.start + 1
                const alias = context?.aliasNames.some((a) => a.toLowerCase() === name.toLowerCase())
                return (
                  <li key={gene.local_id}>
                    <div className={cn("flex items-start gap-2 px-4 py-2", isOpen && "bg-muted/40")}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenId(isOpen ? null : gene.local_id)}
                        className="flex min-w-0 flex-1 items-start gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ChevronRight
                          className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")}
                          aria-hidden
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold uppercase">{name}</span>
                            <span className="text-xs tabular-nums text-muted-foreground">{formatBp(span)}</span>
                            {alias ? <span className="text-xs text-muted-foreground">· alias only</span> : null}
                          </span>
                          <span className="block truncate text-xs tabular-nums text-muted-foreground">
                            {gene.seqid}:{gene.start.toLocaleString()}–{gene.end.toLocaleString()} ({gene.strand ?? "."})
                            {gene.biotype ? ` · ${gene.biotype}` : ""}
                          </span>
                        </span>
                      </button>
                      <Button
                        type="button"
                        size="sm"
                        variant={isPinned ? "ghost" : "outline"}
                        className={cn("h-7 shrink-0 gap-1 px-2 text-xs", isPinned && "text-primary hover:text-primary")}
                        onClick={() => toggle(gene, isPinned)}
                        aria-pressed={isPinned}
                        aria-label={`${isPinned ? "Unpin" : "Pin"} ${name}`}
                        title={isPinned ? "Pinned · click to unpin" : "Pin to compare (longest transcript)"}
                      >
                        {isPinned ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Pin className="h-3.5 w-3.5" aria-hidden />}
                        {isPinned ? "Pinned" : "Pin"}
                      </Button>
                      <GenesSequencesButton
                        label={`Get sequences of ${name}`}
                        idPrefix={`sheet-${gene.local_id}`}
                        compact
                        buttonText="Sequences"
                        buildBody={(seq) => buildLociBody(annotationId, [gene.local_id], seq)}
                      />
                    </div>
                    {isOpen ? (
                      <div className="border-t border-border/40">
                        <GenesAnnotationDetail
                          adapter={null}
                          target={{ annotationId, localId: gene.local_id, species, source }}
                          activeNames={[]}
                          termCount={0}
                          onToggleGene={(id) => setOpenId(id)}
                          hideSiblings
                        />
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            {query.hasNextPage ? (
              <div className="flex justify-center border-t border-border/60 p-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  {query.isFetchingNextPage ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  Load more ({(total - genes.length).toLocaleString()} left)
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
