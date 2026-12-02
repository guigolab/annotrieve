"use client"

import { AlertCircle, Check, Download, Loader2, RotateCcw, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { describeJob, useDownloadJob, type JobRecord } from "@/lib/genes/download-job"
import { cn } from "@/lib/utils"

/**
 * The downloads of this browser: running ones with their progress, finished ones with a link to
 * the file, failed ones with a way to ask again. They are remembered, so this is also where a
 * download comes back to after a reload or a visit to another page.
 */
export function GenesJobsList() {
  const jobs = useDownloadJob((s) => s.jobs)
  if (!jobs.length) return null
  return (
    <section className="space-y-2" aria-label="Your downloads">
      <p className="text-xs font-medium">Your downloads</p>
      <ul className="space-y-1.5">
        {jobs.map((record) => (
          <JobRow key={record.key} record={record} />
        ))}
      </ul>
    </section>
  )
}

function JobRow({ record }: { record: JobRecord }) {
  const cancel = useDownloadJob((s) => s.cancel)
  const dismiss = useDownloadJob((s) => s.dismiss)
  const rerun = useDownloadJob((s) => s.rerun)
  const { job } = record
  const view = describeJob(job)
  const ready = job.phase === "done" && Boolean(job.fileUrl)

  return (
    <li className="rounded-md border border-border px-3 py-2" aria-live="polite">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0">
          {job.phase === "active" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden />
          ) : job.phase === "done" ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 text-destructive" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium" title={record.label}>
            {record.label}
          </p>
          <p className={cn("text-xs leading-snug", job.phase === "error" ? "text-destructive" : "text-muted-foreground")}>
            {job.phase === "active" ? view.label : view.detail}
          </p>
        </div>
        {job.phase !== "active" ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-mr-1.5 -mt-1 h-6 w-6 shrink-0"
            aria-label="Remove from the list"
            title="Remove from the list"
            onClick={() => dismiss(record.key)}
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </Button>
        ) : null}
      </div>

      {job.phase === "active" ? (
        <>
          <div
            role="progressbar"
            aria-label="Download progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={view.percent ?? undefined}
            className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn("h-full rounded-full bg-foreground/60 transition-[width] duration-500", view.percent == null && "w-1/3 animate-pulse")}
              style={view.percent == null ? undefined : { width: `${view.percent}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">You can close this panel or leave the page.</span>
            <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => cancel(record.key)}>
              Cancel
            </Button>
          </div>
        </>
      ) : null}

      {ready && job.phase === "done" ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button asChild type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs">
            <a href={job.fileUrl ?? undefined} download={job.filename}>
              <Download className="h-3.5 w-3.5" aria-hidden />
              Download
            </a>
          </Button>
          {job.reportUrl ? (
            <a
              href={job.reportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {job.skippedCount ? `Report: ${job.skippedCount.toLocaleString()} skipped` : "Per-gene report"}
            </a>
          ) : null}
        </div>
      ) : null}

      {job.phase === "done" && !ready && job.reportUrl ? (
        <a
          href={job.reportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-block text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {job.skippedCount ? `Report: ${job.skippedCount.toLocaleString()} skipped and why` : "Per-gene report"}
        </a>
      ) : null}

      {job.phase === "error" ? (
        <div className="mt-2">
          <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => rerun(record.key)}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Run again
          </Button>
        </div>
      ) : null}
    </li>
  )
}
