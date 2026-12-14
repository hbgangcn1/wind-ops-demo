import { useState } from "react"
import type { FormEvent } from "react"
import { Check, MessageSquareText, Printer, Save, X } from "lucide-react"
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
import { Textarea } from "@/components/ui/textarea"
import type { WorkOrder } from "@/domain/types"
import type { FeedbackValue, SaveState } from "./types"

const saveStateLabels: Record<SaveState, string> = {
  clean: "尚未修改",
  edited: "有未保存修改",
  saved: "已在本页保存",
}

type AcceptRejectBarProps = {
  status: WorkOrder["status"]
  saveState: SaveState
  feedback: FeedbackValue | null
  rejectionReason: string
  onAccept: () => void
  onReject: (reason: string) => void
  onOpenFeedback: () => void
}

export function AcceptRejectBar({
  status,
  saveState,
  feedback,
  rejectionReason,
  onAccept,
  onReject,
  onOpenFeedback,
}: AcceptRejectBarProps) {
  const [rejectOpen, setRejectOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [reasonError, setReasonError] = useState<string | null>(null)
  const reasonReady = reason.trim().length > 0

  function handleRejectOpenChange(open: boolean) {
    setRejectOpen(open)
    if (!open) {
      setReason("")
      setReasonError(null)
    }
  }

  function handleRejectSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalizedReason = reason.trim()
    if (!normalizedReason) {
      setReasonError("请填写驳回原因后再提交。")
      return
    }
    onReject(normalizedReason)
    handleRejectOpenChange(false)
  }

  return (
    <>
      <section className="work-order-actions rounded-lg border border-border bg-card p-4" aria-label="工单决策">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <p className="m-0 text-sm font-semibold text-foreground" data-testid="save-state" data-save-state={saveState}>
              {saveStateLabels[saveState]}
            </p>
            <p className="mb-0 mt-1 text-xs leading-5 text-muted-foreground">
              决策与修改只影响当前页面；草稿内容始终保留供人工复核。
            </p>
            {feedback ? (
              <p className="mb-0 mt-2 text-sm font-medium text-primary" role="status" data-testid="feedback-state">
                本地反馈：{feedback}
              </p>
            ) : null}
            {status === "rejected" && rejectionReason ? (
              <p className="mb-0 mt-2 max-w-[75ch] text-sm font-medium leading-6 text-destructive" role="status" data-testid="rejection-state">
                本地驳回原因：{rejectionReason}
              </p>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button type="button" onClick={onAccept} data-testid="accept-action">
              <Check aria-hidden="true" />
              接受建议
            </Button>
            <Button type="submit" form="work-order-form" variant="secondary" data-testid="save-action">
              <Save aria-hidden="true" />
              保存修改
            </Button>
            <Button type="button" variant="destructive" onClick={() => setRejectOpen(true)} data-testid="reject-action">
              <X aria-hidden="true" />
              驳回
            </Button>
            <Button type="button" variant="outline" onClick={onOpenFeedback} data-testid="feedback-action">
              <MessageSquareText aria-hidden="true" />
              反馈
            </Button>
            <Button type="button" variant="outline" onClick={() => window.print()} data-testid="print-action">
              <Printer aria-hidden="true" />
              打印
            </Button>
          </div>
        </div>
      </section>

      <Dialog open={rejectOpen} onOpenChange={handleRejectOpenChange}>
        <DialogContent className="work-order-dialog sm:max-w-md" showCloseButton>
          <form onSubmit={handleRejectSubmit}>
            <DialogHeader>
              <DialogTitle>驳回工单建议</DialogTitle>
              <DialogDescription>
                说明为什么不接受当前建议。驳回只改变本地状态，草稿仍可查看。
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4">
              <label htmlFor="reject-reason" className="text-sm font-medium text-foreground">驳回原因（必填）</label>
              <Textarea
                id="reject-reason"
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value)
                  if (event.target.value.trim()) setReasonError(null)
                }}
                rows={4}
                autoFocus
                aria-invalid={reasonError ? true : undefined}
                aria-describedby="reject-reason-help"
                placeholder="例如：现场已确认油温传感器故障，应先校验传感器。"
                data-testid="reject-reason-input"
              />
              <p id="reject-reason-help" className="mb-0 mt-2 text-xs leading-5 text-muted-foreground">
                不能为空或只包含空格；填写后才能提交。
              </p>
              {reasonError ? (
                <p className="mb-0 mt-2 text-sm font-medium text-destructive" role="alert" data-testid="reject-reason-error">
                  {reasonError}
                </p>
              ) : null}
            </div>
            <DialogFooter className="mt-4">
              <DialogClose render={<Button type="button" variant="outline" />}>
                取消
              </DialogClose>
              <Button
                type="submit"
                variant="destructive"
                disabled={!reasonReady}
                data-testid="reject-submit"
              >
                确认驳回
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
