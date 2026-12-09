'use client'
import { useState, useEffect, useMemo, memo, useRef } from 'react'
import { createPortal } from 'react-dom'
import RefGetPlugin from 'jbrowse-plugin-refget-api'
import {
  createViewState,
  JBrowseLinearGenomeView,
  ViewModel,
} from '@jbrowse/react-linear-genome-view2'
import { getAssembly } from '@/lib/api/assemblies'
import {
  BROWSER_SEQUENCES_INCLUDE_MAX,
  BROWSER_SEQUENCES_LIMIT,
  browserRefName,
  findSequenceRow,
  loadBrowserSequences,
  resolveBrowserAliasesUri,
} from '@/lib/api/files'
import { getFilesBase, joinUrl } from '@/lib/config/env'
import type { AnnotationRecord } from '@/lib/api/types'
import { distributeEmbeddedTrackHeights, keepLocInView } from '@/lib/jbrowse-viewport'
import { JBrowseHeaderStatus } from '@/components/jbrowse-header-status'
import { locString, locusWindow, type Locus } from '@/lib/genome-browser-link'
import {
  SequenceSearchPlugin,
  interceptSequenceNavigation,
  registerSequenceSearch,
  sequenceSearchAdapterConfig,
} from '@/lib/jbrowse-sequence-search'

interface JBrowseLinearGenomeViewComponentProps {
  accession: string
  annotations: AnnotationRecord[]
  taxid?: string
  pairedAssemblyAccession?: string | null
  /** Open on this locus (from the URL's loc=seqid:start..end), highlighted. */
  locus?: Locus | null
  /** Where the sequence count and notices go: a slot in the page header. */
  statusHost?: HTMLElement | null
}
interface ListState {
  accession: string
  pinned: string[]
}
const NO_PINS: string[] = []
const filesBaseURL = getFilesBase()
const configuration = {
  theme: {
    palette: {
      mode: 'dark',
      // UI Colors - Muted and harmonious with dark background
      primary: {
        main: '#64748b', // Slate-500 - Muted gray-blue for primary actions
        light: '#94a3b8', // Slate-400 - Lighter variant
        dark: '#475569', // Slate-600 - Darker variant
        contrastText: '#ffffff', // White text on muted gray
      },
      secondary: {
        main: '#6b7280', // Gray-500 - Neutral gray for secondary actions
        light: '#9ca3af', // Gray-400 - Lighter variant
        dark: '#4b5563', // Gray-600 - Darker variant
        contrastText: '#ffffff', // White text on gray
      },
      tertiary: {
        main: '#7c2d12', // Red-800 - Dark red for tertiary elements
        light: '#991b1b', // Red-800 - Slightly lighter
        dark: '#5c1a1a', // Custom dark red
        contrastText: '#ffffff', // White text on dark red
      },
      quaternary: {
        main: '#1e3a8a', // Blue-800 - Dark blue for quaternary elements
        light: '#1e40af', // Blue-700 - Lighter variant
        dark: '#1e293b', // Slate-800 - Darker variant
        contrastText: '#ffffff', // White text on dark blue
      },
    },
  },
}

