import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import './voice.css'

export function VoiceDrawer({ label, context, summary, trigger, buttonClass, children, onClose }: {
  label: string
  context?: string
  summary?: string
  trigger: ReactNode
  buttonClass: string
  children: (close: () => void) => ReactNode
  onClose?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  function close() {
    dialog.current?.close()
  }
  function open() {
    dialog.current?.setAttribute('closedby', 'any')
    dialog.current?.showModal()
  }

  // Keep the drawer outside the composer and dialogue forms, including keyboard shortcuts.
  return <>
    <button type="button" className={buttonClass} aria-label={label} aria-haspopup="dialog"
      title={summary ? label + ' · ' + summary : label} onClick={open}>
      {trigger}
    </button>
    {createPortal(<dialog className="voice-modal voice-drawer" ref={dialog} aria-labelledby={titleId}
      onClose={onClose} onKeyDown={event => event.stopPropagation()}>
      <header className="voice-drawer-header">
        <div>
          {context && <div className="voice-drawer-context">{context}</div>}
          <h2 className="fg-title-sm" id={titleId}>{label}</h2>
        </div>
        <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={16} /></button>
      </header>
      <div className="voice-drawer-body">{children(close)}</div>
    </dialog>, document.body)}
  </>
}
