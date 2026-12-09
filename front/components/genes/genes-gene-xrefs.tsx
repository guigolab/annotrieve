"use client"

import { useMemo, useState } from "react"
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query"
import { Check, Copy, ExternalLink } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { listGeneXrefs, xrefsErrorMessage } from "@/lib/api/xrefs"
import type { GeneXrefNamespace, GeneXrefRow, GeneXrefsResponse } from "@/lib/api/xrefs-types"
import { accessionToCurie } from "@/lib/genes/curie"
import { xrefUrl } from "@/lib/genes/xref-links"
import { groupNamespaces, namespaceLabel as nsLabel, type NamespaceGroupId } from "@/lib/genes/namespace-groups"
import { cn } from "@/lib/utils"

/** Rows per request; the server's maximum. */
const PAGE = 200
/** Accessions shown per database before "Show all". */
const SHOWN = 12

type Level = "all" | 0 | 1 | 2

const LEVELS: { id: 0 | 1 | 2; label: string; help: string }[] = [
  { id: 0, label: "Gene", help: "Found on the gene itself" },
  { id: 1, label: "Transcript", help: "Found on a transcript of the gene" },
  { id: 2, label: "CDS", help: "Found on a coding sequence of the gene" },
]

const GROUP_LABELS: Record<NamespaceGroupId, string> = {
  identity: "Identity",
  domains: "Domains and ontology",
  uniprot: "UniProt",
  model: "Model organism and community",
  eggnog: "eggNOG and COG",
  other: "Other databases",
}

const GROUP_ORDER: NamespaceGroupId[] = ["identity", "domains", "uniprot", "model", "eggnog", "other"]

const NO_ROWS: GeneXrefRow[] = []

function tooltip(x: GeneXrefRow): string {
  const level = x.via_level != null ? LEVELS[x.via_level]?.help : null
  return [x.display || `${x.namespace}:${x.accession}`, x.origin ? `origin: ${x.origin}` : null, level]
    .filter(Boolean)
    .join(" · ")
}

/** One identifier: click copies it as `database:accession`; the arrow opens it in its own database. */
function XrefChip({ x, copied, onCopy }: { x: GeneXrefRow; copied: boolean; onCopy: () => void }) {
  const url = xrefUrl(x.namespace, x.accession)
  const curie = accessionToCurie(x.namespace, x.accession)
  const site = /^ensembl/i.test(x.namespace) ? "Ensembl" : nsLabel(x.namespace)
  const label = (
    <>
      <span className="min-w-0 truncate font-mono">{x.accession}</span>
      {x.display && x.display !== x.accession ? (
        <span className="min-w-0 max-w-[14rem] truncate text-muted-foreground">{x.display}</span>
      ) : null}
    </>
  )
  const copyIcon = copied ? (
    <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden />
  ) : (
    <Copy className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
  )
  const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
  // A database we know: the identifier opens its page in a new tab, and a small button copies it.
  // One we do not know: the identifier copies.
  return (
    <span className="inline-flex max-w-full items-stretch overflow-hidden rounded-md border border-border bg-background text-xs">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title={`Open ${x.accession} in ${site} (new tab)`}
          aria-label={`Open ${x.accession} in ${site}, new tab`}
          className={cn("inline-flex min-w-0 items-center gap-1.5 px-2 py-0.5 hover:bg-muted/60", ring)}
        >
          {label}
          <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
        </a>
      ) : null}
      <button
        type="button"
        onClick={onCopy}
        title={url ? `Copy ${curie}` : tooltip(x)}
        aria-label={`Copy ${curie}`}
        className={cn(
          "inline-flex min-w-0 items-center gap-1.5 text-left hover:bg-muted/60",
          url ? "shrink-0 border-l border-border px-1.5" : "px-2 py-0.5",
          ring,
        )}
      >
        {url ? null : label}
        {copyIcon}
      </button>
    </span>
  )
}

