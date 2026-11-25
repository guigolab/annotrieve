import { XrefsApiError } from "@/lib/api/xrefs"

/**
 * Runs at most `max` tasks at a time; the rest wait in order. A waiting task that is aborted
 * leaves the queue without ever starting.
 */
export function createLimiter(max: number) {
  let active = 0
  const waiting: (() => void)[] = []

  const release = () => {
    const next = waiting.shift()
    if (next) next() // hand the slot over
    else active -= 1
  }

  return async function run<T>(
    task: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError")
    if (active < max) {
      active += 1
    } else {
      await new Promise<void>((resolve, reject) => {
        const go = () => {
          signal?.removeEventListener("abort", onAbort)
          resolve()
        }
        const onAbort = () => {
          const i = waiting.indexOf(go)
          if (i >= 0) waiting.splice(i, 1)
          reject(new DOMException("Aborted", "AbortError"))
        }
        waiting.push(go)
        signal?.addEventListener("abort", onAbort, { once: true })
      })
    }
    try {
      return await task()
    } finally {
      release()
    }
  }
}

function isAbort(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === "AbortError"
}

/**
 * Which failures are worth another try. Only "busy" answers (429, 503) and network errors are:
 * a 4xx about the request itself will fail the same way again. The API's rate limiter answers
 * 429 without CORS headers, so the browser reports it as a plain network error.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isAbort(error)) return false
  if (error instanceof XrefsApiError) {
    return (error.status === 429 || error.status === 503) && failureCount < 3
  }
  return failureCount < 2
}

/** Waits what the server asked for, else backs off 1 s, 2 s, 4 s… with a little jitter. */
export function retryDelay(attempt: number, error: unknown): number {
  if (error instanceof XrefsApiError && error.retryAfter) {
    return Math.min(error.retryAfter, 30) * 1000
  }
  return Math.min(1000 * 2 ** attempt, 8000) + Math.round(Math.random() * 400)
}
