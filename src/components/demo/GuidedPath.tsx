import { ArrowLeft, ArrowRight, X } from "lucide-react"
import { Link } from "react-router-dom"
import { Button, buttonVariants } from "@/components/ui/button"
import { useDemoSession } from "@/state/demo-session"
import type { GuidedDemoStep } from "@/state/demo-session"

function demoRoute(step: GuidedDemoStep) {
  return `${step.route}?demo=1`
}

export function GuidedPath() {
  const { active, currentStep, steps, loading, error, selectStep, skip } = useDemoSession()

  if (!active) return null

  const currentIndex = steps.findIndex((step) => step.step === currentStep)
  const current = currentIndex >= 0 ? steps[currentIndex] : null
  const previous = currentIndex > 0 ? steps[currentIndex - 1] : null
  const next = currentIndex >= 0 && currentIndex < steps.length - 1 ? steps[currentIndex + 1] : null

  return (
    <aside
      className="guided-path"
      aria-label="引导演示路径"
      data-testid="guided-path"
      data-current-step={current?.step ?? currentStep}
    >
      <div className="guided-path__sheet">
        {loading ? (
          <div className="guided-path__layout">
            <p className="guided-path__message" role="status">正在加载演示路径…</p>
            <Button type="button" variant="ghost" size="sm" onClick={skip}>跳过</Button>
          </div>
        ) : error || !current ? (
          <div className="guided-path__layout">
            <p className="guided-path__message" role="alert">
              {error ?? "演示步骤不可用。"} 可跳过演示，继续使用正常导航。
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={skip}>跳过</Button>
          </div>
        ) : (
          <div className="guided-path__layout">
            <div className="guided-path__content">
              <ol className="guided-path__steps" aria-label="演示步骤">
                {steps.map((step) => (
                  <li key={step.step}>
                    <Link
                      to={demoRoute(step)}
                      className="guided-path__step"
                      aria-current={step.step === current.step ? "step" : undefined}
                      data-testid="guided-step"
                      data-step={step.step}
                      data-route={step.route}
                      onClick={() => selectStep(step.step)}
                    >
                      {step.step}/3 {step.title}
                    </Link>
                  </li>
                ))}
              </ol>
              <p className="guided-path__description" aria-live="polite">{current.description}</p>
            </div>

            <div className="guided-path__controls">
              {previous ? (
                <Link
                  to={demoRoute(previous)}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                  data-testid="guided-previous"
                  onClick={() => selectStep(previous.step)}
                >
                  <ArrowLeft aria-hidden="true" />
                  上一步
                </Link>
              ) : (
                <Button type="button" variant="outline" size="sm" disabled data-testid="guided-previous">
                  <ArrowLeft aria-hidden="true" />
                  上一步
                </Button>
              )}

              {next ? (
                <Link
                  to={demoRoute(next)}
                  className={buttonVariants({ variant: "default", size: "sm" })}
                  data-testid="guided-next"
                  onClick={() => selectStep(next.step)}
                >
                  下一步
                  <ArrowRight aria-hidden="true" />
                </Link>
              ) : (
                <Button type="button" variant="default" size="sm" disabled data-testid="guided-next">
                  下一步
                  <ArrowRight aria-hidden="true" />
                </Button>
              )}

              <Button type="button" variant="ghost" size="sm" onClick={skip} data-testid="guided-skip">
                <X aria-hidden="true" />
                跳过
              </Button>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
