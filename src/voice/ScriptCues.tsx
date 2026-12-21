import { useId, type RefObject } from 'react'
import { AudioLines, Laugh, Plus, Timer } from 'lucide-react'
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
  const id = useId()
  const cues = readCues(text, model)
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

  const isDialogue = presentation === 'dialogue'
  return <div className="voice-cues" data-presentation={presentation}>
    {isDialogue ? <div className="voice-cue-controls" aria-label="Add a script cue">
      <button type="button" className="button button-ghost" disabled={disabled} onClick={() => insert('pause')}><Timer size={15} aria-hidden="true" /> Insert pause</button>
      <button
        type="button"
        className="button button-ghost"
        disabled={disabled || !canLaugh}
        title={canLaugh ? undefined : 'Import a laugh take in the voice profile'}
        onClick={() => insert('laughs')}
      ><Laugh size={15} aria-hidden="true" /> Insert laugh</button>
      {styles.length > 0 && <label className="voice-cue-select" htmlFor={id}>
        <AudioLines size={15} aria-hidden="true" />
        <SelectField className="delivery-cue-field" id={id} aria-label="Insert a delivery change" value="" disabled={disabled} onChange={event => insert(event.target.value)}>
          <option value="" disabled>Insert delivery</option>
          {styles.map(style => <option value={style} key={style}>{style}</option>)}
          <option value="neutral">Default delivery</option>
        </SelectField>
      </label>}
    </div> : <div className="voice-cue-controls">
      <label className="voice-cue-select" htmlFor={id}>
        <Plus size={15} aria-hidden="true" />
        <SelectField className="delivery-cue-field" id={id} aria-label="Insert a script cue" value="" disabled={disabled} onChange={event => insert(event.target.value)}>
          <option value="" disabled>Insert cue</option>
          <option value="pause">Pause</option>
          <option value="laughs" disabled={!canLaugh}>{canLaugh ? 'Laugh' : 'Laugh (import a take)'}</option>
          {styles.length > 0 && <optgroup label="Delivery changes">
            {styles.map(style => <option value={style} key={style}>{style}</option>)}
            <option value="neutral">Default delivery</option>
          </optgroup>}
        </SelectField>
      </label>
    </div>}
    {isDialogue && cues.some(cue => !cue.issue) && <ul className="voice-cue-preview" role="list" aria-label="Script cues">
      {cues.filter(cue => !cue.issue).map(({ tag }) => <li key={tag}>[{tag}]</li>)}
    </ul>}
    <div aria-live="polite">
      {cues.filter(cue => cue.issue).map(({ tag, issue }) =>
        <p className="error voice-cue-error" key={tag}><code>[{tag}]</code> {issue}</p>
      )}
    </div>
  </div>
}
