import * as React from "react"

import { cn } from "@/lib/utils"

const CardRaw = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "rounded-2xl border-0 bg-card text-card-foreground shadow-apple transition-all duration-300 hover:shadow-apple-md",
      className
    )}
    {...props}
  />
))
CardRaw.displayName = "Card"
const Card = CardRaw as any

const CardHeaderRaw = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex flex-col space-y-2 p-6", className)}
    {...props}
  />
))
CardHeaderRaw.displayName = "CardHeader"
const CardHeader = CardHeaderRaw as any

const CardTitleRaw = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "text-xl font-semibold leading-none tracking-tight text-gray-900",
      className
    )}
    {...props}
  />
))
CardTitleRaw.displayName = "CardTitle"
const CardTitle = CardTitleRaw as any

const CardDescriptionRaw = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-sm text-gray-600", className)}
    {...props}
  />
))
CardDescriptionRaw.displayName = "CardDescription"
const CardDescription = CardDescriptionRaw as any

const CardContentRaw = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("p-6 pt-0", className)} {...props} />
))
CardContentRaw.displayName = "CardContent"
const CardContent = CardContentRaw as any

const CardFooterRaw = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex items-center p-6 pt-0", className)}
    {...props}
  />
))
CardFooterRaw.displayName = "CardFooter"
const CardFooter = CardFooterRaw as any

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }
