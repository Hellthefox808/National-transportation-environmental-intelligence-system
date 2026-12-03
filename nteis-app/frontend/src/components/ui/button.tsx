"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "destructive" | "outline" | "ghost" | "glass"
  size?: "default" | "sm" | "lg"
  isLoading?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      className,
      variant = "default",
      size = "default",
      isLoading = false,
      disabled,
      type = "button",
      children,
      ...props
    },
    ref,
  ) {
    const variants = {
      default:
        "bg-[#0F766E] text-white hover:bg-[#0D5E58] dark:bg-[#14B8A6] dark:text-[#081214] dark:hover:bg-[#2DD4BF] shadow-sm",
      destructive:
        "bg-red-600 text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-400 shadow-sm",
      outline:
        "material-ambient text-spatial-ink hover:bg-white/75 dark:hover:bg-white/10",
      ghost:
        "bg-transparent text-spatial-secondary hover:text-spatial-ink hover:bg-black/5 dark:hover:bg-white/10",
      glass:
        "material-crystal text-spatial-ink hover:brightness-105",
    }

    const sizes = {
      default: "min-h-[44px] px-4 py-2 text-sm",
      sm: "min-h-[36px] rounded-lg px-3 text-xs",
      lg: "min-h-[48px] rounded-xl px-6 text-base font-medium",
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-micro ease-standard active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spatial-accent disabled:pointer-events-none disabled:opacity-50",
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      >
        {isLoading && (
          <svg
            aria-hidden="true"
            className="animate-spin h-4 w-4 shrink-0"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        )}
        {children}
      </button>
    )
  },
)
