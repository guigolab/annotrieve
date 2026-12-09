'use client'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { BROWSER_SEQUENCES_MAX } from '@/lib/api/files'

interface Props {
  /** Sequences in the viewer, and in the whole assembly. */
  shown: number
  total: number
  /** The assembly has no chromosomes: its sequences are listed longest first. */
  scaffoldsOnly: boolean
  /** How many sequences "Show more" adds, 0 when everything is listed. */
  nextCount: number
  /** Show more is no longer offered because the viewer lists the most it can. */
  atCap: boolean
  loading: boolean
  onShowMore: () => void
  /** The last "show more" or pick failed; the previous list is still shown. */
  error?: string | null
}

/**
 * One quiet row above the viewer: how many sequences are listed, list more, and why. Finding a
 * sequence happens in JBrowse's own location box (see lib/jbrowse-sequence-search.ts).
 */
export function JBrowseSequenceToolbar({
  shown,
  total,
  scaffoldsOnly,
  nextCount,
  atCap,
  loading,
  onShowMore,
  error,
}: Props) {
  return (
    <div className="shrink-0 mx-3 mt-2 flex min-w-0 items-center gap-2 sm:gap-3">
      <p className="min-w-0 flex-1 text-sm tabular-nums text-muted-foreground sm:flex-none" role="status" aria-live="polite">
        {shown.toLocaleString()} of {total.toLocaleString()} sequences
        {scaffoldsOnly && <span className="hidden sm:inline">, longest first</span>}
      </p>
      {nextCount > 0 && (
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={onShowMore} className="h-11 sm:h-8">
          Show {nextCount.toLocaleString()} more
        </Button>
      )}
      {atCap && shown < total && (
        <p className="text-sm text-muted-foreground">
          Up to {BROWSER_SEQUENCES_MAX.toLocaleString()} listed: search for the rest.
        </p>
      )}
      {error && (
        <p role="alert" className="min-w-0 text-sm text-destructive">
          {error}
        </p>
      )}
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="About this list of sequences"
            className="h-11 w-11 text-muted-foreground sm:h-8 sm:w-8"
          >
            <Info className="h-4 w-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="text-sm leading-relaxed">
          {scaffoldsOnly
            ? 'This assembly is not assembled into chromosomes, so the viewer lists its longest sequences first. '
            : 'This assembly has more sequences than the viewer lists at once, longest first. '}
          To open any other one, type its name or accession in the viewer’s location box and pick it from the
          suggestions.
        </PopoverContent>
      </Popover>
    </div>
  )
}
