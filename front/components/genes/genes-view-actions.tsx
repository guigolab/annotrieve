"use client"

import { useState, type ReactNode } from "react"
import { AlertCircle, Check, ChevronDown, Download, Info, Loader2, SlidersHorizontal } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { describeJob, useDownloadJob } from "@/lib/genes/download-job"
import { cn } from "@/lib/utils"

/**
 * The "Display" button every tab shows next to Export: how this tab draws what it shows (count
 * unit, grouping, which rows to list...), and, at the bottom, "How to read" for the tab.
 * `changed` is how many of its settings differ from the defaults (shown as "Display · 1").
 */
export function GenesDisplayButton({
  children,
  help,
  changed = 0,
}: {
  children?: ReactNode
  help?: ReactNode
  changed?: number
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 shrink-0 gap-1.5 px-2.5"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">Display{changed ? ` · ${changed}` : ""}</span>
          <span className="sr-only sm:hidden">Display{changed ? `, ${changed} changed` : ""}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        aria-label="Display"
        className="max-h-[min(var(--radix-popover-content-available-height),36rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-3"
      >
        {children ? <div className="space-y-3">{children}</div> : null}
        {help ? <HowToRead className={cn(children && "mt-3 border-t border-border/60 pt-2")}>{help}</HowToRead> : null}
      </PopoverContent>
    </Popover>
  )
}

/** "How to read": a folded block at the foot of a popover. */
export function HowToRead({ children, className }: { children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-8 w-full items-center justify-between rounded-sm py-1 text-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5" aria-hidden />
          How to read
        </span>
        <ChevronDown className={cn("h-3.5 w-3.5 opacity-70 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open ? <div className="mt-2 space-y-3 text-xs leading-snug">{children}</div> : null}
    </div>
  )
}

/** A titled setting inside the Display popover. */
export function DisplaySetting({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium">{title}</p>
      {children}
      {hint ? <p className="text-xs leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

/** One titled block of the help popover. */
export function HelpSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <p className="font-medium">{title}</p>
      {children}
    </section>
  )
}

/** One thing the Download popover can give: what it is, what's inside, and how to get it. */
export function DownloadItem({ title, what, children }: { title: string; what: ReactNode; children?: ReactNode }) {
  return (
    <div className="space-y-1.5 py-3 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm font-medium leading-tight">{title}</p>
        <p className="text-xs leading-snug text-muted-foreground">{what}</p>
      </div>
      {children}
    </div>
  )
}

/** A row of format buttons ("SVG", "PNG", …). */
export function FormatButtons<F extends string>({
  formats,
  onPick,
  disabled,
}: {
  formats: { id: F; label: string }[]
  onPick: (format: F) => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {formats.map((f) => (
        <Button
          key={f.id}
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5"
          disabled={disabled}
          onClick={() => onPick(f.id)}
        >
          <Download className="h-3.5 w-3.5" aria-hidden />
          {f.label}
        </Button>
      ))}
    </div>
  )
}

interface GenesDownloadButtonProps {
  /** Says what this tab exports ("Export heatmap", "Export", …): the popover's title and the button's name. */
  label: string
  /** One line on top of the popover: what "as shown" means right now. */
  context?: ReactNode
  disabled?: boolean
  /** Reflect the FASTA job (progress, done, failed) on the button and on top of the popover. */
  jobPanel?: ReactNode
  /** Controlled open state (optional). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  footer?: ReactNode
  /** The icon alone (the name stays for screen readers and as a tooltip). */
  iconOnly?: boolean
  children: ReactNode
}

/** The Download button of one tab: its own items only, each saying what it contains. */
export function GenesDownloadButton({
  label,
  context,
  disabled,
  jobPanel,
  open: openProp,
  onOpenChange,
  footer,
  iconOnly = false,
  children,
}: GenesDownloadButtonProps) {
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = onOpenChange ?? setOpenState
  const job = useDownloadJob((s) => s.job)
  const showJob = jobPanel != null && job.phase !== "idle"
  const jobView = describeJob(job)
  const busy = showJob && job.phase === "active"

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={iconOnly && !showJob ? "ghost" : "outline"}
          size="sm"
          title={iconOnly && !showJob ? label : undefined}
          className={cn(
            "relative h-8 shrink-0 gap-1.5 overflow-hidden",
            iconOnly && !showJob ? "w-8 px-0 text-muted-foreground" : "px-2.5",
            showJob && job.phase === "error" && "border-destructive/60 text-destructive hover:text-destructive",
          )}
          disabled={disabled}
          aria-label={showJob ? `${label}: ${jobView.label}` : label}
        >
          {busy && jobView.percent != null ? (
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 bg-primary/20 transition-[width] duration-500"
              style={{ width: `${jobView.percent}%` }}
            />
          ) : null}
          <span className="relative inline-flex items-center gap-1.5">
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : showJob && job.phase === "done" ? (
              <Check className="h-3.5 w-3.5" />
            ) : showJob && job.phase === "error" ? (
              <AlertCircle className="h-3.5 w-3.5" />
            ) : (
              <Download className={iconOnly && !showJob ? "h-4 w-4" : "h-3.5 w-3.5"} />
            )}
            <span className={iconOnly && !showJob ? "sr-only" : "hidden sm:inline"}>{showJob ? jobView.label : "Export"}</span>
            {iconOnly && !showJob ? null : <ChevronDown className="h-3.5 w-3.5 opacity-70" />}
          </span>
          <span className="sr-only" role="status" aria-live="polite">
            {showJob ? `${jobView.label}. ${jobView.detail}` : ""}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        aria-label={label}
        className="max-h-[min(var(--radix-popover-content-available-height),40rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto p-3"
      >
        <p className="text-sm font-semibold">{label}</p>
        {context ? <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{context}</p> : null}
        {showJob ? <div className="mt-3 border-t border-border/60 pt-3">{jobPanel}</div> : null}
        <div className="mt-3 divide-y divide-border/60 border-t border-border/60 pt-3">{children}</div>
        {footer ? <div className="mt-3 border-t border-border/60 pt-2 text-xs text-muted-foreground">{footer}</div> : null}
      </PopoverContent>
    </Popover>
  )
}
