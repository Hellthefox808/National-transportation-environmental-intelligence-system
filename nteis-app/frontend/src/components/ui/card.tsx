"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { GlassMaterial } from "@/lib/motion/tokens"
import { GlassSurface } from "@/components/spatial/glass-surface"

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padded?: boolean
  hover?: boolean
  material?: GlassMaterial
  tilt?: boolean
}

export function Card({
  children,
  className,
  padded = true,
  hover = false,
  material = "frosted",
  tilt = false,
  ...props
}: CardProps) {
  return (
    <GlassSurface
      material={material}
      interactive={hover}
      tilt={tilt}
      padding={padded ? "md" : "none"}
      className={cn("animate-spatial-enter", className)}
      {...props}
    >
      {children}
    </GlassSurface>
  )
}

export interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {}

export function CardHeader({
  children,
  className,
  ...props
}: CardHeaderProps) {
  return (
    <div
      className={cn("flex flex-col space-y-1.5 pb-3", className)}
      {...props}
    >
      {children}
    </div>
  )
}

export interface CardTitleProps
  extends React.HTMLAttributes<HTMLHeadingElement> {}

export function CardTitle({
  children,
  className,
  ...props
}: CardTitleProps) {
  return (
    <h2
      className={cn(
        "text-lg font-semibold leading-snug tracking-tight text-spatial-ink",
        className,
      )}
      {...props}
    >
      {children}
    </h2>
  )
}

export interface CardDescriptionProps
  extends React.HTMLAttributes<HTMLParagraphElement> {}

export function CardDescription({
  children,
  className,
  ...props
}: CardDescriptionProps) {
  return (
    <p className={cn("text-sm text-spatial-secondary", className)} {...props}>
      {children}
    </p>
  )
}

export interface CardContentProps
  extends React.HTMLAttributes<HTMLDivElement> {}

export function CardContent({
  children,
  className,
  ...props
}: CardContentProps) {
  return (
    <div className={cn("pt-0", className)} {...props}>
      {children}
    </div>
  )
}

export interface CardFooterProps
  extends React.HTMLAttributes<HTMLDivElement> {}

export function CardFooter({
  children,
  className,
  ...props
}: CardFooterProps) {
  return (
    <div className={cn("flex items-center pt-5", className)} {...props}>
      {children}
    </div>
  )
}