function JBrowseLinearGenomeViewComponent({
  accession,
  annotations,
  taxid: taxidProp,
  pairedAssemblyAccession: pairedProp,
  locus,
  statusHost,
}: JBrowseLinearGenomeViewComponentProps) {
  const [viewState, setViewState] = useState<ViewModel>()
  const [chromosomes, setChromosomes] = useState<any[]>([])
  const [chrAliasesUri, setChrAliasesUri] = useState<string | null>(null)
  // set only when the list is capped (assembly without chromosomes.json): number of sequences it has
  const [sequencesTotal, setSequencesTotal] = useState<number | null>(null)
  // assemblies without chromosomes.json: the longest sequences are listed, then the sequences the
  // user picked by name (listed after them). Tied to the accession, so another assembly starts
  // again from the longest ones.
  const [list, setList] = useState<ListState>(() => ({ accession, pinned: NO_PINS }))
  const current = list.accession === accession ? list : { accession, pinned: NO_PINS }
  const pinned = current.pinned
  const updateList = (fn: (prev: ListState) => Partial<ListState>) => {
    setListError(null)
    setList((prev) => {
      const base = prev.accession === accession ? prev : { accession, pinned: NO_PINS }
      return { ...base, ...fn(base) }
    })
  }
  // the list that loaded last, restored when a later pick fails
  const lastGoodRef = useRef<ListState | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  // the URL's locus: its sequence is asked for with the list; opened once, highlighted while shown
  const locusKey = locus ? locString(locus) : ''
  // the locus stays the opening place, rebuild after rebuild, until the user moves the view
  const locusPendingRef = useRef<string>('')
  const [locusMissing, setLocusMissing] = useState<string | null>(null)
  useEffect(() => {
    locusPendingRef.current = locusKey
    if (!locusKey) setLocusMissing(null)
  }, [locusKey])
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const moved = () => {
      locusPendingRef.current = ''
    }
    const events = ['pointerdown', 'wheel', 'keydown'] as const
    for (const name of events) el.addEventListener(name, moved, true)
    return () => {
      for (const name of events) el.removeEventListener(name, moved, true)
    }
  }, [])
  const include = useMemo(
    () => (locus ? [locus.seqid, ...pinned.filter((n) => n !== locus.seqid)] : pinned),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locusKey, pinned],
  )
  // the sequence to open once the list that holds it is loaded
  const jumpRef = useRef<string | null>(null)
  const chromosomesRef = useRef<any[]>([])
  const stopInterceptRef = useRef<(() => void) | null>(null)
  const stopFitRef = useRef<(() => void) | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const viewStateRef = useRef<ViewModel>()
  // the accession the view on screen was built for: a view of another assembly is never kept up
  const viewAccessionRef = useRef<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerHeight, setContainerHeight] = useState(0)
  const isRefSeqAssembly = accession.startsWith("GCF_")

  // Measure the flex viewport (must stay mounted during loading — no early return).
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const updateHeight = () => {
      const next = el.clientHeight
      if (next > 0) setContainerHeight(next)
    }

    updateHeight()
    const observer = new ResizeObserver(updateHeight)
    observer.observe(el)
    return () => observer.disconnect()
  }, [isRefSeqAssembly, isLoading, viewState])

  // JBrowse LGV height = sum of track heights (not CSS %). Resize tracks to fill viewport.
  useEffect(() => {
    if (!viewState || containerHeight <= 0) return
    try {
      const view = viewState.session.view as Parameters<typeof distributeEmbeddedTrackHeights>[0]
      distributeEmbeddedTrackHeights(view, containerHeight)
    } catch (error) {
      console.error("Failed to resize JBrowse tracks:", error)
    }
  }, [viewState, containerHeight, annotations.length])

  // Derive assembly name from annotations (memoized to prevent unnecessary updates)
  const assemblyName = useMemo(() => {
    return annotations.length > 0 ? (annotations[0]?.assembly_name ?? '') : ''
  }, [annotations])

  // Fetch chromosomes data (only depends on accession, not annotations)
  useEffect(() => {
    let cancelled = false
    setIsLoading(true)

    async function fetchData() {
      try {
        const taxid = taxidProp ?? annotations[0]?.taxid
        if (!taxid) {
          setChromosomes([])
          return
        }
        let paired: string | null | undefined = pairedProp ?? undefined
        if (paired === undefined && !pairedProp) {
          try {
            const assembly = await getAssembly(accession)
            paired = assembly.paired_assembly_accession
          } catch {
            paired = undefined
          }
        }
        const loaded = await loadBrowserSequences(taxid, accession, paired, {
          limit: BROWSER_SEQUENCES_LIMIT,
          include,
        })
        if (cancelled) return
        const chromosomeResults = loaded.rows.map((row) => ({
          ref_name: browserRefName(row),
          chr_name: row.chr_name,
          sequence_name: row.sequence_name,
          ucsc_style_name: row.ucsc_style_name,
          genbank_accession: row.genbank_accession,
          refseq_accession: row.refseq_accession,
          sequence_id: browserRefName(row),
          length: row.length,
        }))
        // aliases that also name each GFF's seqid for the displayed sequences (falls back to the plain file)
        const aliasesUri = await resolveBrowserAliasesUri(
          loaded,
          accession,
          annotations.map((a) => a.annotation_id),
        )
        if (cancelled) return
        // set together so the view is built once, with its aliases
        lastGoodRef.current = { accession, pinned }
        setChromosomes(chromosomeResults)
        setSequencesTotal(loaded.source === 'api' ? loaded.total : null)
        setChrAliasesUri(aliasesUri)
      } catch (error) {
        // a superseded request must not touch the view the newer one built
        if (cancelled) return
        console.error('Error fetching JBrowse data:', error)
        jumpRef.current = null
        const good = lastGoodRef.current
        if (good && good.accession === accession) {
          // keep the sequences and aliases on screen; go back to the list that loaded
          setListError('Could not open that sequence.')
          if (good.pinned !== pinned) setList(good)
        } else {
          setChrAliasesUri(null)
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    fetchData()
    return () => { cancelled = true }
  }, [accession, annotations, taxidProp, pairedProp, pinned, include])

  // Memoize tracks to prevent recreation on every render
  const tracks = useMemo(() => {
    if (!annotations || annotations.length === 0) return []
    return annotations.map((annotation) => ({
      type: 'FeatureTrack',
      trackId: annotation.annotation_id,
      name: annotation.source_file_info?.provider || `${annotation.source_file_info?.database} - ${annotation.assembly_name}`,
      assemblyNames: [annotation.assembly_name],
      category: [annotation.source_file_info?.database || 'Unknown'],
          adapter: {
            type: "Gff3TabixAdapter",
            gffGzLocation: {
              uri: joinUrl(filesBaseURL, (annotation.indexed_file_info as any)?.bgzipped_path || ''),
              locationType: "UriLocation",
            },
            index: {
              location: {
                uri: joinUrl(filesBaseURL, (annotation.indexed_file_info as any)?.csi_path || ''),
                locationType: "UriLocation",
              },
              indexType: "CSI"
            },
          },
      displays: [
        {
          type: "LinearBasicDisplay",
          displayId: `${annotation.annotation_id}_TrackDisplay`,
          renderer: {
            type: "SvgFeatureRenderer",
            showLabels: true,
            showDescriptions: true,
            labels: {
              descriptionColor: "#8b8b8b",    // <-- override this
            },
          }
        }
      ]

    }))
  }, [annotations])

  // Memoize sequence data to prevent recreation
  const sequenceData = useMemo(() => {
    return Object.fromEntries(
      chromosomes.map((chromosome) => {
        const refName =
          chromosome.ref_name ||
          chromosome.chr_name ||
          chromosome.ucsc_style_name ||
          chromosome.sequence_name ||
          chromosome.sequence_id
        const key = chromosome.genbank_accession
          ? `insdc:${chromosome.genbank_accession}`
          : String(refName)
        return [
          key,
          {
            name: refName,
            size: Number(chromosome.length || 0),
          },
        ]
      })
    )
  }, [chromosomes])

  // Memoize assembly configuration
  const assembly = useMemo(() => ({
    name: assemblyName,
    refNameAliases: chrAliasesUri ? {
      adapter: {
        type: "RefNameAliasAdapter",
        location: {
          uri: chrAliasesUri,
          locationType: "UriLocation"
        }
      }
    } : undefined,
    sequence: {
      name: assemblyName,
      trackId: `${accession}-seq`,
      type: 'ReferenceSequenceTrack',
      adapter: {
        type: "RefGetAdapter",
        sequenceData
      }
    }
  }), [assemblyName, sequenceData, chrAliasesUri])

  // Create view state only when dependencies change
  useEffect(() => {
    if (!annotations.length || !chromosomes.length || !assemblyName || !tracks.length) {
      return
    }

    // When the reference set grows, reopen where the user was looking (if that sequence is still
    // in the set), else start on the first sequence. A sequence the user just picked wins.
    let restoredLoc: string | undefined
    const jump = jumpRef.current ? chromosomes.find((c) => c.ref_name === jumpRef.current) : undefined
    if (jump) {
      restoredLoc = `${jump.ref_name}:1..${Math.min(100000, Number(jump.length) || 100000)}`
      jumpRef.current = null
    }
    // the URL's locus, mapped from the GFF seqid to the browser's sequence name
    const locusRow = locus ? findSequenceRow(chromosomes, locus.seqid) : undefined
    if (locus && locusKey === locusPendingRef.current) {
      if (locusRow && !restoredLoc) {
        const span = locusWindow(locus, Number(locusRow.length) || null)
        restoredLoc = `${locusRow.ref_name}:${span.start}..${span.end}`
      }
      setLocusMissing(locusRow ? null : locus.seqid)
    }
    const highlight =
      locus && locusRow
        ? [{ refName: locusRow.ref_name, start: locus.start - 1, end: locus.end, assemblyName }]
        : []
    try {
      const visible = viewStateRef.current?.session?.view?.coarseVisibleLocStrings as string | undefined
      const match = /^(.+):([\d,]+)\.\.([\d,]+)$/.exec((visible ?? '').split(';')[0].trim())
      if (!restoredLoc && match && chromosomes.some((c) => c.ref_name === match[1])) {
        restoredLoc = `${match[1]}:${match[2]}..${match[3]}`
      }
    } catch {
      // no previous view yet
    }
    const firstChromosome = chromosomes[0]
    const defaultRefName =
      firstChromosome?.ref_name ||
      firstChromosome?.chr_name ||
      firstChromosome?.sequence_name ||
      firstChromosome?.sequence_id
    const defaultLocation = firstChromosome && defaultRefName
      ? `${defaultRefName}:1..${Math.min(100000, firstChromosome.length || 100000)}`
      : undefined

    const initialLoc = restoredLoc ?? defaultLocation

    // Create session tracks with all tracks visible by default
    const sessionTracks = tracks.map((track) => ({
      type: 'FeatureTrack',
      configuration: track.trackId,
      displays: [
        {
          type: 'LinearBasicDisplay',
          configuration: `${track.trackId}_TrackDisplay`,
        },
      ],
    }))

    // JBrowse needs to create multiple workers for its RPC system
    // Don't use a singleton - let JBrowse manage worker lifecycle
    // listed sequences come from the API: let JBrowse's location box find the others too
    const searchable = sequencesTotal !== null
    const state = createViewState({
      assembly,
      tracks,
      plugins: searchable ? [RefGetPlugin, SequenceSearchPlugin] : [RefGetPlugin],
      ...(searchable && { aggregateTextSearchAdapters: [sequenceSearchAdapterConfig(assemblyName)] }),
      configuration: {
        rpc: {
          defaultDriver: 'WebWorkerRpcDriver',
        },
        ...configuration,
      },
      defaultSession: {
        name: 'Annotrieve Session',
        view: {
          id: 'linearGenomeView',
          type: 'LinearGenomeView',
          // `init` fits the region to the view width; bare displayedRegions would open at 1 bp/px
          ...(initialLoc && { init: { assembly: assemblyName, loc: initialLoc } }),
          ...(highlight.length && { highlight }),
          tracks: sessionTracks,
        },
      },
      makeWorkerInstance: () => {
        return new Worker(new URL('../app/rpcWorker.ts', import.meta.url))
      },
    })
    stopInterceptRef.current?.()
    stopInterceptRef.current = searchable ? interceptSequenceNavigation(state.session.view, assemblyName) : null
    stopFitRef.current?.()
    stopFitRef.current = initialLoc
      ? keepLocInView(state.session.view, initialLoc, { assemblyName, until: containerRef.current })
      : null
    viewStateRef.current = state
    viewAccessionRef.current = accession
    setViewState(state)
  }, [assembly, tracks, chromosomes, assemblyName, sequencesTotal, locusKey])

  useEffect(
    () => () => {
      stopInterceptRef.current?.()
      stopFitRef.current?.()
    },
    [],
  )

  chromosomesRef.current = chromosomes
  // the sequence the user picked last: asked again when its load failed and they press Retry
  const lastPickRef = useRef<string | null>(null)
  const pickSequence = (refName: string) => {
    lastPickRef.current = refName
    jumpRef.current = refName
    updateList((prev) => ({
      pinned: [...prev.pinned.filter((n) => n !== refName), refName].slice(-BROWSER_SEQUENCES_INCLUDE_MAX),
    }))
  }
  // JBrowse's location box: suggestions from the API; a pick that is not listed yet is added
  // (the API appends it after the longest sequences) and opened.
  useEffect(() => {
    if (sequencesTotal === null || !assemblyName) return
    return registerSequenceSearch(assemblyName, {
      accession,
      loaded: () => new Set(chromosomesRef.current.map((c) => c.ref_name)),
      open: (row) => pickSequence(browserRefName(row)),
    })
  }, [accession, assemblyName, sequencesTotal])

  // The loading cover is for the first view of an assembly only. Adding a picked sequence keeps
  // the current view on screen (the header shows a spinner) until the new one replaces it.
  const showLoading = !viewState || (isLoading && viewAccessionRef.current !== accession)

  return (
    <div className="relative flex h-full w-full flex-col min-h-0 overflow-hidden">
      {statusHost &&
        createPortal(
          <JBrowseHeaderStatus
            shown={chromosomes.length}
            total={sequencesTotal}
            scaffoldsOnly
            loading={isLoading && !showLoading}
            error={listError}
            onRetry={lastPickRef.current ? () => pickSequence(lastPickRef.current as string) : undefined}
            refSeq={isRefSeqAssembly}
          />,
          statusHost,
        )}
      {locusMissing && !showLoading && (
        <p role="status" className="shrink-0 mx-3 mt-2 text-sm text-muted-foreground">
          Sequence “{locusMissing}” from the link is not in this assembly’s sequences, so the browser opened on the
          first one.
        </p>
      )}
      <div ref={containerRef} className="relative isolate flex-1 min-h-0 w-full">
        {viewState ? (
          <div
            className="jbrowse-embed h-full w-full"
            style={containerHeight > 0 ? { height: containerHeight } : undefined}
          >
            <JBrowseLinearGenomeView viewState={viewState} />
          </div>
        ) : null}
        {showLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
              <p className="text-muted-foreground">
                {isLoading ? "Loading genome data…" : "Initializing genome browser…"}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// Memoize the component to prevent rerenders when props haven't changed
export default memo(JBrowseLinearGenomeViewComponent)