/** One database: its name and count, a few identifiers, and the rest on request. */
function NamespaceRow({
  annotationId,
  localId,
  ns,
  count,
  baseRows,
  level,
  canFilter,
  copied,
  onCopy,
}: {
  annotationId: string
  localId: number
  ns: string
  count: number
  baseRows: GeneXrefRow[]
  level: Level
  /** The server can answer for this database alone. */
  canFilter: boolean
  copied: string | null
  onCopy: (x: GeneXrefRow) => void
}) {
  const [all, setAll] = useState(false)
  // Every row of the database, fetched only once asked for and only when the first pages lack some.
  const needsFetch = all && canFilter && baseRows.length < count
  const full = useInfiniteQuery<GeneXrefsResponse, Error, { rows: GeneXrefRow[] }, unknown[], number>({
    queryKey: ["genes-xrefs-ns", annotationId, localId, ns, level],
    enabled: needsFetch,
    initialPageParam: 0,
    staleTime: 5 * 60 * 1000,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((s, p) => s + p.results.length, 0)
      return loaded < last.total ? loaded : undefined
    },
    queryFn: ({ signal, pageParam }) =>
      listGeneXrefs(annotationId, localId, { namespace: ns, level: level === "all" ? undefined : level, limit: PAGE, offset: pageParam }, { signal }),
    select: (d) => ({ rows: d.pages.flatMap((p) => p.results) }),
  })
  const rows = needsFetch && full.data ? full.data.rows : baseRows
  const shown = all ? rows : rows.slice(0, SHOWN)
  const total = Math.max(count, rows.length)
  const hidden = total - shown.length

  return (
    <div className="grid gap-x-4 gap-y-1.5 py-2 sm:grid-cols-[8.5rem_1fr]">
      <p className="flex items-baseline gap-1.5 text-xs">
        <span className="font-medium">{nsLabel(ns)}</span>
        <span className="tabular-nums text-muted-foreground">{total.toLocaleString()}</span>
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {shown.map((x) => (
          <XrefChip
            key={`${x.accession}:${x.origin ?? ""}:${x.via_level ?? ""}`}
            x={x}
            copied={copied === accessionToCurie(x.namespace, x.accession)}
            onCopy={() => onCopy(x)}
          />
        ))}
        {hidden > 0 && !all ? (
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setAll(true)}>
            Show all {total.toLocaleString()}
          </Button>
        ) : null}
        {all && total > SHOWN ? (
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setAll(false)}>
            Show fewer
          </Button>
        ) : null}
        {all && full.hasNextPage ? (
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={full.isFetchingNextPage} onClick={() => void full.fetchNextPage()}>
            {full.isFetchingNextPage ? "Loading…" : `Load ${Math.min(PAGE, total - rows.length)} more`}
          </Button>
        ) : null}
        {needsFetch && full.isFetching && !full.data ? <span className="text-xs text-muted-foreground">Loading…</span> : null}
        {full.error ? <span className="text-xs text-destructive">{xrefsErrorMessage(full.error)}</span> : null}
      </div>
    </div>
  )
}

interface GenesGeneXrefsProps {
  annotationId: string
  localId: number
}

/**
 * Every identifier of a gene, grouped by database, with the level filter (gene, transcript, CDS).
 * The counts come from the server's per-database summary; the identifiers load a page at a time
 * and a database that has more than the first pages hold is fetched alone when opened.
 */
