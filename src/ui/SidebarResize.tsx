import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'

const minimumWidth = 185
const maximumWidth = 380
const storageKey = 'maestro-sidebar-width'

function clamp(width: number, maximum = maximumWidth) {
  return Math.round(Math.min(maximum, Math.max(minimumWidth, width)))
}

export function useSidebarWidth() {
  const [width, setWidth] = useState<number | null>(() => {
    const saved = localStorage.getItem(storageKey)
    return saved && Number.isFinite(Number(saved)) ? clamp(Number(saved)) : null
  })

  function resize(next: number | null) {
    if (next === null) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, String(next))
    setWidth(next)
  }

  return [width, resize] as const
}

export function SidebarResize({ onResize }: { onResize: (width: number | null) => void }) {
  const handle = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; width: number; pointerId: number } | null>(null)
  const [width, setWidth] = useState(222)
  const [maximum, setMaximum] = useState(maximumWidth)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const sidebar = handle.current?.parentElement
    if (!sidebar) return
    const measure = () => {
      setWidth(Math.round(sidebar.getBoundingClientRect().width))
      setMaximum(Math.min(maximumWidth, Math.floor(window.innerWidth * 0.4)))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(sidebar)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  function begin(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    start.current = { x: event.clientX, width, pointerId: event.pointerId }
    setDragging(true)
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const origin = start.current
    if (!origin || origin.pointerId !== event.pointerId) return
    onResize(clamp(origin.width + event.clientX - origin.x, maximum))
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (start.current?.pointerId !== event.pointerId) return
    start.current = null
    setDragging(false)
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 32 : 8
    if (event.key === 'ArrowLeft') onResize(clamp(width - step, maximum))
    else if (event.key === 'ArrowRight') onResize(clamp(width + step, maximum))
    else if (event.key === 'Home') onResize(minimumWidth)
    else if (event.key === 'End') onResize(maximum)
    else return
    event.preventDefault()
  }

  return <div ref={handle} className="sidebar-resize" data-dragging={dragging} role="separator"
    aria-label="Resize studio sidebar" aria-controls="studio-sidebar" aria-orientation="vertical"
    aria-valuemin={minimumWidth} aria-valuemax={maximum} aria-valuenow={width} aria-valuetext={`${width} pixels`}
    tabIndex={0} title="Drag to resize. Double-click to reset."
    onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onKeyDown={keyboard} onDoubleClick={() => onResize(null)} />
}

export function useCompactSidebar() {
  const [narrow, setNarrow] = useState(() => window.innerWidth < 1024)
  const [collapsed, setCollapsed] = useState<boolean>()
  useEffect(() => {
    const breakpoint = window.matchMedia('(width < 1024px)')
    function update() {
      setNarrow(breakpoint.matches)
      setCollapsed(undefined)
    }
    breakpoint.addEventListener('change', update)
    return () => breakpoint.removeEventListener('change', update)
  }, [])
  const compact = collapsed ?? narrow
  return [compact, () => setCollapsed(!compact)] as const
}
