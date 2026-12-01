"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { keepPreviousData, useInfiniteQuery, useQuery, type InfiniteData } from "@tanstack/react-query"
import { Check, ChevronDown, ChevronUp, Code, Dna, Layers, Pin, Workflow, X } from "lucide-react"
import { toast } from "sonner"

import { GenesDatabaseBrowser } from "@/components/genes/genes-database-browser"
import { GenesGeneDetail } from "@/components/genes/genes-gene-detail"
import { GenesSequencesButton } from "@/components/genes/genes-sequences-drawer"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { listAnnotationGenes, listFeatureTypes, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { AnnotationGeneRow, AnnotationGenesResponse } from "@/lib/api/xrefs-types"
import { isCurie } from "@/lib/genes/curie"
import { geneCategoryOf, GENE_CATEGORY_STYLE, type GeneCategory } from "@/lib/genes/gene-category"
import { splitFeatureTypes, unnamedLabel } from "@/lib/genes/feature-types"
import { MAX_PINS, pinIdFor, useCompareStore } from "@/lib/genes/compare-store"
import { formatBp } from "@/lib/genes/lengths"
import { pinInputFromGene } from "@/lib/genes/pin-gene"
import type { GenesSheetContext } from "@/lib/genes/sheet-context"
import { buildLociBody } from "@/lib/genes/sequences-download"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import type { PortalAnnotation } from "@/lib/types"
import { cn } from "@/lib/utils"

const PAGE = 50
const SKELETON_ROWS = 6
const SOURCE_CODE: Record<string, number> = { Ensembl: 1, GenBank: 2, RefSeq: 3 }

/** The Overview's icon for each gene category. */
const CATEGORY_ICON: Record<GeneCategory, typeof Code> = { coding: Code, non_coding: Layers, pseudogene: Workflow }

/** The description without Ensembl's "[Source:…]" tail. */
function description(g: AnnotationGeneRow): string {
  return g.prose ? g.prose.replace(/\s*\[Source:.*$/i, "").trim() : ""
}

function geneLabel(g: AnnotationGeneRow): string {
  return g.primary_name || g.matches?.[0]?.input || unnamedLabel(g.feature_type, g.local_id)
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
  const [withMatches, setWithMatches] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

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
  // Identifiers (`GO:0006915`) and names are searched separately; chips are all of one kind.
  const byCurie = chips.length > 0 && chips.every(isCurie)
  const mode: "prefix" | "names" | "curies" | "all" = prefix ? "prefix" : chips.length ? (byCurie ? "curies" : "names") : "all"
  const names = mode === "names" ? chips : null
  const curies = mode === "curies" ? chips : null

  // What the annotation lists beyond genes (alignment matches) stays out unless asked for.
  const typesQuery = useQuery({
    queryKey: ["genes-feature-types", annotationId],
    enabled: open,
    staleTime: 30 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => listFeatureTypes(annotationId, { signal }),
  })
  const split = useMemo(() => (typesQuery.data ? splitFeatureTypes(typesQuery.data.results) : null), [typesQuery.data])
  const typesSettled = typesQuery.isSuccess || typesQuery.isError
  const featureTypes = split && split.matchCount > 0 && !withMatches && split.geneTypes.length ? split.geneTypes : null

  const query = useInfiniteQuery<AnnotationGenesResponse, Error, InfiniteData<AnnotationGenesResponse, number>, unknown[], number>({
    queryKey: ["genes-sheet-genes", annotationId, (featureTypes ?? []).join(","), mode, prefix ?? "", (names ?? []).map((n) => n.toLowerCase()).sort().join(","), (curies ?? []).join(",")],
    enabled: open && typesSettled,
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
        { names: names ?? undefined, curies: curies ?? undefined, featureTypes, prefix: prefix ?? undefined, limit: PAGE, offset: pageParam },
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
    if (chips.length && isCurie(v) !== byCurie) {
      toast.message("Identifiers and names are searched separately", { description: "Remove the current ones to search the other kind." })
      return
    }
    if (!chips.some((c) => c.toLowerCase() === v.toLowerCase())) setChips([...chips, v])
    setText("")
  }

  const error = query.error
  const shardMissing = (error as { code?: string } | null)?.code === "shard_not_found" || /shard_not_found/.test(String((error as Error | null)?.message ?? ""))
  const allPinned = genes.length > 0 && genes.every((g) => pinned.has(pinIdFor(annotationId, g.local_id)))
  const listedIds = useMemo(() => genes.map((g) => g.local_id), [genes])

  // The next page loads as the end of the list comes into view; the button stays as a fallback.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasNextPage || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage()
      },
      { root: scrollRef.current, rootMargin: "200px" },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, genes.length])

  const showAll = () => {
    setChips([])
    setText("")
  }

  const statusText =
    query.isFetching && !genes.length
      ? "Searching…"
      : mode === "prefix"
        ? `${total.toLocaleString()} gene${total === 1 ? "" : "s"} start with “${prefix}”`
        : mode === "curies"
          ? `${total.toLocaleString()} gene${total === 1 ? "" : "s"} for ${chips.length} identifier${chips.length === 1 ? "" : "s"}`
          : mode === "names"
            ? `${total.toLocaleString()} gene${total === 1 ? "" : "s"} for ${chips.length} name${chips.length === 1 ? "" : "s"}`
            : `${total.toLocaleString()} genes in this annotation`

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4">
        <Card className="p-4 md:p-6">
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Dna className="h-5 w-5 text-primary" aria-hidden />
              <h4 className="text-sm font-semibold">Genes</h4>
            </div>
            <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
              {statusText}
              {text.trim() && !prefix ? " · Enter adds the name" : ""}
            </p>
          </div>

          <div className="space-y-6">
            <div>
              <h5 className="mb-4 text-xs font-medium text-foreground">Search</h5>
              <div className="space-y-3">
                <div
                  className="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring"
                  onClick={() => inputRef.current?.focus()}
                >
                  {chips.map((c) => (
                    <Badge key={c} variant="outline" className="gap-1 py-0 pr-0.5 font-mono text-xs">
                      {c}
                      <button
                        type="button"
                        className="flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Remove ${c}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setChips(chips.filter((x) => x !== c))
                        }}
                      >
                        <X className="h-3 w-3" aria-hidden />
                      </button>
                    </Badge>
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
                    placeholder={chips.length ? "Add a gene or a prefix" : "Search genes: TP53, seleno for a prefix, or GO:0006915"}
                    aria-label="Search the genes of this annotation"
                    className="h-7 min-w-[10rem] flex-1 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {split && split.matchCount > 0 ? (
                    <label className="mr-auto flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={withMatches}
                        onChange={(e) => setWithMatches(e.target.checked)}
                        className="h-4 w-4 accent-primary"
                      />
                      <span title="Alignment records such as cDNA_match: in the annotation file, but not genes">
                        Include {split.matchCount.toLocaleString()} alignment matches
                      </span>
                    </label>
                  ) : null}
                  <GenesDatabaseBrowser
                    annotationId={annotationId}
                    onPick={(curie) => {
                      if (chips.length && !byCurie) setChips([curie])
                      else if (!chips.some((c) => c.toLowerCase() === curie.toLowerCase())) setChips([...chips, curie])
                      setText("")
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5"
                    disabled={!genes.length || allPinned}
                    onClick={pinAll}
                    title="Pin every listed gene to compare it across annotations"
                  >
                    {allPinned ? <Check className="h-4 w-4" aria-hidden /> : <Pin className="h-4 w-4" aria-hidden />}
                    {allPinned ? "All pinned" : genes.length > 1 ? `Pin ${genes.length}` : "Pin gene"}
                  </Button>
                  <GenesSequencesButton
                    label={`Get sequences for ${genes.length} listed genes`}
                    buttonText={genes.length ? `Sequences · ${genes.length}` : "Sequences"}
                    idPrefix="sheet-all"
                    disabled={!genes.length}
                    buildBody={(seq) => buildLociBody(annotationId, listedIds, seq)}
                    note={genes.length < total ? `Only the ${genes.length} listed genes; load more to include the rest.` : undefined}
                  />
                </div>
              </div>
            </div>

            <div>
              <h5 className="mb-4 text-xs font-medium text-foreground">
                {mode === "all" ? "All genes" : "Results"}
                {total ? ` (${total.toLocaleString()})` : ""}
              </h5>
              {query.isLoading ? (
                <div aria-busy="true" aria-label="Loading genes" className="space-y-3">
                  {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                    <Card key={i} className="flex items-center gap-3 border-2 p-4">
                      <div className="h-9 w-9 rounded-lg bg-muted motion-safe:animate-pulse" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-28 rounded bg-muted motion-safe:animate-pulse" />
                        <div className="h-2.5 w-56 max-w-full rounded bg-muted/70 motion-safe:animate-pulse" />
                      </div>
                    </Card>
                  ))}
                </div>
              ) : shardMissing ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Gene names are not available for this annotation yet, so it cannot be searched here.
                </p>
              ) : error ? (
                <p className="py-8 text-center text-sm text-destructive">{xrefsErrorMessage(error)}</p>
              ) : !genes.length ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  <Dna className="mx-auto mb-2 h-8 w-8 opacity-50" aria-hidden />
                  <p>
                    {mode === "all"
                      ? "No genes were read for this annotation."
                      : "No gene in this annotation matches. Names are matched by symbol or alias; a prefix needs 3 letters."}
                  </p>
                  {mode !== "all" ? (
                    <Button type="button" variant="outline" size="sm" className="mt-3 h-8" onClick={showAll}>
                      Show all genes
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-3">
                  {genes.map((gene) => {
                    const name = geneLabel(gene)
                    const isOpen = openId === gene.local_id
                    const isPinned = pinned.has(pinIdFor(annotationId, gene.local_id))
                    const span = gene.end - gene.start + 1
                    const alias = context?.aliasNames.some((a) => a.toLowerCase() === name.toLowerCase())
                    const category = geneCategoryOf({ feature_type: gene.feature_type, biotype: gene.biotype })
                    const cat = GENE_CATEGORY_STYLE[category]
                    const CatIcon = CATEGORY_ICON[category]
                    return (
                      <Card
                        key={gene.local_id}
                        className={cn("border-2 transition-all duration-200 hover:shadow-md", cat.borderClass, isOpen && "shadow-sm")}
                      >
                        <div className="flex items-start gap-1 pr-2">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? "Collapse" : "Expand"} ${name} details`}
                            onClick={() => setOpenId(isOpen ? null : gene.local_id)}
                            className="flex min-w-0 flex-1 items-start gap-3 rounded-lg p-4 text-left transition-colors hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className={cn("shrink-0 rounded-lg p-2 transition-colors", cat.bgClass)}>
                              <CatIcon className={cn("h-5 w-5", cat.textClass)} aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="mb-1.5 flex flex-wrap items-center gap-2">
                                <span className={cn("text-sm font-semibold", cat.textClass)}>{name}</span>
                                {gene.biotype ? (
                                  <Badge variant="outline" className="text-xs font-semibold">
                                    {gene.biotype.replace(/_/g, " ")}
                                  </Badge>
                                ) : null}
                                {alias ? (
                                  <Badge variant="secondary" className="text-xs" title="Found by an alias, not its symbol">
                                    alias
                                  </Badge>
                                ) : null}
                              </span>
                              {description(gene) ? (
                                <span className="mb-1.5 block truncate text-xs text-muted-foreground" title={gene.prose ?? undefined}>
                                  {description(gene)}
                                </span>
                              ) : null}
                              <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                                <span>
                                  Length: <span className="font-mono font-medium">{formatBp(span)}</span>
                                </span>
                                <span className="min-w-0 truncate">
                                  Locus:{" "}
                                  <span className="font-mono font-medium">
                                    {gene.seqid}:{gene.start.toLocaleString()}–{gene.end.toLocaleString()} ({gene.strand ?? "."})
                                  </span>
                                </span>
                              </span>
                            </span>
                            {isOpen ? (
                              <ChevronUp className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                            ) : (
                              <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                            )}
                          </button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className={cn("mt-3 h-9 w-9 shrink-0", isPinned ? "text-primary hover:text-primary" : "text-muted-foreground")}
                            onClick={() => toggle(gene, isPinned)}
                            aria-pressed={isPinned}
                            aria-label={`${isPinned ? "Unpin" : "Pin"} ${name}`}
                            title={isPinned ? "Pinned · click to unpin" : "Pin to compare (longest transcript)"}
                          >
                            <Pin className={cn("h-4 w-4", isPinned && "fill-current")} aria-hidden />
                          </Button>
                        </div>
                        {isOpen ? (
                          <GenesGeneDetail
                            annotationId={annotationId}
                            gene={gene}
                            actions={
                              <GenesSequencesButton
                                label={`Get sequences of ${name}`}
                                buttonText="Sequences"
                                idPrefix={`sheet-${gene.local_id}`}
                                buildBody={(seq) => buildLociBody(annotationId, [gene.local_id], seq)}
                              />
                            }
                          />
                        ) : null}
                      </Card>
                    )
                  })}
                  {query.hasNextPage ? (
                    <div ref={sentinelRef} className="flex justify-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8"
                        disabled={query.isFetchingNextPage}
                        onClick={() => void query.fetchNextPage()}
                      >
                        {query.isFetchingNextPage ? "Loading…" : `Show ${Math.min(PAGE, total - genes.length).toLocaleString()} more (${(total - genes.length).toLocaleString()} left)`}
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>

      {pins.length ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-2.5">
          <p className="text-sm" role="status">
            <span className="font-medium tabular-nums">{pins.length}</span>
            <span className="text-muted-foreground"> pinned of {MAX_PINS}</span>
          </p>
          <Button type="button" size="sm" className="h-8" onClick={openCompare}>
            Open compare
          </Button>
        </div>
      ) : null}
    </div>
  )
}
