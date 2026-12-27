import { useId, useRef, useState } from 'react'
import { FileUp, Upload } from 'lucide-react'
import { MAX_SCRIPT_CHARS } from '../contracts'
import './voice.css'

const tooLong = 'Choose a script with no more than 20,000 characters.'

export function ImportScript({ onImport }: { onImport: (script: string) => void }) {
  const titleId = useId()
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')

  async function read(file?: File) {
    if (!file || reading) return
    setReading(true)
    setError('')
    try {
      if (file.size > MAX_SCRIPT_CHARS * 4) throw new Error(tooLong)
      const text = (await file.text()).replace(/^\uFEFF/, '').trim()
      if (!text || text.includes('\0')) throw new Error('Choose a text file containing a script.')
      if (text.length > MAX_SCRIPT_CHARS) throw new Error(tooLong)
      if (dialog.current?.open) setDraft(text)
    } catch (cause) {
      if (dialog.current?.open) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setReading(false)
    }
  }

  function close() {
    dialog.current?.close()
  }

  return <>
    <button type="button" className="button button-ghost" aria-haspopup="dialog" disabled={reading}
      onClick={() => dialog.current?.showModal()}><FileUp size={16} /> Import script</button>
    <dialog ref={dialog} className="voice-modal script-import" aria-labelledby={titleId}
      onClose={() => { setDraft(''); setError('') }}>
      <h2 className="fg-title-sm" id={titleId}>Import script</h2>
      <button type="button" className="script-drop" disabled={reading} onClick={() => input.current?.click()}
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault()
          void read(event.dataTransfer.files[0])
        }}>
        <Upload size={16} aria-hidden="true" />
        <span>Drop a script here or <u>choose a file</u></span>
        <span className="fg-caption muted">TXT or Markdown · {MAX_SCRIPT_CHARS.toLocaleString()} characters</span>
      </button>
      <input ref={input} type="file" accept=".txt,.md,text/plain,text/markdown" aria-label="Import a script file" hidden
        onChange={event => {
          void read(event.currentTarget.files?.[0])
          event.currentTarget.value = ''
        }} />
      <label className="voice-field">Script text
        <textarea className="field" rows={4} value={draft} disabled={reading}
          onChange={event => { setDraft(event.target.value); setError('') }} />
      </label>
      {draft.length > MAX_SCRIPT_CHARS ? <p className="error" role="alert">{tooLong}</p>
        : error && <p className="error" role="alert">{error}</p>}
      <div className="voice-button-row">
        <button type="button" className="button button-secondary" onClick={close}>Cancel</button>
        <button type="button" className="button button-primary" disabled={!draft.trim() || reading || !!error || draft.length > MAX_SCRIPT_CHARS}
          onClick={() => { onImport(draft); close() }}>Use script</button>
      </div>
    </dialog>
  </>
}
