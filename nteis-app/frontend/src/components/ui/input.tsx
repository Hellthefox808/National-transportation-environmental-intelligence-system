"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  helperText?: string
  disablePasswordToggle?: boolean
}

export function Input({
  className,
  label,
  error,
  helperText,
  disablePasswordToggle = false,
  type,
  id,
  ...props
}: InputProps) {
  const generatedId = React.useId()
  const inputId = id || generatedId
  const errorId = `${inputId}-error`
  const helperId = `${inputId}-helper`
  const [showPassword, setShowPassword] = React.useState(false)

  const isPasswordField = type === "password" && !disablePasswordToggle
  const resolvedType = isPasswordField && showPassword ? "text" : type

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
      <div className="relative">
        <input
          id={inputId}
          type={resolvedType}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            error ? errorId : helperText ? helperId : undefined
          }
          className={cn(
            "block w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/15 bg-white/75 dark:bg-white/5 px-3.5 py-2 text-sm text-spatial-ink placeholder:text-spatial-muted transition-all duration-micro ease-standard focus:outline-none focus:ring-2 focus:ring-spatial-accent focus:border-transparent",
            isPasswordField && "pr-11",
            error && "border-red-500/70 focus:ring-red-500",
            className,
          )}
          {...props}
        />
        {isPasswordField && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-1.5 my-auto inline-flex h-9 w-9 items-center justify-center rounded-lg text-spatial-muted hover:text-spatial-ink hover:bg-black/5 dark:hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spatial-accent"
          >
            {showPassword ? (
              <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </svg>
            ) : (
              <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        )}
      </div>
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

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
  helperText?: string
  compact?: boolean
}

export function Select({
  className,
  label,
  error,
  helperText,
  compact = false,
  id,
  children,
  ...props
}: SelectProps) {
  const generatedId = React.useId()
  const selectId = id || generatedId
  const errorId = `${selectId}-error`
  const helperId = `${selectId}-helper`

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className="block text-sm font-medium text-spatial-secondary"
        >
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            error ? errorId : helperText ? helperId : undefined
          }
          className={cn(
            "block w-full appearance-none rounded-xl border border-black/10 dark:border-white/15 bg-white/75 dark:bg-white/5 pr-9 pl-3.5 text-spatial-ink transition-all duration-micro ease-standard focus:outline-none focus:ring-2 focus:ring-spatial-accent focus:border-transparent",
            compact ? "min-h-[36px] py-1.5 text-xs" : "min-h-[44px] py-2 text-sm",
            error && "border-red-500/70 focus:ring-red-500",
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-spatial-muted"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>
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
