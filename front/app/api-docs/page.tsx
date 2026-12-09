"use client"

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
// @ts-ignore - js-yaml types may not be available
import * as yaml from 'js-yaml'
import { getXrefsApiBase } from '@/lib/config/env'

type ApiKey = 'annotrieve' | 'genes'

const API_TABS: { key: ApiKey; label: string; hint: string }[] = [
  { key: 'annotrieve', label: 'Annotrieve API', hint: 'Annotations, assemblies, organisms, statistics' },
  { key: 'genes', label: 'Genes API', hint: 'Gene search, loci, transcripts, FASTA downloads' },
]

const API_QUERY_PARAM = 'api'

const apiFromLocation = (): ApiKey =>
  new URLSearchParams(window.location.search).get(API_QUERY_PARAM) === 'genes' ? 'genes' : 'annotrieve'

/** The spec of one API, as an object: the Annotrieve one is a bundled YAML, the genes one is served live. */
async function loadSpec(api: ApiKey): Promise<{ spec: any; source: string }> {
  if (api === 'genes') {
    const base = getXrefsApiBase()
    const source = `${base}/openapi.json`
    const res = await fetch(source)
    if (!res.ok) throw new Error(`Failed to fetch spec: ${res.status} ${res.statusText}`)
    const spec = await res.json()
    // The served spec says servers: "." (relative to itself); the page lives elsewhere, so pin the base.
    return { spec: { ...spec, servers: [{ url: base }] }, source }
  }
  const source = '/annotrieve/annotrieve-api-specs.yaml'
  const res = await fetch(source)
  if (!res.ok) throw new Error(`Failed to fetch spec: ${res.status} ${res.statusText}`)
  try {
    return { spec: yaml.load(await res.text()) as any, source }
  } catch (e) {
    throw new Error(`Failed to parse API specification: ${e instanceof Error ? e.message : String(e)}`)
  }
}

// Dynamically import Redoc to avoid SSR issues
const RedocStandalone = dynamic(
  () => 
    import('redoc')
      .then((mod) => {
        console.log('Redoc module loaded:', mod)
        return { default: mod.RedocStandalone }
      })
      .catch((error) => {
        console.error('Failed to load Redoc:', error)
        throw error
      }),
  { 
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-16 min-h-[400px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading API documentation...</p>
        </div>
      </div>
    ),
  }
)

// Dark theme colors for Redoc
const COLORS = {
  primary: '#06b6d4', // Cyan-500 - brighter for dark mode
  foreground: '#fafafa', // Nearly white - better contrast
  mutedForeground: '#cbd5e1', // Slate-300 - lighter gray for better readability
  background: '#1e293b', // Slate-800 - slightly lighter dark background
  muted: '#334155', // Slate-700 - lighter for better contrast
  border: '#475569', // Slate-600 - visible borders
}

