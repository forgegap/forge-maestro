import type { KeyboardEvent, ReactNode } from 'react'
import { ArrowUp, LoaderCircle } from 'lucide-react'
import './composer.css'

const shortcut = /mac/i.test(navigator.platform) ? '⌘ ↵' : 'Ctrl ↵'

export function Composer({ children, tools, disabled, busy, onSubmit }: {
  children: ReactNode
  tools: ReactNode
  disabled: boolean
  busy?: boolean
  onSubmit: () => void
}) {
  const blocked = disabled || busy
  function keyboardSubmit(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLTextAreaElement) || event.target.parentElement !== event.currentTarget) return
    if (event.key !== 'Enter' || (!event.metaKey && !event.ctrlKey) || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!blocked) onSubmit()
  }

  return <div className="composer">
    <div className="composer-body" onKeyDown={keyboardSubmit}>
      {children}
      <div className="composer-bar">
        {tools}
        <button className="composer-send" type="button" disabled={blocked} onClick={onSubmit}
          aria-label={busy ? 'Generating audio' : 'Generate audio'} aria-keyshortcuts="Control+Enter Meta+Enter">
          <span>{busy ? 'Generating…' : 'Generate audio'}</span>
          <kbd aria-hidden="true">{shortcut}</kbd>
          <i aria-hidden="true">{busy ? <LoaderCircle size={18} /> : <ArrowUp size={18} />}</i>
        </button>
      </div>
    </div>
  </div>
}
