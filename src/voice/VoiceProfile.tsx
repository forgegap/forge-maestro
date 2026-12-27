import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ChevronDown, FileAudio, Play, Plus, Square, Trash2, UserRound } from 'lucide-react'
import { engines } from '../catalog'
import { VoiceDrawer } from './VoiceDrawer'
import { SelectField } from '../ui/SelectField'
import type { ProfileVoice } from './ScriptCues'
import './voice.css'

export type VoiceLabel = { label: string; value: string }
type VoiceProfileInput = { modelId: string; name: string; labels: VoiceLabel[] }
type VoiceEffectInput = { modelId: string; effect: 'laughs' }

const maxLabels = 8
const maxWavBytes = 32 * 1024 * 1024
const presetLabels = ['Language', 'Accent', 'Style', 'Use case', 'Gender', 'Age']
const customLabelOption = '__custom__'

export function VoiceProfileFields({ name, labels, onNameChange, onLabelsChange, disabled, showLabels }: {
  name: string
  labels: VoiceLabel[]
  onNameChange: (name: string) => void
  onLabelsChange: (labels: VoiceLabel[]) => void
  disabled?: boolean
  showLabels?: boolean
}) {
  const nameId = useId()
  const rows = useRef<HTMLFieldSetElement>(null)
  const [customRows, setCustomRows] = useState<number[]>([])

  function addLabel() {
    onLabelsChange([...labels, { label: '', value: '' }])
    requestAnimationFrame(() => rows.current?.querySelector<HTMLSelectElement>('.voice-label-row:last-of-type select')?.focus())
  }

  function updateLabel(index: number, fields: Partial<VoiceLabel>) {
    onLabelsChange(labels.map((entry, row) => row === index ? { ...entry, ...fields } : entry))
  }

  function chooseKey(index: number, choice: string) {
    const custom = choice === customLabelOption
    setCustomRows(previous => custom ? [...previous, index] : previous.filter(row => row !== index))
    updateLabel(index, { label: custom ? '' : choice })
    if (custom) requestAnimationFrame(() => rows.current?.querySelectorAll('.voice-label-key')[index]?.querySelector('input')?.focus())
  }

  function removeLabel(index: number) {
    setCustomRows(previous => previous.filter(row => row !== index).map(row => row > index ? row - 1 : row))
    onLabelsChange(labels.filter((_, row) => row !== index))
  }

  return <div className="voice-profile-fields">
    <label className="voice-field" htmlFor={nameId}>
      Voice name
      <input id={nameId} className="field" value={name} onChange={event => onNameChange(event.target.value)} placeholder="My voice" maxLength={64} required disabled={disabled} />
    </label>
    <details className="voice-disclosure voice-label-disclosure" open={showLabels}>
      <summary><span>Labels</span><span className="voice-disclosure-count">{labels.length || 'Optional'}</span><ChevronDown size={15} className="voice-disclosure-chevron" aria-hidden="true" /></summary>
      <fieldset className="voice-labels voice-disclosure-body" aria-label="Voice labels" ref={rows} disabled={disabled}>
        {labels.map((entry, index) => {
          const custom = customRows.includes(index) || Boolean(entry.label && !presetLabels.includes(entry.label))
          const number = index + 1
          return <div className="voice-label-row" key={index}>
            <div className="voice-label-key">
              <SelectField aria-label={'Label ' + number} value={custom ? customLabelOption : entry.label} onChange={event => chooseKey(index, event.target.value)}>
                <option value="" disabled>Choose a label</option>
                {presetLabels.map(label => <option key={label}>{label}</option>)}
                <option value={customLabelOption}>Custom</option>
              </SelectField>
              {custom && <input className="field" aria-label={'Custom label ' + number} maxLength={40} placeholder="Custom label" value={entry.label} onChange={event => updateLabel(index, { label: event.target.value })} />}
            </div>
            <input className="field" aria-label={'Value for label ' + number} maxLength={80} placeholder="Value" value={entry.value} onChange={event => updateLabel(index, { value: event.target.value })} />
            <button type="button" className="icon-button" aria-label={'Remove label ' + number} onClick={() => removeLabel(index)}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        })}
        <button type="button" className="button button-ghost" onClick={addLabel} disabled={labels.length >= maxLabels}><Plus size={16} aria-hidden="true" /> Add label</button>
      </fieldset>
    </details>
  </div>
}

export function cleanVoiceLabels(labels: VoiceLabel[]) {
  return labels.map(({ label, value }) => ({ label: label.trim(), value: value.trim() })).filter(item => item.label || item.value)
}

