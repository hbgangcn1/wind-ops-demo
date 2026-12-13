import type { ComponentProps } from "react"
import { Skeleton as SkeletonPrimitive } from "@/components/ui/skeleton"
import { cn } from "cn"

type SkeletonProps = ComponentProps<typeof SkeletonPrimitive>

export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <SkeletonPrimitive
      className={cn("motion-reduce:animate-none", className)}
      aria-hidden="true"
      {...props}
    />
  )
}