export function GenesGeneXrefs({ annotationId, localId }: GenesGeneXrefsProps) {
  const [level, setLevel] = useState<Level>("all")
  const [copied, setCopied] = useState<string | null>(null)

  const query = useInfiniteQuery<GeneXrefsResponse, Error, { rows: GeneXrefRow[]; summary: GeneXrefNamespace[] | null; total: number }, unknown[], number>({
    queryKey: ["genes-xrefs", annotationId, localId, level],
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    staleTime: 5 * 60 * 1000,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((s, p) => s + p.results.length, 0)
      return loaded < last.total ? loaded : undefined
    },
    queryFn: ({ signal, pageParam }) =>
      listGeneXrefs(annotationId, localId, { level: level === "all" ? undefined : level, limit: PAGE, offset: pageParam }, { signal }),
    select: (d) => ({
      rows: d.pages.flatMap((p) => p.results),
      summary: d.pages[0]?.namespaces ?? null,
      total: d.pages[0]?.total ?? 0,
    }),
  })

  const rows = query.data?.rows ?? NO_ROWS
  const serverSummary = query.data?.summary ?? null

  // Per database: the count the server gives (over the whole gene), or what the loaded rows show.
  const namespaces = useMemo(() => {
    const byNs = new Map<string, GeneXrefRow[]>()
    for (const x of rows) byNs.set(x.namespace, [...(byNs.get(x.namespace) ?? []), x])
    const counts = new Map<string, number>()
    if (serverSummary) {
      for (const n of serverSummary) {
        const c = level === "all" ? n.count : (n.by_level?.[String(level)] ?? 0)
        if (c > 0) counts.set(n.namespace, c)
      }
    } else {
      for (const [ns, list] of byNs) counts.set(ns, list.length)
    }
    return { byNs, counts }
  }, [rows, serverSummary, level])

  const groups = useMemo(
    () => groupNamespaces([...namespaces.counts.entries()].map(([namespace, accession_count]) => ({ namespace, accession_count }))),
    [namespaces],
  )

  // How many identifiers each level has, to offer only the filters that change the list.
  const levelCounts = useMemo(() => {
    if (!serverSummary) return null
    const out = { 0: 0, 1: 0, 2: 0 }
    for (const n of serverSummary) for (const l of [0, 1, 2] as const) out[l] += n.by_level?.[String(l)] ?? 0
    return out
  }, [serverSummary])
  const offeredLevels = levelCounts ? LEVELS.filter((l) => levelCounts[l.id] > 0) : []

  const onCopy = async (x: GeneXrefRow) => {
    const curie = accessionToCurie(x.namespace, x.accession)
    try {
      await navigator.clipboard.writeText(curie)
      setCopied(curie)
      window.setTimeout(() => setCopied(null), 1200)
    } catch {
      /* ignore */
    }
  }

  if (query.isLoading && !rows.length) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading xrefs">
        <div className="h-3 w-24 rounded bg-muted motion-safe:animate-pulse" />
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-6 w-24 rounded-md bg-muted motion-safe:animate-pulse" />
          ))}
        </div>
      </div>
    )
  }
  if (query.error && !rows.length) return <p className="text-xs text-destructive">{xrefsErrorMessage(query.error)}</p>
  if (!rows.length && level === "all") return <p className="text-xs text-muted-foreground">No xrefs for this gene.</p>

  const canFilter = serverSummary != null

  return (
    <div className="space-y-3">
      {offeredLevels.length > 1 ? (
        <div role="group" aria-label="Found at" className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Found at</span>
          {([{ id: "all" as const, label: "All", help: "Every xref", n: serverSummary?.reduce((t, n) => t + n.count, 0) ?? 0 }, ...offeredLevels.map((l) => ({ ...l, n: levelCounts![l.id] }))]).map((l) => (
            <button
              key={String(l.id)}
              type="button"
              aria-pressed={level === l.id}
              title={l.help}
              onClick={() => setLevel(l.id)}
              className={cn(
                "rounded-md border px-2 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                level === l.id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted/60",
              )}
            >
              {l.label} <span className="tabular-nums">{l.n.toLocaleString()}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="space-y-3">
        {GROUP_ORDER.map((id) => {
          const group = groups.find((g) => g.id === id)
          if (!group) return null
          return (
            <div key={id}>
              <h6 className="text-xs font-medium text-foreground">{GROUP_LABELS[id]}</h6>
              <div className="divide-y divide-border/40">
                {group.namespaces.map((ns) => (
                  <NamespaceRow
                    key={`${ns}:${level}`}
                    annotationId={annotationId}
                    localId={localId}
                    ns={ns}
                    count={namespaces.counts.get(ns) ?? 0}
                    baseRows={namespaces.byNs.get(ns) ?? NO_ROWS}
                    level={level}
                    canFilter={canFilter}
                    copied={copied}
                    onCopy={(x) => void onCopy(x)}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {query.hasNextPage ? (
        <Button type="button" variant="outline" size="sm" className="h-8" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          {query.isFetchingNextPage ? "Loading…" : `Load ${Math.min(PAGE, (query.data?.total ?? 0) - rows.length)} more xrefs`}
        </Button>
      ) : null}
      {query.isFetching && !query.isFetchingNextPage && rows.length ? <Badge variant="secondary" className="text-xs">Updating…</Badge> : null}
    </div>
  )
}
