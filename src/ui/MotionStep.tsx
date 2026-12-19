import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import './studio-ui.css'

type Direction = 1 | -1

export function MotionStep({ step, direction, focusHeading = true, className, children }: {
  step: number | string
  direction?: Direction
  focusHeading?: boolean
  className?: string
  children: ReactNode
}) {
  const content = useRef<HTMLDivElement>(null)
  const [transition, setTransition] = useState<{ step: typeof step; direction?: Direction }>({ step })

  if (transition.step !== step) {
    const movesBack = typeof step === 'number' && typeof transition.step === 'number' && step < transition.step
    setTransition({ step, direction: direction ?? (movesBack ? -1 : 1) })
  }

  useLayoutEffect(() => {
    if (!focusHeading) return
    const heading = content.current?.querySelector<HTMLElement>('[data-motion-heading], h1, h2')
    if (!heading) return
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1
    heading.focus()
  }, [step, focusHeading])

  return <div
    key={`${typeof step}-${step}`}
    ref={content}
    className={className ? `studio-motion-step ${className}` : 'studio-motion-step'}
    data-motion={transition.direction === 1 ? 'forward' : transition.direction === -1 ? 'back' : undefined}
  >
    {children}
  </div>
}
