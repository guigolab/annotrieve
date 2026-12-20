import { create } from "zustand"

import {
  cancelDownload,
  downloadFastaUrl,
  downloadReportUrl,
  getDownloadStatus,
  requestDownload,
  submitDownload,
  watchDownload,
  XrefsApiError,
  type RequestDownloadOptions,
} from "@/lib/api/xrefs"
import type { DownloadBody, DownloadStatus, SequencesDownload } from "@/lib/api/xrefs-types"
import {
  downloadErrorMessage,
  downloadPercent,
  triggerBlobDownload,
} from "@/lib/genes/sequences-download"
import { currentNcbiKey } from "@/lib/genes/ncbi-key"

/** One FASTA download: running on the server, finished, or failed. */
export type DownloadJob =
  | { phase: "idle" }
  | {
      phase: "active"
      /** `starting` until the server answers, then what its status says; `fetching` once done. */
      step: "starting" | "queued" | "running" | "fetching"
      status: DownloadStatus | null
    }
  | {
      phase: "done"
      filename: string
      sequenceCount: number
      skippedCount: number
      reportUrl: string | null
      /**
       * Set for a job found finished on a later visit: the file was not saved, so this link is how
       * to get it. A job watched live is saved at once and has none.
       */
      fileUrl?: string | null
      /** Unix seconds after which the server deletes the file (with `fileUrl`). */
      expiresAt?: number | null
    }
  | { phase: "error"; message: string }

export const IDLE_JOB: DownloadJob = { phase: "idle" }

