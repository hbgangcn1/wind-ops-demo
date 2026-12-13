export type SemanticBadgeTone =
  | "success"
  | "danger"
  | "warning"
  | "info"
  | "neutral"

export const semanticBadgeStyles: Record<SemanticBadgeTone, string> = {
  success: "border-primary/40 bg-primary/10 text-primary",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
  warning: "border-warning/40 bg-warning/10 text-warning",
  info: "border-info/40 bg-info/10 text-info",
  neutral: "border-border bg-secondary text-secondary-foreground",
}
