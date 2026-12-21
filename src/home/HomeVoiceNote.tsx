import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
import { AudioLines, Check, ChevronDown, Volume2 } from 'lucide-react'
import { engines } from '../catalog'
import { MAX_SCRIPT_CHARS, type DialogueTurn, type Model, type NarrationSettings } from '../contracts'
import { NarrationControls } from '../voice/NarrationControls'
import { EmotionInstructions } from '../voice/EmotionInstructions'
import { getScriptCueIssues } from '../voice/ScriptCues'
import { VoiceLanguageField } from '../voice/VoiceLanguageField'
import './home-voice-note.css'

const draftKey = 'maestro-home-note-draft'
const countFormat = new Intl.NumberFormat()
const macShortcut = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘ Enter' : 'Ctrl + Enter'

function loadDraft() {
  try {
    return (localStorage.getItem(draftKey) ?? '').slice(0, MAX_SCRIPT_CHARS)
  } catch {
    return ''
  }
}

export function HomeVoiceNote({ models, selectedModelId, onSelectVoice, onGenerate, busy = false, disabled = false, result, children }: {
  models: Model[]
  selectedModelId?: string
  onSelectVoice: (modelId: string) => void
  onGenerate: (turn: DialogueTurn) => Promise<unknown>
  busy?: boolean
  disabled?: boolean
  result?: ReactNode
  children?: ReactNode
}) {
  const noteId = useId()
  const form = useRef<HTMLFormElement>(null)
  const [note, setNote] = useState(loadDraft)
  const [language, setLanguage] = useState<{ modelId: string; value: string }>()
  const [narration, setNarration] = useState<NarrationSettings>()
  const [instruction, setInstruction] = useState<{ modelId: string; text: string }>()
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const selected = models.find(model => model.id === selectedModelId) ?? models[0]
  const cues = getScriptCueIssues(note, selected)
  const blocked = !selected || !note.trim() || cues.length > 0 || busy || disabled || posting

  useEffect(() => {
    try {
      localStorage.setItem(draftKey, note)
    } catch {}
  }, [note])

  if (!selected) return null

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (blocked) return
    setError('')
    setPosting(true)
    try {
      await onGenerate({
        modelId: selected.id,
        text: note.trim(),
        ...(narration ? { narration } : {}),
        ...(selected.engine === 'voxcpm2' && instruction?.modelId === selected.id && instruction.text.trim() ? { instruction: instruction.text.trim() } : {}),
        ...(selected.engine === 'qwen' && language?.modelId === selected.id ? { language: language.value } : {}),
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(cause))
    } finally {
      setPosting(false)
    }
  }

  function keyboardSubmit(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || (!event.metaKey && !event.ctrlKey) || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!blocked) form.current?.requestSubmit()
  }

  return <section className="card home-voice-note" aria-labelledby={noteId + '-heading'}>
    <form ref={form} onSubmit={event => void submit(event)}>
      <div className="home-note-header">
        <h2 id={noteId + '-heading'}><label htmlFor={noteId}>Voice note</label></h2>
        <VoicePicker models={models} selected={selected} busy={posting || busy} onSelect={id => {
          setError('')
          setInstruction(undefined)
          onSelectVoice(id)
        }} />
      </div>
      <textarea
        id={noteId}
        className="field home-note-input"
        placeholder="Write something to turn into speech"
        maxLength={MAX_SCRIPT_CHARS}
        value={note}
        rows={4}
        onChange={event => {
          setNote(event.target.value)
          setError('')
        }}
        onKeyDown={keyboardSubmit}
        aria-invalid={cues.length > 0 || undefined}
        aria-describedby={cues.length > 0 ? noteId + '-cue-error' : undefined}
      />
      {cues.length > 0 && <p id={noteId + '-cue-error'} className="error" role="status">[{cues[0].tag}] {cues[0].issue}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <NarrationControls value={narration} onChange={setNarration} disabled={posting || busy || disabled}
        selectionSummary={[
          ...(selected.engine === 'voxcpm2' && instruction?.modelId === selected.id && instruction.text.trim() ? ['Custom emotion'] : []),
          ...(selected.engine === 'qwen' && language?.modelId === selected.id && language.value !== 'auto' ? [language.value] : []),
        ]}>
        {selected.engine === 'voxcpm2' && <EmotionInstructions value={instruction?.modelId === selected.id ? instruction.text : ''}
          onChange={text => setInstruction({ modelId: selected.id, text })} />}
        {selected.engine === 'qwen' && <VoiceLanguageField model={selected}
          value={language?.modelId === selected.id ? language.value : undefined}
          onChange={value => setLanguage({ modelId: selected.id, value })} />}
      </NarrationControls>
      <div className="home-note-footer">
        <div className="home-note-action">
          {note.length >= MAX_SCRIPT_CHARS * 0.8 && <span className="home-note-count">{countFormat.format(note.length)} / {countFormat.format(MAX_SCRIPT_CHARS)}</span>}
          <kbd aria-hidden="true">{macShortcut}</kbd>
          <button className="button button-primary" type="submit" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={blocked}>
            <Volume2 size={17} aria-hidden="true" /> {posting || busy ? 'Generating…' : 'Generate audio'}
          </button>
        </div>
      </div>
    </form>
    {(result || children) && <div className="home-note-result">{result ?? children}</div>}
  </section>
}

