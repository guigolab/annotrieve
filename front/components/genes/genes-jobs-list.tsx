"use client"

import { useEffect, useState } from "react"
import { AlertCircle, Check, Download, Loader2, RotateCcw, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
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

/**
 * "Downloads": the list of this browser's FASTA downloads on its own, for when no genes are
 * searched and so there is no Get sequences button. Shown only while there is something to show.
 * It also picks up the downloads remembered from an earlier visit (the page mounts it always).
 */
export function GenesJobsButton({ className }: { className?: string }) {
  const resume = useDownloadJob((s) => s.resume)
  const total = useDownloadJob((s) => s.jobs.length)
  const pending = useDownloadJob((s) => s.pending)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    resume()
  }, [resume])
  if (!total) return null
  const note = pending ? `${pending.toLocaleString()} running` : `${total.toLocaleString()} in the list`
  return (
    <>
      <Button type="button" variant="outline" size="sm" className={cn("h-8 shrink-0 gap-1.5", className)} onClick={() => setOpen(true)} aria-label={`Downloads, ${note}`}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />}
        Downloads
        <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-foreground">{pending || total}</span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[480px]">
          <SheetHeader className="space-y-1 border-b border-border px-5 py-4 pr-12">
            <SheetTitle>Your downloads</SheetTitle>
            <SheetDescription className="text-xs">FASTA files you asked for. They keep running if you leave the page.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <GenesJobsList />
          </div>
        </SheetContent>
      </Sheet>
    </>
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
    <li
      id={`job-${record.key}`}
      tabIndex={-1}
      className="rounded-md border border-border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring"
      aria-live="polite"
    >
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
          {record.ownKey ? <p className="text-[11px] text-primary">On your NCBI key</p> : null}
          {record.keyNote ? <p className="text-[11px] text-destructive">{record.keyNote}</p> : null}
          <p className={cn("text-xs leading-snug", job.phase === "error" ? "text-destructive" : "text-muted-foreground")}>
            {job.phase === "active" ? view.label : view.detail}
          </p>
        </div>
        {job.phase !== "active" ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-mr-1.5 -mt-1.5 h-8 w-8 shrink-0"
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
            <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => cancel(record.key)}>
              Cancel
            </Button>
          </div>
        </>
      ) : null}

      {ready && job.phase === "done" ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button asChild type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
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
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => rerun(record.key)}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Run again
          </Button>
        </div>
      ) : null}
    </li>
  )
}
