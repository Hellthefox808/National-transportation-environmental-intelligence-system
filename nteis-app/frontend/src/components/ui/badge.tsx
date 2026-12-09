"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "secondary" | "success" | "warning" | "destructive"
}

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  const variants = {
    default:
      "bg-teal-700/10 text-teal-800 border-teal-700/20 dark:bg-teal-400/15 dark:text-teal-200 dark:border-teal-400/25",
    secondary:
      "bg-slate-900/5 text-slate-700 border-slate-900/10 dark:bg-white/10 dark:text-slate-200 dark:border-white/15",
    success:
      "bg-emerald-700/10 text-emerald-800 border-emerald-700/20 dark:bg-emerald-400/15 dark:text-emerald-200 dark:border-emerald-400/25",
    warning:
      "bg-amber-700/10 text-amber-900 border-amber-700/25 dark:bg-amber-400/15 dark:text-amber-200 dark:border-amber-400/30",
    destructive:
      "bg-red-700/10 text-red-800 border-red-700/20 dark:bg-red-400/15 dark:text-red-200 dark:border-red-400/25",
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight transition-colors",
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}

export function ModeBadge({ mode }: { mode: string }) {
  const normalized = mode.trim().toLowerCase()
  const dotClass =
    normalized === "road"
      ? "bg-teal-500"
      : normalized === "aviation"
        ? "bg-sky-400"
        : normalized === "maritime"
          ? "bg-amber-500"
          : "bg-slate-400"

  return (
    <Badge variant="secondary" className="capitalize gap-1.5">
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", dotClass)} />
      {normalized || "unknown"}
    </Badge>
  )
}

export function SeverityBadge({ severity }: { severity: string }) {
  const normalized = severity.trim().toLowerCase()
  const variant: BadgeProps["variant"] =
    normalized === "critical" || normalized === "high"
      ? "destructive"
      : normalized === "warning" || normalized === "medium"
        ? "warning"
        : normalized === "info" || normalized === "low"
          ? "default"
          : "secondary"

  return (
    <Badge variant={variant} className="uppercase text-[10px]">
      {normalized || "info"}
    </Badge>
  )
}