export default function ApiDocsPage() {
  const [api, setApi] = useState<ApiKey>('annotrieve')
  const [error, setError] = useState<string | null>(null)
  const [spec, setSpec] = useState<any>(null)
  const [source, setSource] = useState('')

  // The chosen API lives in the URL (?api=genes) so a link opens the right one.
  useEffect(() => {
    setApi(apiFromLocation())
    const onPop = () => setApi(apiFromLocation())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const choose = (next: ApiKey) => {
    if (next === api) return
    const url = new URL(window.location.href)
    if (next === 'annotrieve') url.searchParams.delete(API_QUERY_PARAM)
    else url.searchParams.set(API_QUERY_PARAM, next)
    window.history.pushState(null, '', url)
    setApi(next)
  }

  useEffect(() => {
    let current = true
    setSpec(null)
    setError(null)
    loadSpec(api)
      .then(({ spec: loaded, source: from }) => {
        if (!current) return
        setSource(from)
        setSpec(loaded)
      })
      .catch((err) => {
        if (!current) return
        console.error('Error loading API spec:', err)
        setSource(api === 'genes' ? `${getXrefsApiBase()}/openapi.json` : '/annotrieve/annotrieve-api-specs.yaml')
        setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      current = false
    }
  }, [api])

  // Use error boundary pattern - must be called before any conditional returns
  useEffect(() => {
    // Add a timeout to detect if Redoc is stuck
    const timeout = setTimeout(() => {
      console.warn('Redoc has been loading for a while. Check if there are any errors.')
    }, 10000) // 10 seconds

    return () => clearTimeout(timeout)
  }, [])

  // Build dark theme configuration
  const redocTheme = {
    colors: {
      primary: {
        main: COLORS.primary,
      },
      success: {
        main: COLORS.primary,
      },
      text: {
        primary: COLORS.foreground,
        secondary: COLORS.mutedForeground,
      },
      http: {
        get: COLORS.primary,
        post: '#16a34a',
        put: '#f59e0b',
        delete: '#ef4444',
      },
      responses: {
        success: {
          color: COLORS.primary,
        },
      },
      border: {
        dark: COLORS.border,
        light: COLORS.border,
      },
    },
    typography: {
      fontSize: '14px',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontWeightRegular: '400',
      fontWeightBold: '600',
      fontWeightLight: '300',
      lineHeight: '1.5em',
      headings: {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontWeight: '600',
        lineHeight: '1.3em',
      },
      code: {
        fontFamily: 'monospace',
        fontSize: '13px',
        backgroundColor: COLORS.muted,
        color: COLORS.foreground,
        wrap: false,
      },
      links: {
        color: COLORS.primary,
        visited: COLORS.primary,
      },
    },
    sidebar: {
      backgroundColor: COLORS.background,
      textColor: COLORS.foreground,
      activeTextColor: COLORS.primary,
      groupItems: {
        activeBackgroundColor: COLORS.muted,
        activeTextColor: COLORS.primary,
        textColor: COLORS.foreground,
      },
    },
    rightPanel: {
      backgroundColor: COLORS.background,
      textColor: COLORS.foreground,
    },
    schema: {
      linesColor: COLORS.border,
      defaultDetailsWidth: '75%',
      typeNameColor: COLORS.primary,
      typeTitleColor: COLORS.foreground,
      requireLabelColor: COLORS.primary,
      labelsTextSize: '0.9em',
      nestingSpacing: '1em',
      nestedBackground: COLORS.muted,
      arrow: {
        size: '1.1em',
        color: COLORS.foreground,
      },
    },
  }

  // TEMPORARILY HIDDEN: the Annotrieve API / Genes API switch stays off until testers have tried
  // the genes docs page. To bring it back, restore the block below (and drop `const tabs = null`).
  // The Genes docs still open at ?api=genes.
  const tabs = null
  /*
  const tabs = (
    <nav
      className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-2"
      style={{ backgroundColor: COLORS.background, borderColor: COLORS.border }}
      aria-label="API documentation"
    >
      <div role="tablist" aria-label="Choose an API" className="flex gap-1">
        {API_TABS.map((tab) => {
          const selected = tab.key === api
          return (
            <button
              key={tab.key}
              role="tab"
              type="button"
              aria-selected={selected}
              onClick={() => choose(tab.key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
                selected ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-300 hover:bg-slate-700/60'
              }`}
              style={{ outlineColor: COLORS.primary }}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      <p className="text-xs" style={{ color: COLORS.mutedForeground }}>
        {API_TABS.find((tab) => tab.key === api)?.hint}
      </p>
    </nav>
  )
  */

  if (error) {
    return (
      <div className="w-full">
        {tabs}
        <div className="px-4 py-10 text-center">
          <h2 className="text-xl font-semibold text-destructive mb-2">Error Loading API Documentation</h2>
          <p className="text-muted-foreground mb-4">{error}</p>
          <p className="text-sm text-muted-foreground">
            Please check that the spec exists at: <code className="bg-muted px-2 py-1 rounded">{source}</code>
          </p>
        </div>
      </div>
    )
  }

  if (!spec) {
    return (
      <div className="w-full">
        {tabs}
        <div className="flex items-center justify-center py-16 min-h-[400px]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading API documentation...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full min-h-full overflow-y-auto">
      <header>
        <h1 className="sr-only">API Documentation</h1>
      </header>
      {tabs}
      <div className="overflow-hidden" style={{ minHeight: '600px', backgroundColor: COLORS.background, borderColor: COLORS.border }}>
        <RedocStandalone
          key={api}
          spec={spec}
          options={{
            nativeScrollbars: true,
            scrollYOffset: 0,
            hideDownloadButton: false,
            disableSearch: false,
            theme: redocTheme,
          } as any}
        />
      </div>
    </div>
  )
}