type ProfileEditorProps = {
  model: ProfileVoice & { labels?: VoiceLabel[] }
  onSave: (input: VoiceProfileInput) => Promise<unknown>
  onImportEffect: (input: VoiceEffectInput & { wav: ArrayBuffer }) => Promise<unknown>
  onPlayEffect?: (input: VoiceEffectInput) => Promise<ArrayBuffer | Uint8Array>
  onSaveDelivery?: (input: { modelId: string; name: string; transcript: string; wav: ArrayBuffer }) => Promise<unknown>
}

export function VoiceProfileEditor(props: ProfileEditorProps) {
  return <VoiceProfileForm key={props.model.id} {...props} />
}

function VoiceProfileForm({ model, onSave, onImportEffect, onPlayEffect, onSaveDelivery }: ProfileEditorProps) {
  const formId = useId()
  const [name, setName] = useState(model.name)
  const [labels, setLabels] = useState(model.labels ?? [])
  const [hasNewTake, setHasNewTake] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState<'profile' | 'effect' | 'playback'>()
  const [playing, setPlaying] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const audio = useRef<{ element: HTMLAudioElement; url: string } | null>(null)
  const mounted = useRef(false)
  const playRequest = useRef(0)
  const effect = { modelId: model.id, effect: 'laughs' as const }
  const hasTake = hasNewTake || model.effects?.includes('laughs')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      releaseAudio(audio.current)
    }
  }, [])

  function stopPlayback() {
    playRequest.current++
    releaseAudio(audio.current)
    audio.current = null
    setPlaying(false)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || pending) return
    const normalized = cleanVoiceLabels(labels)
    if (normalized.some(item => !item.label || !item.value)) {
      setError('Fill in both fields for each label, or remove the unfinished row.')
      return
    }
    setPending('profile')
    setStatus('')
    setError('')
    try {
      await onSave({ modelId: model.id, name: name.trim(), labels: normalized })
      setLabels(normalized)
      setStatus('Voice profile saved.')
    } catch (cause) {
      setError(message(cause))
    } finally {
      setPending(undefined)
    }
  }

  async function importTake(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || pending) return
    stopPlayback()
    setStatus('')
    setError('')
    setPending('effect')
    try {
      const wav = await readVoiceWav(file)
      await onImportEffect({ ...effect, wav })
      setHasNewTake(true)
      setStatus('Laugh take saved.')
    } catch (cause) {
      setError(message(cause))
    } finally {
      setPending(undefined)
    }
  }

  async function playTake() {
    if (!onPlayEffect || pending) return
    if (playing) {
      stopPlayback()
      return
    }
    setError('')
    const request = ++playRequest.current
    setPending('playback')
    try {
      const bytes = await onPlayEffect(effect)
      if (!mounted.current || request !== playRequest.current) return
      const data = bytes instanceof Uint8Array ? new Uint8Array(bytes).buffer : bytes
      const url = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
      const element = new Audio(url)
      audio.current = { element, url }
      element.onended = stopPlayback
      await element.play()
      if (mounted.current && audio.current?.element === element) setPlaying(true)
    } catch (cause) {
      if (request !== playRequest.current) return
      stopPlayback()
      setError(message(cause))
    } finally {
      setPending(undefined)
    }
  }

  return <VoiceDrawer label="Voice profile" context={engines[model.engine].name} onClose={stopPlayback}
    trigger={<><UserRound size={16} aria-hidden="true" /> Voice profile</>} buttonClass="button button-secondary">
    {() => <>
      <form id={formId} onSubmit={event => void save(event)}>
        <VoiceProfileFields showLabels name={name} labels={labels} onNameChange={setName} onLabelsChange={setLabels} disabled={Boolean(pending)} />
      </form>
      <div className="voice-effects">
        <span className="section-icon"><FileAudio size={16} aria-hidden="true" /></span>
        <strong title={hasTake ? 'Available as [laughs] in scripts.' : 'Add a laugh cue from a WAV.'}>Laugh take</strong>
        <div className="voice-button-row">
          {hasTake && onPlayEffect && <button type="button" className="button button-ghost" disabled={Boolean(pending)} onClick={() => void playTake()}>
            {playing ? <Square size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}{playing ? 'Stop' : 'Play take'}
          </button>}
          <button type="button" className="button button-secondary" disabled={Boolean(pending)} onClick={() => input.current?.click()}>
            {hasTake ? 'Replace WAV' : 'Import WAV'}
          </button>
          <input hidden ref={input} type="file" accept=".wav,audio/wav,audio/x-wav" aria-label="Import a laugh WAV" onChange={event => void importTake(event)} />
        </div>
      </div>
      {onSaveDelivery && model.engine !== 'qwen' && <VoiceDeliveryForm model={model} onSave={onSaveDelivery} />}
      <button form={formId} type="submit" className="button button-primary" disabled={!name.trim() || Boolean(pending)}>{pending === 'profile' ? 'Saving…' : 'Save profile'}</button>
      {status && !error && <p className="success-note" role="status">{status}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </>}
  </VoiceDrawer>
}

