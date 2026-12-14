import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { CircleMinus, ThumbsDown, ThumbsUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { FeedbackValue } from "./types"

const feedbackOptions = [
  { value: "对", label: "对", description: "建议与证据一致", icon: ThumbsUp },
  { value: "部分对", label: "部分对", description: "部分步骤需要修改", icon: CircleMinus },
  { value: "不对", label: "不对", description: "建议不符合现场判断", icon: ThumbsDown },
] satisfies { value: FeedbackValue; label: FeedbackValue; description: string; icon: typeof ThumbsUp }[]

type FeedbackDialogProps = {
  open: boolean
  value: FeedbackValue | null
  onOpenChange: (open: boolean) => void
  onSubmit: (value: FeedbackValue) => void
}

export function FeedbackDialog({ open, value, onOpenChange, onSubmit }: FeedbackDialogProps) {
  const [selected, setSelected] = useState<FeedbackValue | null>(value)

  useEffect(() => {
    if (open) setSelected(value)
  }, [open, value])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    onSubmit(selected)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="work-order-dialog sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>反馈建议质量</DialogTitle>
            <DialogDescription>
              选择最符合本次建议质量的判断；结果只记录在当前页面。
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 grid gap-2 sm:grid-cols-3" role="group" aria-label="建议质量反馈">
            {feedbackOptions.map((option) => {
              const Icon = option.icon
              const isSelected = selected === option.value
              return (
                <Button
                  key={option.value}
                  type="button"
                  variant={isSelected ? "secondary" : "outline"}
                  className="h-auto min-h-20 flex-col items-start gap-2 whitespace-normal p-3 text-left"
                  aria-pressed={isSelected}
                  onClick={() => setSelected(option.value)}
                  data-testid={`feedback-${option.value}`}
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <Icon aria-hidden="true" />
                    {option.label}
                  </span>
                  <span className="text-xs font-normal leading-5 text-muted-foreground">{option.description}</span>
                </Button>
              )
            })}
          </div>
          <DialogFooter className="mt-4">
            <DialogClose render={<Button type="button" variant="outline" />}>
              取消
            </DialogClose>
            <Button type="submit" disabled={!selected} data-testid="feedback-submit">
              记录本地反馈
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