export interface JobView {
  /** Short text for the button. */
  label: string
  /** Longer text for the popover and tooltip. */
  detail: string
  /** 0-100 when the server reports genes done, null when unknown (queued, starting, fetching). */
  percent: number | null
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`

/** "about 40 minutes left", from the server's deletion time. Empty when it is not known. */
export function expiryNote(expiresAt: number | null | undefined, nowMs: number = Date.now()): string {
  if (!expiresAt) return ""
  const left = Math.round((expiresAt * 1000 - nowMs) / 60000)
  if (left <= 0) return "about to be removed from the server"
  if (left < 90) return `about ${left} minute${left === 1 ? "" : "s"} left on the server`
  return `about ${Math.round(left / 60)} hours left on the server`
}

/** What to say about a job, from its phase and the server's last status. */
export function describeJob(job: DownloadJob): JobView {
  switch (job.phase) {
    case "idle":
      return { label: "Download", detail: "", percent: null }
    case "error":
      return { label: "Download failed", detail: job.message, percent: null }
    case "done": {
      const skipped = job.skippedCount
      if (job.fileUrl) {
        const left = expiryNote(job.expiresAt)
        return {
          label: `${plural(job.sequenceCount, "sequence")} ready`,
          detail: `Ready to download${skipped ? `, ${plural(skipped, "gene")} skipped` : ""}${left ? `; ${left}` : ""}.`,
          percent: 100,
        }
      }
      return {
        label: `${plural(job.sequenceCount, "sequence")} saved`,
        detail: `Saved ${job.filename}${skipped ? `, ${plural(skipped, "gene")} skipped` : ""}.`,
        percent: 100,
      }
    }
    case "active": {
      if (job.step === "starting") return { label: "Starting…", detail: "Sending the request.", percent: null }
      if (job.step === "fetching") {
        return { label: "Downloading file…", detail: "Extraction is done; fetching the file.", percent: null }
      }
      const st = job.status
      if (job.step === "queued") {
        const ahead = Math.max((st?.queue_position ?? 1) - 1, 0)
        return ahead
          ? { label: `Queued · ${ahead} ahead`, detail: `Waiting in the queue, ${plural(ahead, "download")} ahead.`, percent: null }
          : { label: "Next in queue", detail: "Next in the queue.", percent: null }
      }
      const done = st?.progress.genes_done ?? 0
      const total = st?.progress.genes_total ?? 0
      return total
        ? {
            label: `${done.toLocaleString()}/${total.toLocaleString()} genes`,
            detail: `Extracting sequences: ${done.toLocaleString()} of ${plural(total, "gene")}.`,
            percent: downloadPercent(st),
          }
        : { label: "Extracting…", detail: "Extracting sequences.", percent: null }
    }
  }
}

/** How long after Start the same request is still "just started", not "already running". */
export const JUST_STARTED_MS = 15_000

export function isJustStarted(createdAt: number, now: number): boolean {
  return now - createdAt < JUST_STARTED_MS
}

/** A download as the page keeps it: what was asked, the server's id, and where it stands. */
export interface JobRecord {
  key: string
  /** What the user asked for, in words ("39 genes · 3,371 annotations"). */
  label: string
  body: DownloadBody
  createdAt: number
  /** The server's id, known once it answered. A job without one cannot be found again. */
  downloadId: string | null
  /** Asked for with the user's own NCBI key (the key itself is never kept here). */
  ownKey?: boolean
  /** Why the key just added was not used (the job waits in the shared queue); cleared when it is no longer queued. */
  keyNote?: string
  job: DownloadJob
}

/** What is kept in localStorage: enough to find the job on the server again. */
interface StoredJob {
  key: string
  label: string
  body: DownloadBody
  createdAt: number
  /** Null while the server had not answered yet: the request is sent again on resume (an equal one returns the same download). */
  downloadId: string | null
  ownKey?: boolean
  /** Set when it failed: kept so a reload does not hide that it did. */
  error?: string | null
  /** Present once the job finished unseen: the file waits on the server. */
  ready: null | {
    filename: string
    sequenceCount: number
    skippedCount: number
    reportUrl: string | null
    expiresAt: number | null
  }
}

export const JOBS_STORAGE_KEY = "annotrieve.genes.fasta-jobs.v1"
/** A job that is still queued or running after this long is not worth looking for. */
const ACTIVE_MAX_AGE_S = 24 * 3600
const NOT_ON_SERVER = "The server no longer has this download. Run it again."
const KEY_NEEDED = "Your NCBI key is no longer in this tab. Enter it again, then run it again."

interface DownloadJobDeps {
  request: (body: DownloadBody, options: RequestDownloadOptions) => Promise<SequencesDownload>
  save: (blob: Blob, filename: string) => void
  /** Send the request again, to get the id of a download that may already exist. */
  submit: (body: DownloadBody, ncbiKey?: string | null) => Promise<DownloadStatus>
  /** The user's own NCBI key right now, or null. */
  ncbiKey: () => string | null
  /** Follow an existing download to its end without fetching the file. */
  watch: (id: string, options: { signal?: AbortSignal; onProgress?: (s: DownloadStatus) => void }) => Promise<DownloadStatus>
  status: (id: string) => Promise<DownloadStatus>
  cancelOnServer: (id: string) => Promise<void>
  fileUrl: (id: string) => string
  reportUrl: (id: string) => string
  /** Where the jobs are remembered; null when the browser has none (private mode, server render). */
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem"> | null
  now: () => number
}

export interface DownloadJobState {
  /** Every download of this browser that is running, waiting for a click, or just ended. Newest first. */
  jobs: JobRecord[]
  /**
   * The job to show where there is room for one: the running one, else the newest. The older
   * single-job parts of the page read this.
   */
  job: DownloadJob
  /** Downloads queued or running. */
  pending: number
  /** Downloads finished on an earlier visit, waiting for a click. */
  ready: number
  /**
   * Queue a download, wait for it, and save the file. Several can run (the server queues them);
   * asking again for one already in the list (running or finished) is ignored, and for one that
   * failed it replaces the failed row. `label` says what it is, in the jobs list.
   */
  start: (body: DownloadBody, label?: string) => Promise<void>
  /** Leave the queue or stop the extraction (the server cancels it). Without a key: the shown job. */
  cancel: (key?: string) => void
  /** Forget a finished or failed job (a finished file stays on the server until it expires). */
  dismiss: (key?: string) => void
  /** Ask again for a job that failed or expired. */
  rerun: (key: string) => void
  /** Pick up the jobs remembered from an earlier visit. Safe to call more than once. */
  resume: () => void
}

/** The job to show: a running one first (newest started), else the newest of any kind. */
export function headlineJob(jobs: readonly JobRecord[]): DownloadJob {
  const active = jobs.find((j) => j.job.phase === "active")
  return (active ?? jobs[0])?.job ?? IDLE_JOB
}

const bodyId = (b: DownloadBody) => JSON.stringify(b)

/**
 * The download in the list that is the same request: still running, or finished (a failed one does
 * not count, asking again is a retry). A sheet uses it to show that download instead of offering
 * to start it twice; `start` uses it so a second identical request never adds a second row.
 */
export function findSameJob(jobs: readonly JobRecord[], body: DownloadBody | null | undefined): JobRecord | undefined {
  if (!body) return undefined
  const same = bodyId(body)
  return jobs.find((j) => j.job.phase !== "error" && bodyId(j.body) === same)
}

function serialise(jobs: readonly JobRecord[]): StoredJob[] {
  const out: StoredJob[] = []
  for (const r of jobs) {
    const base = { key: r.key, label: r.label, body: r.body, createdAt: r.createdAt, downloadId: r.downloadId, ownKey: r.ownKey }
    const { job } = r
    if (job.phase === "active") {
      out.push({ ...base, ready: null })
    } else if (job.phase === "done" && job.fileUrl && r.downloadId) {
      out.push({
        ...base,
        ready: {
          filename: job.filename,
          sequenceCount: job.sequenceCount,
          skippedCount: job.skippedCount,
          reportUrl: job.reportUrl,
          expiresAt: job.expiresAt ?? null,
        },
      })
    } else if (job.phase === "error") {
      out.push({ ...base, error: job.message, ready: null })
    }
  }
  return out
}

function parseStored(raw: string | null): StoredJob[] {
  if (!raw) return []
  try {
    const data = JSON.parse(raw) as unknown
    if (!Array.isArray(data)) return []
    return data.filter(
      (j): j is StoredJob =>
        j != null && typeof j === "object" && typeof j.key === "string" && (j.downloadId === null || typeof j.downloadId === "string") && typeof j.body === "object",
    )
  } catch {
    return []
  }
}

/**
 * The downloads live in a store, not in a view: switching tabs while the server works neither
 * cancels them nor loses the files. They are also remembered in localStorage (the server's id and
 * the request), so after a reload or a visit to another page `resume` finds them again: a running
 * one is followed, a finished one gets a link to its file.
 */
export function createDownloadJobStore(deps: DownloadJobDeps) {
  const ctrls = new Map<string, AbortController>()
  let counter = 0
  let resumed = false

  return create<DownloadJobState>((set, get) => {
    const commit = (jobs: JobRecord[]) => {
      set({
        jobs,
        job: headlineJob(jobs),
        pending: jobs.filter((j) => j.job.phase === "active").length,
        ready: jobs.filter((j) => j.job.phase === "done" && j.job.fileUrl).length,
      })
      try {
        const store = deps.storage()
        if (!store) return
        const kept = serialise(jobs)
        if (kept.length) store.setItem(JOBS_STORAGE_KEY, JSON.stringify(kept))
        else store.removeItem(JOBS_STORAGE_KEY)
      } catch {
        // Storage can be full or blocked: the page still works, it just forgets on reload.
      }
    }
    const patch = (key: string, change: Partial<JobRecord>) => {
      const jobs = get().jobs
      if (!jobs.some((j) => j.key === key)) return
      commit(
        jobs.map((j) => {
          if (j.key !== key) return j
          const next = { ...j, ...change }
          // The note is about waiting in the queue: it goes once the job runs, ends or fails.
          if (!(next.job.phase === "active" && next.job.step === "queued")) next.keyNote = undefined
          return next
        }),
      )
    }
    const remove = (key: string) => commit(get().jobs.filter((j) => j.key !== key))
    const newKey = () => `${deps.now()}-${++counter}`

    /** Follow a job found in storage; it ends as a link, not as a saved file. */
    const follow = (record: JobRecord) => {
      const id = record.downloadId!
      const ctrl = new AbortController()
      ctrls.set(record.key, ctrl)
      deps
        .watch(id, {
          signal: ctrl.signal,
          onProgress: (status) =>
            patch(record.key, {
              job: { phase: "active", step: status.state === "queued" ? "queued" : "running", status },
            }),
        })
        .then((status) => {
          patch(record.key, {
            job: {
              phase: "done",
              filename: `annotrieve-${id.slice(0, 8)}.fa.gz`,
              sequenceCount: status.n_sequences ?? 0,
              skippedCount: status.n_skipped ?? 0,
              reportUrl: status.links.report ? deps.reportUrl(id) : null,
              fileUrl: deps.fileUrl(id),
              expiresAt: status.expires_at ?? null,
            },
          })
        })
        .catch((err) => {
          if (ctrl.signal.aborted || (err as { name?: string }).name === "AbortError") return
          patch(record.key, { job: { phase: "error", message: failureText(err) } })
        })
        .finally(() => {
          if (ctrls.get(record.key) === ctrl) ctrls.delete(record.key)
        })
    }

    /** A job whose id never reached us (the page closed while the server was still counting). */
    const resubmit = async (record: JobRecord) => {
      const ctrl = new AbortController()
      ctrls.set(record.key, ctrl)
      try {
        const key = record.ownKey ? deps.ncbiKey() : null
        if (record.ownKey && !key) {
          // Sending it without the key would spend the daily quota behind the user's back.
          patch(record.key, { job: { phase: "error", message: KEY_NEEDED } })
          return
        }
        const status = await deps.submit(record.body, key)
        if (ctrl.signal.aborted) return
        const next = { ...record, downloadId: status.id }
        patch(record.key, { downloadId: status.id })
        follow(next)
      } catch (err) {
        if (ctrl.signal.aborted) return
        patch(record.key, { job: { phase: "error", message: downloadErrorMessage(err) } })
      } finally {
        if (ctrls.get(record.key) === ctrl) ctrls.delete(record.key)
      }
    }

    return {
      jobs: [],
      job: IDLE_JOB,
      pending: 0,
      ready: 0,

      start: async (body, label = "FASTA download") => {
        const same = bodyId(body)
        const ncbiKey = deps.ncbiKey()
        const listed = get().jobs.find((j) => bodyId(j.body) === same)
        // A finished download is already in the list (and its file on the server): no second row.
        if (listed?.job.phase === "done") return
        // A failed one is replaced by this try, not kept beside it.
        if (listed?.job.phase === "error") remove(listed.key)
        const running = listed?.job.phase === "active" ? listed : undefined
        if (running) {
          // Asked again, now with a key: the server moves a waiting download to that key's queue.
          if (ncbiKey && !running.ownKey && running.job.phase === "active" && running.job.step === "queued") {
            try {
              const status = await deps.submit(body, ncbiKey)
              if (status.own_ncbi_key) patch(running.key, { ownKey: true, keyNote: undefined })
              else patch(running.key, { keyNote: "Your NCBI key was not used: the server did not take it." })
            } catch {
              // It stays where it was, waiting without the key.
              patch(running.key, { keyNote: "Your NCBI key could not be applied; still waiting in the shared queue." })
            }
          }
          return
        }
        const key = newKey()
        const mine = new AbortController()
        ctrls.set(key, mine)
        commit([
          { key, label, body, createdAt: deps.now(), downloadId: null, ownKey: Boolean(ncbiKey), job: { phase: "active", step: "starting", status: null } },
          ...get().jobs,
        ])
        try {
          const out = await deps.request(body, {
            signal: mine.signal,
            ncbiKey,
            onProgress: (status) =>
              patch(key, {
                downloadId: status.id,
                job: { phase: "active", step: status.state === "queued" ? "queued" : "running", status },
              }),
            onFetching: () => {
              const cur = get().jobs.find((j) => j.key === key)
              if (cur?.job.phase === "active") patch(key, { job: { ...cur.job, step: "fetching" } })
            },
          })
          deps.save(out.blob, out.filename)
          patch(key, {
            job: {
              phase: "done",
              filename: out.filename,
              sequenceCount: out.sequenceCount,
              skippedCount: out.skippedCount,
              reportUrl: out.reportUrl,
            },
          })
        } catch (err) {
          if (mine.signal.aborted || (err as { name?: string }).name === "AbortError") remove(key)
          else patch(key, { job: { phase: "error", message: downloadErrorMessage(err) } })
        } finally {
          if (ctrls.get(key) === mine) ctrls.delete(key)
        }
      },

      cancel: (key) => {
        const target = key ?? get().jobs.find((j) => j.job.phase === "active")?.key
        if (!target) return
        const ctrl = ctrls.get(target)
        const record = get().jobs.find((j) => j.key === target)
        if (ctrl) {
          // The request (or the follower) sees the abort and the server cancels with it.
          if (record?.downloadId) void deps.cancelOnServer(record.downloadId).catch(() => {})
          ctrl.abort()
        }
        remove(target)
      },

      dismiss: (key) => {
        const target = key ?? get().jobs.find((j) => j.job.phase !== "active")?.key
        const record = get().jobs.find((j) => j.key === target)
        if (!target || !record || record.job.phase === "active") return
        remove(target)
      },

      rerun: (key) => {
        const record = get().jobs.find((j) => j.key === key)
        if (!record || record.job.phase === "active") return
        if (record.ownKey && !deps.ncbiKey()) {
          // Running it without the key would spend the daily quota behind the user's back.
          patch(key, { job: { phase: "error", message: KEY_NEEDED } })
          return
        }
        remove(key)
        void get().start(record.body, record.label)
      },

      resume: () => {
        if (resumed) return
        resumed = true
        let stored: StoredJob[] = []
        try {
          stored = parseStored(deps.storage()?.getItem(JOBS_STORAGE_KEY) ?? null)
        } catch {
          stored = []
        }
        const nowS = deps.now() / 1000
        const known = new Set(get().jobs.map((j) => j.key))
        const records: JobRecord[] = []
        for (const s of stored) {
          if (known.has(s.key)) continue
          const base = { key: s.key, label: s.label, body: s.body, createdAt: s.createdAt, downloadId: s.downloadId, ownKey: s.ownKey }
          const age = nowS - s.createdAt / 1000
          if (s.ready && s.downloadId) {
            if (s.ready.expiresAt && s.ready.expiresAt < nowS) continue
            records.push({ ...base, job: { phase: "done", ...s.ready, fileUrl: deps.fileUrl(s.downloadId) } })
          } else if (s.error) {
            if (age < ACTIVE_MAX_AGE_S) records.push({ ...base, job: { phase: "error", message: s.error } })
          } else if (age < ACTIVE_MAX_AGE_S) {
            records.push({ ...base, job: { phase: "active", step: s.downloadId ? "queued" : "starting", status: null } })
          }
        }
        if (!records.length) return
        records.sort((a, b) => b.createdAt - a.createdAt)
        commit([...get().jobs, ...records])
        for (const r of records) {
          if (r.job.phase === "active") {
            if (r.downloadId) follow(r)
            else void resubmit(r)
          } else if (r.job.phase === "done" && r.downloadId) {
            // A file that was removed in the meantime is no longer there to link to.
            deps
              .status(r.downloadId)
              .then((status) => {
                const cur = get().jobs.find((j) => j.key === r.key)
                if (cur?.job.phase === "done" && status.expires_at) patch(r.key, { job: { ...cur.job, expiresAt: status.expires_at } })
              })
              .catch((err) => {
                if (err instanceof XrefsApiError && err.status === 404) patch(r.key, { job: { phase: "error", message: NOT_ON_SERVER } })
              })
          }
        }
      },
    }
  })
}

function failureText(err: unknown): string {
  if (err instanceof XrefsApiError && err.status === 404) return NOT_ON_SERVER
  return downloadErrorMessage(err)
}

export const useDownloadJob = createDownloadJobStore({
  request: requestDownload,
  save: triggerBlobDownload,
  submit: (body, ncbiKey) => submitDownload(body, undefined, ncbiKey),
  ncbiKey: currentNcbiKey,
  watch: (id, options) => watchDownload(id, options),
  status: (id) => getDownloadStatus(id),
  cancelOnServer: cancelDownload,
  fileUrl: downloadFastaUrl,
  reportUrl: downloadReportUrl,
  storage: () => {
    try {
      return typeof window === "undefined" ? null : window.localStorage
    } catch {
      return null
    }
  },
  now: () => Date.now(),
})
