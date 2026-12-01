"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, Database } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { listAnnotationNamespaces, listNamespaceAccessions, xrefsErrorMessage } from "@/lib/api/xrefs"
import { accessionToCurie } from "@/lib/genes/curie"
import { namespaceLabel } from "@/lib/genes/namespace-groups"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"

/** The server wants this many characters before it lists a database's accessions. */
const MIN_PREFIX = 3

interface GenesDatabaseBrowserProps {
  annotationId: string
  /** An identifier was picked, as `database:accession`. */
  onPick: (curie: string) => void
}

/** What this annotation holds: its databases, then the identifiers of one, to search genes by. */
export function GenesDatabaseBrowser({ annotationId, onPick }: GenesDatabaseBrowserProps) {
  const [open, setOpen] = useState(false)
  const [ns, setNs] = useState<string | null>(null)
  const [text, setText] = useState("")
  const prefix = useDebouncedValue(text.trim(), 250)

  const namespaces = useQuery({
    queryKey: ["genes-namespaces", annotationId],
    enabled: open,
    staleTime: 30 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => listAnnotationNamespaces(annotationId, { signal }),
  })

  const accessions = useQuery({
    queryKey: ["genes-namespace-accessions", annotationId, ns, prefix],
    enabled: open && ns != null && prefix.length >= MIN_PREFIX,
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => listNamespaceAccessions(annotationId, ns!, { prefix, limit: 30 }, { signal }),
  })

  // Identifier databases first; symbols and aliases are what the name search already covers.
  const databases = (namespaces.data?.results ?? []).filter((n) => n.kind === "database")
  const names = (namespaces.data?.results ?? []).filter((n) => n.kind !== "database")

  const reset = () => {
    setNs(null)
    setText("")
  }

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v)
        if (!v) reset()
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" title="Search by an identifier of a database, such as GO or InterPro">
          <Database className="h-4 w-4" aria-hidden />
          Databases
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        {ns == null ? (
          <div className="max-h-72 overflow-y-auto p-2">
            <p className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground">Databases in this annotation. Pick one to search by its identifiers.</p>
            {namespaces.isLoading ? <p className="px-2 py-3 text-xs text-muted-foreground">Loading…</p> : null}
            {namespaces.error ? (
              <p className="px-2 py-3 text-xs text-destructive">
                {xrefsErrorMessage(namespaces.error)}
              </p>
            ) : null}
            {[...databases, ...names].map((n, i) => (
              <button
                key={n.namespace}
                type="button"
                onClick={() => setNs(n.namespace)}
                className={
                  "flex w-full items-baseline justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" +
                  (i === databases.length && databases.length ? " mt-1 border-t border-border/60 pt-2" : "")
                }
              >
                <span>{namespaceLabel(n.namespace)}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{n.accession_count.toLocaleString()}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-2 p-2">
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Back to the databases" onClick={reset}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
              </Button>
              <span className="text-sm font-medium">{namespaceLabel(ns)}</span>
            </div>
            <Input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`First ${MIN_PREFIX} characters of an identifier`}
              aria-label={`Search ${namespaceLabel(ns)} identifiers`}
              className="h-8"
            />
            <div className="max-h-56 overflow-y-auto">
              {prefix.length < MIN_PREFIX ? (
                <p className="px-1 py-2 text-xs text-muted-foreground">Type at least {MIN_PREFIX} characters.</p>
              ) : accessions.isFetching && !accessions.data ? (
                <p className="px-1 py-2 text-xs text-muted-foreground">Searching…</p>
              ) : accessions.error ? (
                <p className="px-1 py-2 text-xs text-destructive">{xrefsErrorMessage(accessions.error)}</p>
              ) : !accessions.data?.results.length ? (
                <p className="px-1 py-2 text-xs text-muted-foreground">No identifier starts with “{prefix}”.</p>
              ) : (
                accessions.data.results.map((a) => (
                  <button
                    key={a.accession}
                    type="button"
                    onClick={() => {
                      onPick(accessionToCurie(ns, a.accession))
                      setOpen(false)
                      reset()
                    }}
                    className="flex w-full items-baseline justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-mono">{a.accession}</span>
                      {a.display && a.display !== a.accession ? <span className="ml-2 text-xs text-muted-foreground">{a.display}</span> : null}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{a.gene_count.toLocaleString()} gene{a.gene_count === 1 ? "" : "s"}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
