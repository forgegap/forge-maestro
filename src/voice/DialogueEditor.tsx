import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, AudioLines, MessageSquareMore, Plus, Trash2, Volume2 } from 'lucide-react'
import { MAX_INSTRUCTION_CHARS, MAX_SCRIPT_CHARS, type DialogueTurn } from '../contracts'
import { StudioInfo } from '../ui/StudioInfo'
import { getScriptCueIssues, ScriptCues, type ProfileVoice } from './ScriptCues'
import { supportedVoiceLanguage, VoiceLanguageField } from './VoiceLanguageField'
import { SelectField } from '../ui/SelectField'
import { NarrationControls, readNarrationSettings } from './NarrationControls'
import { EmotionInstructions } from './EmotionInstructions'
import './voice.css'

type DraftTurn = DialogueTurn & { id: string }

const maxTurns = 40
const draftKey = 'maestro-dialogue-draft'
const countFormat = new Intl.NumberFormat()

function makeTurn(modelId: string): DraftTurn {
  return { modelId, text: '', id: crypto.randomUUID() }
}

function readDraft(defaultModelId: string): DraftTurn[] {
  try {
    const source: unknown = JSON.parse(localStorage.getItem(draftKey) ?? 'null')
    if (Array.isArray(source) && source.length && source.length <= maxTurns && source.every(
      item => item && typeof item.modelId === 'string' && typeof item.text === 'string',
    )) {
      return source.map(({ modelId, text, style, language, narration, instruction }) => ({
        ...makeTurn(modelId || defaultModelId), text: text.slice(0, MAX_SCRIPT_CHARS),
        ...(typeof style === 'string' ? { style } : {}),
        ...(typeof language === 'string' ? { language } : {}),
        ...(typeof instruction === 'string' ? { instruction: instruction.slice(0, MAX_INSTRUCTION_CHARS) } : {}),
        narration: readNarrationSettings(narration),
      }))
    }
  } catch {}
  return [makeTurn(defaultModelId)]
}

function dialogueTurn(turn: DraftTurn, model: ProfileVoice): DialogueTurn {
  const { modelId, text, style, language, narration, instruction } = turn
  return {
    modelId, text: text.trim(),
    ...(narration ? { narration } : {}),
    ...(style && model.styles.includes(style) ? { style } : {}),
    ...(model.engine === 'qwen' && language ? { language: supportedVoiceLanguage(model, language) } : {}),
    ...(model.engine === 'voxcpm2' && instruction?.trim() ? { instruction: instruction.trim() } : {}),
  }
}

export function DialogueEditor({ models, selectedModelId, busy = false, onGenerate, result }: {
  models: ProfileVoice[]
  selectedModelId?: string
  busy?: boolean
  onGenerate: (turns: DialogueTurn[]) => Promise<unknown>
  result?: ReactNode
}) {
  const initialModel = models.find(model => model.id === selectedModelId) ?? models[0]
  const [turns, setTurns] = useState(() => readDraft(initialModel?.id ?? ''))
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const byId = new Map(models.map(model => [model.id, model]))
  const characters = turns.reduce((total, turn) => total + turn.text.length, 0)
  const tooLong = characters > MAX_SCRIPT_CHARS
  const valid = models.length > 0 && !tooLong && turns.every(turn => {
    const model = byId.get(turn.modelId || initialModel?.id || '')
    return model && turn.text.trim() && getScriptCueIssues(turn.text, model).length === 0
  })

  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(turns.map(({ modelId, text, style, language, narration, instruction }) => ({ modelId, text, style, language, narration, instruction }))))
    } catch {}
  }, [turns])

  function update(id: string, fields: Partial<DialogueTurn>) {
    setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, ...fields } : turn))
    setError('')
  }

  function add() {
    if (turns.length >= maxTurns) return
    const lastModel = models.findIndex(model => model.id === turns.at(-1)?.modelId)
    const nextModel = models[(lastModel + 1) % models.length]
    setTurns(previous => [...previous, makeTurn(nextModel?.id ?? initialModel?.id ?? '')])
    setError('')
    requestAnimationFrame(() => {
      const fields = form.current?.querySelectorAll<HTMLTextAreaElement>('.voice-turn textarea')
      fields?.item(fields.length - 1)?.focus()
    })
  }

  function remove(index: number) {
    setTurns(previous => previous.filter((_, row) => row !== index))
    setError('')
    requestAnimationFrame(() => {
      const fields = form.current?.querySelectorAll<HTMLTextAreaElement>('.voice-turn textarea')
      if (fields?.length) fields.item(Math.min(index, fields.length - 1)).focus()
    })
  }

  function move(index: number, delta: -1 | 1) {
    const nextIndex = index + delta
    if (nextIndex < 0 || nextIndex >= turns.length) return
    setTurns(previous => {
      const ordered = [...previous]
      const [turn] = ordered.splice(index, 1)
      ordered.splice(nextIndex, 0, turn)
      return ordered
    })
    setError('')
  }

  async function generate(event: FormEvent) {
    event.preventDefault()
    if (!valid || posting || busy) return
    const script = turns.flatMap(turn => {
      const model = byId.get(turn.modelId || initialModel?.id || '')
      return model ? [dialogueTurn({ ...turn, modelId: model.id }, model)] : []
    })
    setError('')
    setPosting(true)
    try {
      await onGenerate(script)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(cause))
    } finally {
      setPosting(false)
    }
  }

  return <section className="card voice-dialogue" aria-label="Dialogue editor">
    <header className="voice-feature-title">
      <span className="section-icon"><MessageSquareMore size={22} aria-hidden="true" /></span>
      <div className="title-line"><h2>Dialogue</h2><StudioInfo topic="dialogue" /></div>
    </header>
    {models.length > 0 ? <form ref={form} className="voice-dialogue-form" onSubmit={event => void generate(event)}>
      <ol className="voice-turns" role="list" aria-label="Speaker turns">
        {turns.map((turn, index) => <TurnEditor
          key={turn.id}
          position={index + 1}
          turn={turn}
          model={byId.get(turn.modelId || initialModel?.id || '')}
          models={models}
          isFirst={index === 0}
          isLast={index === turns.length - 1}
          canRemove={turns.length > 1}
          busy={busy || posting}
          onChange={fields => update(turn.id, fields)}
          onMove={delta => move(index, delta)}
          onRemove={() => remove(index)}
        />)}
      </ol>
      <div className="voice-dialogue-actions">
        <button type="button" className="button button-secondary" disabled={turns.length >= maxTurns} onClick={add}><Plus size={18} aria-hidden="true" /> Add turn</button>
        {characters >= MAX_SCRIPT_CHARS * 0.8 && <p className={tooLong ? 'error' : 'muted'}>{countFormat.format(characters)} / {countFormat.format(MAX_SCRIPT_CHARS)} characters</p>}
        <button type="submit" className="button button-primary" disabled={!valid || busy || posting}><Volume2 size={18} aria-hidden="true" /> {posting ? 'Starting…' : 'Generate dialogue'}</button>
      </div>
      {tooLong && <p className="error" role="alert">Shorten the script to 20,000 characters or fewer.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </form> : <p className="muted">Train a voice to start writing dialogue.</p>}
    {result}
  </section>
}

