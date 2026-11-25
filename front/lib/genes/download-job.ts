import { create } from "zustand"

import { requestDownload, type RequestDownloadOptions } from "@/lib/api/xrefs"
import type { DownloadBody, DownloadStatus, SequencesDownload } from "@/lib/api/xrefs-types"
import {
  downloadErrorMessage,
  downloadPercent,
  triggerBlobDownload,
} from "@/lib/genes/sequences-download"

/** The FASTA download in flight (or just finished). One at a time, like the server's own queue. */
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

/** What to say about a job, from its phase and the server's last status. */
export function describeJob(job: DownloadJob): JobView {
  switch (job.phase) {
    case "idle":
      return { label: "Download", detail: "", percent: null }
    case "error":
      return { label: "Download failed", detail: job.message, percent: null }
    case "done": {
      const skipped = job.skippedCount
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

/** True while a download is being prepared or fetched (the button cannot start another). */
export function jobIsActive(job: DownloadJob): boolean {
  return job.phase === "active"
}

interface DownloadJobDeps {
  request: (body: DownloadBody, options: RequestDownloadOptions) => Promise<SequencesDownload>
  save: (blob: Blob, filename: string) => void
}

export interface DownloadJobState {
  job: DownloadJob
  /** Queue the download, wait for it, and save the file. Ignored while one is active. */
  start: (body: DownloadBody) => Promise<void>
  /** Leave the queue or stop the extraction (the server cancels it). */
  cancel: () => void
  /** Forget a finished or failed job. */
  dismiss: () => void
}

/**
 * The job lives in a store, not in the Compare view: switching tabs while the server works
 * neither cancels the download nor loses the file when it is done.
 */
export function createDownloadJobStore(deps: DownloadJobDeps) {
  let ctrl: AbortController | null = null
  return create<DownloadJobState>((set, get) => ({
    job: IDLE_JOB,
    start: async (body) => {
      if (get().job.phase === "active") return
      const mine = new AbortController()
      ctrl = mine
      set({ job: { phase: "active", step: "starting", status: null } })
      try {
        const out = await deps.request(body, {
          signal: mine.signal,
          onProgress: (status) =>
            set({
              job: {
                phase: "active",
                step: status.state === "queued" ? "queued" : "running",
                status,
              },
            }),
          onFetching: () => set((s) => (s.job.phase === "active" ? { job: { ...s.job, step: "fetching" } } : s)),
        })
        deps.save(out.blob, out.filename)
        set({
          job: {
            phase: "done",
            filename: out.filename,
            sequenceCount: out.sequenceCount,
            skippedCount: out.skippedCount,
            reportUrl: out.reportUrl,
          },
        })
      } catch (err) {
        if (mine.signal.aborted || (err as { name?: string }).name === "AbortError") set({ job: IDLE_JOB })
        else set({ job: { phase: "error", message: downloadErrorMessage(err) } })
      } finally {
        if (ctrl === mine) ctrl = null
      }
    },
    cancel: () => ctrl?.abort(),
    dismiss: () => {
      if (get().job.phase !== "active") set({ job: IDLE_JOB })
    },
  }))
}

export const useDownloadJob = createDownloadJobStore({ request: requestDownload, save: triggerBlobDownload })
