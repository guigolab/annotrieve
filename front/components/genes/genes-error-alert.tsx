"use client"

import { AlertCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface GenesErrorAlertProps {
  message: string
  title?: string
  onRetry?: () => void
  className?: string
}

export function GenesErrorAlert({
  message,
  title = "Gene search failed",
  onRetry,
  className,
}: GenesErrorAlertProps) {
  return (
    <div
      role="alert"
      className={cn(
        "mx-3 mt-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm shrink-0 sm:mx-4 lg:mx-6",
        className,
      )}
    >
      <AlertCircle
        className="h-4 w-4 text-destructive shrink-0 mt-0.5"
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        <div className="text-muted-foreground">{message}</div>
      </div>
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 shrink-0"
          onClick={onRetry}
        >
          Retry
        </Button>
      )}
    </div>
  )
}
