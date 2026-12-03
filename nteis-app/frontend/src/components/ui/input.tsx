"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  helperText?: string
}

export function Input({
  className,
  label,
  error,
  helperText,
  id,
  ...props
}: InputProps) {
  const generatedId = React.useId()
  const inputId = id || generatedId
  const errorId = `${inputId}-error`
  const helperId = `${inputId}-helper`

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-spatial-secondary"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error ? errorId : helperText ? helperId : undefined
        }
        className={cn(
          "block w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/15 bg-white/75 dark:bg-white/5 px-3.5 py-2 text-sm text-spatial-ink placeholder:text-spatial-muted transition-all duration-micro ease-standard focus:outline-none focus:ring-2 focus:ring-spatial-accent focus:border-transparent",
          error && "border-red-500/70 focus:ring-red-500",
          className,
        )}
        {...props}
      />
      {error && (
        <p id={errorId} className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {helperText && !error && (
        <p id={helperId} className="text-xs text-spatial-muted">
          {helperText}
        </p>
      )}
    </div>
  )
}

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
  helperText?: string
}

export function Textarea({
  className,
  label,
  error,
  helperText,
  id,
  ...props
}: TextareaProps) {
  const generatedId = React.useId()
  const textareaId = id || generatedId
  const errorId = `${textareaId}-error`
  const helperId = `${textareaId}-helper`

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={textareaId}
          className="block text-sm font-medium text-spatial-secondary"
        >
          {label}
        </label>
      )}
      <textarea
        id={textareaId}
        rows={4}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error ? errorId : helperText ? helperId : undefined
        }
        className={cn(
          "block w-full rounded-xl border border-black/10 dark:border-white/15 bg-white/75 dark:bg-white/5 px-3.5 py-2.5 text-sm text-spatial-ink placeholder:text-spatial-muted transition-all duration-micro ease-standard focus:outline-none focus:ring-2 focus:ring-spatial-accent focus:border-transparent",
          error && "border-red-500/70 focus:ring-red-500",
          className,
        )}
        {...props}
      />
      {error && (
        <p id={errorId} className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {helperText && !error && (
        <p id={helperId} className="text-xs text-spatial-muted">{helperText}</p>
      )}
    </div>
  )
}