function VoicePicker({ models, selected, busy, onSelect }: {
  models: Model[]
  selected: Model
  busy: boolean
  onSelect: (id: string) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  const picker = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const typeahead = useRef({ text: '', lastKey: 0 })

  useLayoutEffect(() => {
    if (!open) return
    const options = popup.current?.querySelectorAll<HTMLButtonElement>('[role=option]')
    options?.item(Math.min(highlighted, models.length - 1))?.focus()
  }, [open, highlighted, models.length])

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (!picker.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function show() {
    setHighlighted(Math.max(0, models.findIndex(model => model.id === selected.id)))
    typeahead.current = { text: '', lastKey: 0 }
    setOpen(true)
  }

  function closeAndFocus() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  function choose(model: Model) {
    onSelect(model.id)
    closeAndFocus()
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const model = models[Math.min(highlighted, models.length - 1)]
      if (model) choose(model)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeAndFocus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      setHighlighted(index => (index + delta + models.length) % models.length)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setHighlighted(event.key === 'Home' ? 0 : models.length - 1)
    } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = performance.now()
      const next = (now - typeahead.current.lastKey < 650 ? typeahead.current.text : '') + event.key.toLocaleLowerCase()
      typeahead.current = { text: next, lastKey: now }
      const match = models.findIndex(model => model.name.toLocaleLowerCase().startsWith(next))
      if (match >= 0) setHighlighted(match)
    }
  }

  return <div className="home-voice-picker" ref={picker} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button
      type="button"
      className="home-voice-select"
      aria-label={'Choose a voice. Selected: ' + selected.name + ', ' + engines[selected.engine].name}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      ref={trigger}
      onClick={() => open ? setOpen(false) : show()}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          if (open) closeAndFocus()
          else show()
        } else if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          event.preventDefault()
          show()
        }
      }}
    >
      <span className="home-voice-orb" data-busy={busy} aria-hidden="true"><AudioLines size={18} strokeWidth={1.9} /></span>
      <span className="home-voice-select-copy"><span>Read with</span><strong>{selected.name}</strong></span>
      <ChevronDown size={17} className="home-voice-chevron" aria-hidden="true" />
    </button>
    {open && <div role="listbox" aria-label="Trained voices" id={id} className="home-voice-menu" ref={popup} onKeyDown={navigate}>
      {models.map(model => <button
        type="button"
        role="option"
        tabIndex={-1}
        aria-selected={model.id === selected.id}
        key={model.id}
        onClick={() => choose(model)}
      >
        <span className="home-option-copy">
          <strong>{model.name}</strong>
          <small>{engines[model.engine].name} · {engines[model.engine].variant}</small>
        </span>
        {model.id === selected.id && <Check size={17} aria-hidden="true" />}
      </button>)}
    </div>}
  </div>
}
