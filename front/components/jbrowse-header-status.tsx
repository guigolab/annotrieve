'use client'
import { Info, Loader2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

interface Props {
  /** Sequences in the viewer, and in the whole assembly (null when the viewer lists them all). */
  shown: number
  total: number | null
  /** The assembly has no chromosomes: its sequences are listed longest first. */
  scaffoldsOnly: boolean
  /** A new list is loading (a picked sequence is being added); the current view stays on screen. */
  loading: boolean
  /** The last pick failed; the previous list is still shown. */
  error?: string | null
  onRetry?: () => void
  /** RefSeq assembly: some browser features do not work. */
  refSeq: boolean
}

/**
 * What the genome browser header says about the sequences, in the space beside the title: how many
 * of the assembly's sequences are listed and how to open another, and the RefSeq caveat. Finding
 * a sequence happens in JBrowse's own location box (see lib/jbrowse-sequence-search.ts).
 */
export function JBrowseHeaderStatus({ shown, total, scaffoldsOnly, loading, error, onRetry, refSeq }: Props) {
  const capped = total !== null && total > shown
  return (
    <div className="flex min-w-0 items-center justify-end gap-1">
      {error && (
        <p role="alert" className="flex min-w-0 items-center gap-1 text-sm text-destructive">
          <span className="hidden truncate sm:inline">{error}</span>
          {onRetry && (
            <Button type="button" size="sm" variant="ghost" onClick={onRetry} className="h-9 px-2 text-destructive sm:h-8">
              Retry
            </Button>
          )}
        </p>
      )}
      {loading && (
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
      )}
      {total !== null && capped && (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`${shown.toLocaleString()} of ${total.toLocaleString()} sequences listed. About this list`}
              className="h-9 gap-1.5 px-2 text-sm font-normal tabular-nums text-muted-foreground sm:h-8"
            >
              <span role="status" aria-live="polite" className="whitespace-nowrap">
                <span className="sm:hidden">
                  {shown.toLocaleString()}/{total.toLocaleString()}
                </span>
                <span className="hidden sm:inline">
                  {shown.toLocaleString()} of {total.toLocaleString()} sequences
                </span>
              </span>
              <Info aria-hidden="true" className="h-4 w-4 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="text-sm leading-relaxed">
            {scaffoldsOnly
              ? 'This assembly is not assembled into chromosomes, so the viewer lists its longest sequences first. '
              : 'This assembly has more sequences than the viewer lists at once, longest first. '}
            To open any other one, type its name or accession in the viewer’s location box and pick it from the
            suggestions.
          </PopoverContent>
        </Popover>
      )}
      {refSeq && (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="RefSeq assembly: some features are limited"
              className="h-9 gap-1.5 px-2 text-sm font-normal text-yellow-700 hover:text-yellow-700 dark:text-yellow-500 dark:hover:text-yellow-500 sm:h-8"
            >
              <TriangleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">RefSeq</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="text-sm leading-relaxed">
            <p className="mb-1 font-medium">RefSeq assembly detected</p>
            Some genome browser features do not work for RefSeq assemblies because FASTA is fetched via the
            GenBank (INSDC) plugin.
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