function VoiceDeliveryForm({ model, onSave }: {
  model: ProfileVoice
  onSave: NonNullable<ProfileEditorProps['onSaveDelivery']>
}) {
  const [name, setName] = useState('')
  const [transcript, setTranscript] = useState('')
  const [file, setFile] = useState<File>()
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    const cue = name.trim()
    const spoken = transcript.trim()
    if (!cue || !spoken || !file || saving) return
    setError('')
    setStatus('')
    if (/[\[\]\r\n]/.test(cue) || ['neutral', 'default', 'pause', 'laughs'].includes(cue.toLowerCase())) {
      setError('Choose a different cue name. Leave out brackets and use a name other than neutral, default, pause or laughs.')
      return
    }
    if (model.styles.some(style => style.toLowerCase() === cue.toLowerCase())) {
      setError('This voice already has a delivery with that name.')
      return
    }
    setSaving(true)
    try {
      const wav = await readVoiceWav(file)
      const decoded = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(wav.slice(0))
      if (decoded.duration < 3 || decoded.duration > 10) {
        throw new Error('Choose a reference WAV that is 3 to 10 seconds long.')
      }
      await onSave({ modelId: model.id, name: cue, transcript: spoken, wav })
      setStatus('Saved [' + cue + ']. You can now use it in a script.')
      setName('')
      setTranscript('')
      setFile(undefined)
      if (fileInput.current) fileInput.current.value = ''
    } catch (cause) {
      setError(message(cause))
    } finally {
      setSaving(false)
    }
  }

  return <div className="voice-deliveries">
    <details className="voice-delivery voice-disclosure">
      <summary aria-label="Add a delivery">
        <span>Saved deliveries</span><Plus size={16} className="voice-disclosure-chevron" aria-hidden="true" />
      </summary>
      <form className="voice-profile-form voice-disclosure-body" onSubmit={event => void save(event)}>
        <p className="muted">Use the cue name in scripts.</p>
        <label className="voice-field">
          Cue name
          <input className="field" value={name} onChange={event => setName(event.target.value)} placeholder="e.g. building tension" maxLength={40} required disabled={saving} />
        </label>
        <label className="voice-field">
          Words spoken in the recording
          <textarea className="field" value={transcript} onChange={event => setTranscript(event.target.value)} rows={2} maxLength={400} required disabled={saving} />
        </label>
        <label className="voice-field">
          Reference WAV, 3 to 10 seconds
          <input
            type="file"
            className="field"
            accept=".wav,audio/wav,audio/x-wav"
            ref={fileInput}
            required
            disabled={saving}
            onChange={event => setFile(event.target.files?.[0])}
          />
        </label>
        <button type="submit" className="button button-secondary" disabled={!name.trim() || !transcript.trim() || !file || saving}>{saving ? 'Saving…' : 'Save delivery'}</button>
        {status && <p className="success-note" role="status">{status}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </details>
    {model.styles.length > 0 && <ul className="voice-tags" role="list" aria-label="Saved deliveries">
      {model.styles.map(style => <li key={style}>{style}</li>)}
    </ul>}
  </div>
}

async function readVoiceWav(file: File) {
  if (file.size === 0 || file.size > maxWavBytes) throw new Error('Choose a WAV file under 32 MB.')
  const wav = await file.arrayBuffer()
  const header = new Uint8Array(wav, 0, Math.min(12, wav.byteLength))
  if (String.fromCharCode(...header.slice(0, 4)) !== 'RIFF' || String.fromCharCode(...header.slice(8, 12)) !== 'WAVE') {
    throw new Error('Choose a PCM WAV audio file.')
  }
  return wav
}

function releaseAudio(active: { element: HTMLAudioElement; url: string } | null) {
  if (!active) return
  active.element.onended = null
  active.element.pause()
  URL.revokeObjectURL(active.url)
}

function message(cause: unknown) {
  return cause instanceof Error ? cause.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(cause)
}
