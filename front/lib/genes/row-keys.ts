const JUMP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }

/**
 * Where an arrow, page, Home or End key moves focus in the annotations list, or null when the key
 * is not one of those or there is nowhere to go. `isStop[i]` is false for the "Show all / Hide"
 * lines, which are skipped rather than stopped on.
 */
export function nextRowIndex(key: string, index: number, isStop: readonly boolean[]): number | null {
  const last = isStop.length - 1
  const jump = JUMP[key]
  const raw = jump != null ? index + jump : key === "Home" ? 0 : key === "End" ? last : null
  if (raw == null) return null
  const to = Math.max(0, Math.min(last, raw))
  const walk = (from: number, step: number) => {
    let i = from
    while (i >= 0 && i <= last && !isStop[i]) i += step
    return i >= 0 && i <= last ? i : null
  }
  const step = to >= index ? 1 : -1
  // End on a "Show all" line settles on the last row before it.
  const stop = walk(to, step) ?? walk(to, -step)
  return stop != null && stop !== index ? stop : null
}
