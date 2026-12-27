import type { RefObject } from 'react'
import type { Model } from '../contracts'
import { SelectField } from '../ui/SelectField'
import './voice.css'

export type ProfileVoice = Model & { effects?: string[] }

export function getScriptCueIssues(text: string, model?: ProfileVoice) {
  return readCues(text, model).filter(cue => cue.issue)
}

function readCues(text: string, model?: ProfileVoice) {
  const styles = new Set(model?.styles?.map(style => style.toLowerCase()))
  const tokens = new Set(Array.from(text.matchAll(/\[([^[\]\r\n]+)\]/g), match => match[1].trim().toLowerCase()))
  return [...tokens].map(tag => {
    let issue = ''
    if (tag === 'laughs' && !model?.effects?.includes('laughs')) {
      issue = 'Import a laugh take for this voice or remove the cue.'
    } else if (!['pause', 'laughs', 'neutral', 'default'].includes(tag) && !styles.has(tag)) {
      issue = 'Use a saved reference delivery or remove the cue.'
    }
    return { tag, issue }
  })
}

export function ScriptCues({ model, text, onChange, textareaRef, disabled, presentation = 'compact' }: {
  model?: ProfileVoice
  text: string
  onChange: (text: string) => void
  textareaRef: RefObject<HTMLTextAreaElement | null>
  disabled?: boolean
  presentation?: 'compact' | 'dialogue'
}) {
  const canLaugh = model?.effects?.includes('laughs')
  const styles = model?.styles?.filter(style => !['pause', 'laughs', 'neutral', 'default'].includes(style.toLowerCase())) ?? []

  function insert(cue: string) {
    const field = textareaRef.current
    const start = field?.selectionStart ?? text.length
    const before = text.slice(0, start)
    const after = text.slice(start)
    const lead = before && !/\s$/.test(before) ? ' ' : ''
    const tail = /^\s/.test(after) ? '' : ' '
    const inserted = lead + '[' + cue + ']' + tail
    onChange(before + inserted + after)
    if (field) {
      requestAnimationFrame(() => {
        if (!field.isConnected) return
        field.focus()
        field.setSelectionRange(start + inserted.length, start + inserted.length)
      })
    }
  }

  return <div className="voice-cues" data-presentation={presentation}>
    <SelectField className="field delivery-cue-field" aria-label="Insert a script cue" value="" disabled={disabled} onChange={event => insert(event.target.value)}>
      <option value="" disabled>+ Cue</option>
      <option value="pause">[pause]</option>
      <option value="laughs" disabled={!canLaugh}>{canLaugh ? '[laughs]' : '[laughs] · Import a WAV in Voice profile'}</option>
      {styles.length > 0 && <optgroup label="Delivery changes">
        {styles.map(style => <option value={style} key={style}>[{style}]</option>)}
        <option value="neutral">[neutral]</option>
      </optgroup>}
    </SelectField>
  </div>
}

export function DialogueCues({ text, model }: { text: string; model?: ProfileVoice }) {
  const cues = readCues(text, model)
  const valid = cues.filter(cue => !cue.issue)
  if (!cues.length) return null
  return <div className="voice-cue-notes" aria-live="polite">
    {valid.length > 0 && <ul className="voice-tags" role="list" aria-label="Script cues">
      {valid.map(({ tag }) => <li key={tag}>[{tag}]</li>)}
    </ul>}
    {cues.filter(cue => cue.issue).map(({ tag, issue }) =>
      <p className="error" key={tag}><code>[{tag}]</code> {issue}</p>
    )}
  </div>
}
