const ROWS = Array.from({ length: 8 }, (_, i) => i)

/** Placeholder rows shown while the first hits response is loading. */
export function GenesTableSkeleton() {
  return (
    <div className="w-full space-y-2 p-4" role="status" aria-label="Loading">
      {ROWS.map((i) => (
        <div key={i} className="h-10 animate-pulse rounded-md bg-muted/50" />
      ))}
    </div>
  )
}