function TurnEditor({ position, turn, model, models, isFirst, isLast, canRemove, busy, onChange, onMove, onRemove }: {
  position: number
  turn: DraftTurn
  model?: ProfileVoice
  models: ProfileVoice[]
  isFirst: boolean
  isLast: boolean
  canRemove: boolean
  busy: boolean
  onChange: (fields: Partial<DialogueTurn>) => void
  onMove: (delta: -1 | 1) => void
  onRemove: () => void
}) {
  const text = useRef<HTMLTextAreaElement>(null)

  return <li className="voice-turn">
    <header className="voice-turn-top">
      <h3>Turn {position}</h3>
      <div className="voice-turn-order">
        <button type="button" className="icon-button" aria-label={'Move turn ' + position + ' earlier'} title="Move earlier" disabled={isFirst} onClick={() => onMove(-1)}><ArrowUp size={17} aria-hidden="true" /></button>
        <button type="button" className="icon-button" aria-label={'Move turn ' + position + ' later'} title="Move later" disabled={isLast} onClick={() => onMove(1)}><ArrowDown size={17} aria-hidden="true" /></button>
        <button type="button" className="icon-button" aria-label={'Remove turn ' + position} title="Remove turn" disabled={!canRemove} onClick={onRemove}><Trash2 size={16} aria-hidden="true" /></button>
      </div>
    </header>
    <div className="voice-turn-settings">
      <label className="voice-field">
        <span><AudioLines size={14} aria-hidden="true" /> Voice</span>
        <SelectField value={model?.id ?? ''} required onChange={event => onChange({ modelId: event.target.value, style: undefined, language: undefined, instruction: undefined })}>
          {!model && <option value="" disabled>Choose a voice</option>}
          {models.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </SelectField>
      </label>
    </div>
    <label className="voice-field">
      Line
      <textarea
        className="field"
        ref={text}
        rows={3}
        maxLength={MAX_SCRIPT_CHARS}
        placeholder="Write dialogue"
        value={turn.text}
        aria-invalid={getScriptCueIssues(turn.text, model).length > 0 || undefined}
        required
        onChange={event => onChange({ text: event.target.value })}
      />
    </label>
    <ScriptCues model={model} text={turn.text} textareaRef={text} onChange={value => onChange({ text: value })} />
    <NarrationControls value={turn.narration} onChange={narration => onChange({ narration })}
      disabled={busy || !model} hasReference={Boolean(model?.styles.length)} selectionSummary={[
        ...(model?.engine === 'qwen' && turn.language && turn.language !== 'auto' ? [turn.language] : []),
        ...(turn.style && model?.styles.includes(turn.style) ? [turn.style] : []),
        ...(model?.engine === 'voxcpm2' && turn.instruction?.trim() ? ['Custom emotion'] : []),
      ]}>
      {model?.engine === 'qwen' && <VoiceLanguageField model={model} value={turn.language} onChange={language => onChange({ language })} />}
      {model && model.styles.length > 0 && <label className="voice-field">
        Reference delivery
        <SelectField value={turn.style && model.styles.includes(turn.style) ? turn.style : ''} onChange={event => onChange({ style: event.target.value || undefined })}>
          <option value="">Default reference</option>
          {model.styles.map(style => <option value={style} key={style}>{style}</option>)}
        </SelectField>
      </label>}
      {model?.engine === 'voxcpm2' && <EmotionInstructions value={turn.instruction} onChange={instruction => onChange({ instruction })} />}
    </NarrationControls>
  </li>
}
