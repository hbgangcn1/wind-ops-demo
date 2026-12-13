import { useId } from "react"
import type { ComponentProps, ReactNode } from "react"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "cn"

type SectionCardProps = Omit<ComponentProps<typeof Card>, "title"> & {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  footer?: ReactNode
  headingLevel?: "h2" | "h3"
  contentClassName?: string
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  footer,
  headingLevel = "h2",
  contentClassName,
  className,
  ...props
}: SectionCardProps) {
  const titleId = useId()
  const Heading = headingLevel

  return (
    <Card
      className={cn("gap-0 rounded-lg border-border py-0 ring-0", className)}
      aria-labelledby={titleId}
      {...props}
    >
      <CardHeader className="gap-2 px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <CardTitle>
            <Heading id={titleId} className="m-0 text-inherit">{title}</Heading>
          </CardTitle>
          {description ? <CardDescription className="mt-1">{description}</CardDescription> : null}
        </div>
        {actions ? <CardAction>{actions}</CardAction> : null}
      </CardHeader>
      <CardContent className={cn("min-w-0 px-4 pb-4 sm:px-6 sm:pb-6", contentClassName)}>
        {children}
      </CardContent>
      {footer ? <CardFooter className="px-4 py-3 sm:px-6">{footer}</CardFooter> : null}
    </Card>
  )
}
