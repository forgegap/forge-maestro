import { useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowLeft, ArrowRight, AudioLines, BriefcaseBusiness,
  Check, ChevronDown, CircleHelp, Download, FileUp, FolderOpen, HardDrive, House, Library, MessagesSquare, Mic,
  Monitor, Moon, Plug, Plus, Radio, Sparkles, Sun, UserRound, Volume2, X,
} from 'lucide-react'
import type { ChangeEvent, CSSProperties, FormEvent, ReactNode } from 'react'
import { availableEngines, defaultEngine, engines, isIntelMac } from './catalog'
import { MAX_SCRIPT_CHARS } from './contracts'
import type { AudioFormat, DialogueTurn, Engine, Job, Model, NarrationSettings, Studio, TrainingMode, Use, VoiceLabel } from './contracts'
import { HomeVoiceNote } from './home/HomeVoiceNote'
import { IntegrationsPage } from './integrations/IntegrationsPage'
import { ModelChoices, estimateModelChoice } from './setup/ModelChoices'
import { RecordingExamplePreparation } from './setup/RecordingExamplePreparation'
import { DeviceReadinessPanel } from './device/DeviceReadiness'
import type { DeviceReadinessReport } from './device/DeviceReadiness'
import { MotionStep } from './ui/MotionStep'
import { StudioInfo } from './ui/StudioInfo'
import { SelectField } from './ui/SelectField'
import { SidebarResize, useSidebarWidth } from './ui/SidebarResize'
import { AuditionScenarios } from './voice/AuditionScenarios'
import { DialogueEditor } from './voice/DialogueEditor'
import { GenerationActivity, generationStatusText } from './voice/GenerationActivity'
import { NarrationControls } from './voice/NarrationControls'
import { EmotionInstructions } from './voice/EmotionInstructions'
import { VoiceLanguageField } from './voice/VoiceLanguageField'
import { getScriptCueIssues, ScriptCues } from './voice/ScriptCues'
import { VoiceProfileEditor, VoiceProfileFields } from './voice/VoiceProfile'
import RecordingSession from './recording/RecordingSession'
import { evaluationPrompts, longPromptsForLevel, promptsForLevel } from './recording/corpus'
import { JobTiming, TrainingOptions } from './training/JobTiming'
import { formatElapsed } from './training/job-timing'

type Page = 'setup' | 'overview' | 'record' | 'train' | 'library' | 'dialogue' | 'integrations'

const sections = [
  { id: 'overview', title: 'Home', icon: House, help: 'setup' },
  { id: 'record', title: 'Record', icon: Mic, help: 'recording' },
  { id: 'train', title: 'Training', icon: Activity, help: 'training' },
  { id: 'library', title: 'Voice library', icon: Library, help: 'library' },
  { id: 'dialogue', title: 'Dialogue', icon: MessagesSquare, help: 'dialogue' },
  { id: 'integrations', title: 'Integrations', icon: Plug, help: 'integrations' },
] as const

const formatOptions: Record<AudioFormat, string> = {
  wav: 'WAV', mp3: 'MP3', m4a: 'M4A', flac: 'FLAC', ogg: 'Ogg Vorbis',
  opus: 'Opus', aiff: 'AIFF', webm: 'WebM', aac: 'AAC',
}

const wave = [8,14,12,23,34,19,32,48,31,22,39,56,43,27,49,71,58,32,64,93,73,40,52,69,49,31,27,44,29,18,34,21,12,18,10,6]

function Waveform({ className = '' }: { className?: string }) {
  return <span className={`waveform ${className}`} aria-hidden="true">
    {wave.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
  </span>
}

function Logo() {
  return <span className="logo"><span className="logo-icon"><AudioLines size={19} strokeWidth={2.5} /></span><strong>ForgeMaestro</strong></span>
}

function duration(ms: number) {
  if (!ms) return '0 min'
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`
}

function dateLabel(date: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date))
}

function isActive(job: Job) {
  return job.state === 'queued' || job.state === 'running'
}

function message(cause: unknown) {
  return cause instanceof Error ? cause.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(cause)
}

function Empty({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return <div className="card empty">
    <div className="section-icon">{icon}</div>
    <h2>{title}</h2>
    <p>{description}</p>
    {action}
  </div>
}

function useReadiness(engine: Engine | undefined, enabled: boolean, preparationFinishedAt?: string, trainingMode: TrainingMode = 'clone') {
  const [report, setReport] = useState<DeviceReadinessReport | null>(null)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const requestId = useRef(0)

  async function recheck() {
    if (!engine) return
    const id = ++requestId.current
    setChecking(true)
    setError('')
    try {
      const next = await window.maestro.getDeviceReadiness({ engine, ...(engine === 'voxcpm2' ? { trainingMode } : {}) })
      if (id === requestId.current) setReport(next)
    } catch (cause) {
      if (id === requestId.current) {
        setReport(null)
        setError(message(cause))
      }
    } finally {
      if (id === requestId.current) setChecking(false)
    }
  }

  useEffect(() => {
    setReport(null)
    setError('')
    setChecking(false)
    if (enabled) void recheck()
    return () => { requestId.current++ }
  }, [engine, enabled, preparationFinishedAt, trainingMode])

  const currentReport = report && report.engine === engine && (engine !== 'voxcpm2' || report.trainingMode === trainingMode) ? report : null
  return { report: currentReport, error, checking: checking || (enabled && !currentReport && !error), onRecheck: () => void recheck() }
}

function ModelPreparation({ engine, jobs, device, runtime, run }: {
  engine: Engine
  jobs: Job[]
  device: ReturnType<typeof useReadiness>
  runtime: Studio['runtime']
  run: (action: () => Promise<unknown>) => Promise<void>
}) {
  const latest = jobs.find(job => job.kind === 'preparation' && job.engine === engine)
  const [starting, setStarting] = useState(false)
  const downloaded = latest?.state === 'succeeded' && device.report?.limits.cachedAssets === true

  if (latest && isActive(latest)) {
    return <JobCard job={latest} label={'Preparing ' + engines[engine].name} history={jobs} runtime={runtime}
      cancel={() => void run(() => window.maestro.cancelJob({ jobId: latest.id }))} />
  }

  if (downloaded) {
    const elapsed = Date.parse(latest.finishedAt ?? '') - Date.parse(latest.createdAt)
    return <p className="success-note" role="status"><Check size={16} /> Model files are ready on this device.
      {latest.timing && elapsed >= 1000 ? ` Preparation took ${formatElapsed(elapsed)}.` : ''}</p>
  }

  async function prepare() {
    setStarting(true)
    try {
      await run(() => window.maestro.startPreparation({ engine }))
    } finally {
      setStarting(false)
    }
  }

  return <section className="card train-card" aria-label="Prepare model downloads">
    <div className="card-title">
      <span className="section-icon"><Download size={21} /></span>
      <div><h2>Prepare model files</h2><p>Download the model and runtime now. You can keep recording while they download.</p></div>
    </div>
    {device.report?.ready && !device.report.limits.cachedAssets && <p className="muted">
      {engine === 'voxcpm2' ? 'Download time depends on your connection.' : `${estimateModelChoice(engine, runtime, device.report).setup} for setup. Your connection speed can change this.`}
    </p>}
    {latest?.state === 'failed' && <p className="error" role="alert">{latest.error}</p>}
    <button className="button button-secondary" type="button" disabled={
      starting || device.checking || device.report?.ready !== true || jobs.some(isActive)
    } onClick={() => void prepare()}><Download size={17} /> {starting ? 'Starting…' : latest?.state === 'failed' ? 'Retry downloads' : 'Prepare model'}</button>
  </section>
}

function Setup({ runtime, jobs, onCreate, onClose, onIntegrations, run }: {
  runtime: Studio['runtime']
  jobs: Job[]
  run: (action: () => Promise<unknown>) => Promise<void>
  onCreate: (settings: { use: Use; name: string; engine: Engine; labels: VoiceLabel[] }) => Promise<void>
  onClose?: () => void
  onIntegrations?: () => void
}) {
  const [step, setStep] = useState(0)
  const [use, setUse] = useState<Use>('personal')
  const [engine, setEngine] = useState<Engine>(() => defaultEngine(runtime))
  const [name, setName] = useState('')
  const [labels, setLabels] = useState<VoiceLabel[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const preparation = jobs.find(job => job.kind === 'preparation' && job.engine === engine)
  const device = useReadiness(engine, step === 2, preparation?.finishedAt)

  function pickUse(next: Use) {
    if (!availableEngines(next).includes(engine)) setEngine(defaultEngine(runtime))
    setUse(next)
    setStep(1)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await onCreate({
        use, engine, name: name.trim(),
        labels: labels.filter(({ label, value }) => label.trim() || value.trim()),
      })
    } catch (error) {
      setError(message(error))
      setBusy(false)
    }
  }

  return <div className="setup">
    <header className="setup-top drag"><Logo /><span className="setup-privacy"><HardDrive size={15} /> Local voice studio</span>
      {onClose && <button className="icon-button no-drag" aria-label="Close setup" onClick={onClose}><X size={20} /></button>}
    </header>
    <main className="setup-main">
      <div className="setup-panel">
        <div className="steps" aria-hidden="true">{[0, 1, 2, 3].map(item => <i className={item <= step ? 'reached' : ''} key={item} />)}</div>
        <MotionStep step={step}>
        <section className="setup-question">
          <div className="eyebrow muted">Step {step + 1} of 4</div>
          {step === 0 && <>
            <div className="title-line"><h1 tabIndex={-1}>How will you use<br />your voice?</h1><StudioInfo topic="usage" /></div>
            <p className="setup-copy">We’ll show models licensed for your use.</p>
            <div className="usage-options">
              {([
                ['personal', UserRound, 'Personal use', 'Private projects, experiments and narration.'],
                ['commercial', BriefcaseBusiness, 'Commercial use', 'Client work, products and paid content.'],
              ] as const).map(([value, Icon, label, detail]) =>
                <button className="choice usage-choice" key={value} onClick={() => pickUse(value)}>
                  <span className="section-icon"><Icon size={24} /></span>
                  <strong>{label}</strong><span>{detail}</span><ArrowRight className="choice-arrow" size={18} />
                </button>
              )}
            </div>
            {onIntegrations && <button type="button" className="button button-ghost mcp-onboarding-link" onClick={onIntegrations}>
              <Plug size={16} aria-hidden="true" /> Open integrations
            </button>}
          </>}
          {step === 1 && <>
            <div className="title-line"><h1 tabIndex={-1}>Choose a model</h1><StudioInfo topic="engine" /></div>
            <ModelChoices use={use} runtime={runtime} onSelect={value => { setEngine(value); setStep(2) }} />
          </>}
          {step === 2 && <>
            <div className="title-line"><h1 tabIndex={-1}>Check your device</h1><StudioInfo topic="readiness" /></div>
            <p className="setup-copy">Check the requirements for {engines[engine].name}.</p>
            <div className="job-list">
              <DeviceReadinessPanel {...device} />
              <ModelPreparation engine={engine} jobs={jobs} device={device} runtime={runtime} run={run} />
              <RecordingExamplePreparation jobs={jobs} />
            </div>
            <button className="button button-primary setup-continue" disabled={device.checking} onClick={() => setStep(3)}>Continue <ArrowRight size={17} /></button>
          </>}
          {step === 3 && <>
            <div className="title-line"><h1 tabIndex={-1}>Name your voice</h1><StudioInfo topic="setup" /></div>
            <p className="setup-copy">Name your project in the voice library.</p>
            <form className="card naming-form" onSubmit={submit}>
              <VoiceProfileFields name={name} labels={labels} onNameChange={setName} onLabelsChange={setLabels} disabled={busy} />
              <div className="naming-meta"><span className="pill">{engines[engine].name} {engines[engine].variant}</span><span className="pill">{use === 'personal' ? 'Personal use' : 'Commercial use'}</span></div>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="button button-primary" disabled={!name.trim() || busy}>{busy ? 'Creating voice project…' : 'Open recording studio'} <ArrowRight size={17} /></button>
            </form>
          </>}
        </section>
        </MotionStep>
        {step > 0 && <button className="button button-ghost setup-back" onClick={() => { setStep(step - 1); setError('') }} disabled={busy}><ArrowLeft size={17} /> Back</button>}
      </div>
      <aside className="setup-aside" aria-hidden="true">
        <div className="visual-orbit orbit-outer" /><div className="visual-orbit orbit-inner" />
        <div className="setup-signal"><Waveform /></div>
      </aside>
    </main>
  </div>
}

function JobCard({ job, label, cancel, openVoice, history, runtime }: {
  job: Job; label: string; cancel: () => void; openVoice?: () => void; history?: Job[]; runtime?: Studio['runtime']
}) {
  const [showLogs, setShowLogs] = useState(false)
  const logs = useRef<HTMLPreElement>(null)
  const active = isActive(job)
  const value = job.progress && Math.round(Math.max(0, Math.min(1, job.progress)) * 100)
  const synthesis = job.kind === 'synthesis'
  const stage = synthesis ? generationStatusText(job.stage) : job.stage

  useEffect(() => {
    if (logs.current && active) logs.current.scrollTop = logs.current.scrollHeight
  }, [job.logs.length, active])

  return <article className="card job">
    <div className="job-heading">
      <span className="section-icon"><Activity size={22} /></span>
      <div><strong>{label}</strong><p role={active ? 'status' : undefined}>{stage}</p></div>
      <span className={`pill state-${job.state}`}>{({ queued: 'Queued', running: 'Running', succeeded: 'Complete', failed: 'Failed', cancelled: 'Cancelled' })[job.state]}</span>
    </div>
    {synthesis
      ? <GenerationActivity job={job} observedStages={job.timing?.phases.map(phase => phase.label)} />
      : active && <div className="job-progress"><progress max={100} value={value || undefined} aria-label={stage} />{value ? <span>{value}%</span> : null}</div>}
    <JobTiming job={job} history={history} runtime={runtime} />
    {job.error && <p className="error" role="alert">{job.error}</p>}
    <div className="job-actions">
      {openVoice && <button className="button button-secondary" onClick={openVoice}>Open voice <ArrowRight size={16} /></button>}
      {job.logs.length > 0 && <button className="button button-ghost" onClick={() => setShowLogs(!showLogs)} aria-expanded={showLogs}>Technical details <ChevronDown size={15} /></button>}
      {active && <button className="button button-ghost" onClick={cancel}>Cancel</button>}
    </div>
    {showLogs && <pre ref={logs} className="job-logs">{job.logs.join('\n')}</pre>}
  </article>
}

function AudioResult({ jobId, url }: { jobId: string; url: string }) {
  const [format, setFormat] = useState<AudioFormat>('wav')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')

  async function save() {
    setSaved('')
    setError('')
    setSaving(true)
    try {
      const file = await window.maestro.exportAudio({ jobId, format })
      if (file) setSaved(`Saved ${file.name}.`)
    } catch (cause) {
      setError(message(cause))
    } finally {
      setSaving(false)
    }
  }

  return <section className="audio-result" aria-label="Spoken script">
    <audio controls src={url} aria-label="Generated voice audio" />
    <div className="audio-export">
      <label htmlFor="export-format">Audio format</label>
      <SelectField id="export-format" value={format} disabled={saving} onChange={event => setFormat(event.target.value as AudioFormat)}>
        {Object.entries(formatOptions).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </SelectField>
      <button className="button button-secondary" disabled={saving} onClick={() => void save()}>
        <Download size={16} /> {saving ? 'Saving audio…' : 'Save audio'}
      </button>
    </div>
    {saved && <p className="success-note" role="status"><Check size={15} /> {saved}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>
}

function PlayVoice({ models, state, selected, setSelected, run, report }: {
  models: Model[]
  state: Studio
  selected: Model
  setSelected: (model: Model) => void
  run: (action: () => Promise<unknown>) => Promise<void>
  report: (error: unknown) => void
}) {
  const [text, setText] = useState(() => localStorage.getItem('maestro-script-draft') ?? '')
  const [style, setStyle] = useState('')
  const [language, setLanguage] = useState('english')
  const [narration, setNarration] = useState<NarrationSettings>()
  const [instruction, setInstruction] = useState<{ modelId: string; text: string }>()
  const [scriptError, setScriptError] = useState('')
  const scriptInput = useRef<HTMLInputElement>(null)
  const scriptTextarea = useRef<HTMLTextAreaElement>(null)
  const last = state.jobs.find(job => job.kind === 'synthesis' && job.modelId === selected.id)
  const busy = state.jobs.some(isActive)
  const styles = selected.styles
  const tooLong = text.length > MAX_SCRIPT_CHARS
  const cueIssues = getScriptCueIssues(text, selected)

  async function speak(script: string, outputLanguage = language) {
    await run(() => window.maestro.startSynthesis({
      modelId: selected.id, text: script, language: selected.engine === 'voxcpm2' ? 'auto' : outputLanguage, ...(style ? { style } : {}),
      ...(narration ? { narration } : {}),
      ...(selected.engine === 'voxcpm2' && instruction?.modelId === selected.id && instruction.text.trim() ? { instruction: instruction.text.trim() } : {}),
    }))
  }

  function updateScript(next: string) {
    setText(next)
    setScriptError('')
    if (next.length <= MAX_SCRIPT_CHARS) localStorage.setItem('maestro-script-draft', next)
  }

  async function importScript(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (file.size > MAX_SCRIPT_CHARS * 4) {
      setScriptError('Choose a script with no more than 20,000 characters.')
      return
    }
    try {
      const contents = (await file.text()).replace(/^﻿/, '').trim()
      if (!contents || contents.includes('\0')) throw new Error('Choose a text file containing a script.')
      if (contents.length > MAX_SCRIPT_CHARS) throw new Error('Choose a script with no more than 20,000 characters.')
      updateScript(contents)
    } catch (cause) {
      setScriptError(message(cause))
    }
  }

  return <div className="library-layout">
    <section className="model-list" aria-label="Trained voices">
      {models.map(model => <button key={model.id} className={`card voice-select ${selected.id === model.id ? 'chosen' : ''}`} aria-pressed={selected.id === model.id}
        onClick={() => {
          if (selected.id === model.id) return
          setSelected(model)
          setStyle('')
          setLanguage('english')
          setInstruction(undefined)
        }}>
        <span className="section-icon"><AudioLines size={22} /></span>
        <span><strong>{model.name}</strong><span>{engines[model.engine].name} · {dateLabel(model.createdAt)}</span>
          {model.labels?.[0] && <span className="voice-list-label">{model.labels[0].label} · {model.labels[0].value}</span>}
        </span>
      </button>)}
    </section>
    <div className="voice-workbench">
    <section className="card player">
      <div className="card-title"><span className="section-icon"><Volume2 size={24} /></span><div><h2>{selected.name}</h2><p>{engines[selected.engine].name} · {engines[selected.engine].variant}{selected.trainingMode && ` · ${selected.trainingMode === 'clone' ? 'Reference clone' : 'Fine-tuned'}`}</p></div></div>
      <AuditionScenarios onSelect={sample => { void speak(sample, 'english') }} disabled={busy} />
      <div className="script-toolbar">
        <div className="title-line"><label htmlFor="synthesis-text">Script</label><StudioInfo topic="production" /></div>
        <button className="button button-ghost" onClick={() => scriptInput.current?.click()}><FileUp size={16} /> Import script</button>
        <input ref={scriptInput} type="file" accept=".txt,.md,text/plain,text/markdown" aria-label="Import a script file" hidden onChange={event => void importScript(event)} />
      </div>
      <textarea id="synthesis-text" ref={scriptTextarea} className="field" value={text} onChange={event => updateScript(event.target.value)} rows={7} placeholder="Paste or write what you want this voice to read" spellCheck aria-describedby="script-length" aria-invalid={tooLong || cueIssues.length > 0 || undefined} />
      <p id="script-length" className={tooLong ? 'error script-count' : 'script-count'}>{text.length.toLocaleString()} / {MAX_SCRIPT_CHARS.toLocaleString()} characters</p>
      {scriptError && <p className="error" role="alert">{scriptError}</p>}
      <ScriptCues model={selected} text={text} onChange={updateScript} textareaRef={scriptTextarea} />
      <VoiceLanguageField model={selected} value={language} onChange={setLanguage} disabled={busy} />
      {evaluationPrompts.length > 1 && <label className="sample-label">Try a test prompt
        <SelectField value="" onChange={event => {
          const prompt = evaluationPrompts.find(item => item.id === event.target.value)
          if (prompt) updateScript(prompt.text)
        }}>
          <option value="" disabled>Choose a held-out line</option>
          {evaluationPrompts.filter(prompt => prompt.text).map(prompt => <option value={prompt.id} key={prompt.id}>{prompt.text}</option>)}
        </SelectField>
      </label>}
      {styles.length > 0 && <label className="sample-label">Reference delivery
        <SelectField value={style} onChange={event => setStyle(event.target.value)}>
          <option value="">Default reference</option>
          {styles.map(name => <option value={name} key={name}>{name.charAt(0).toUpperCase() + name.slice(1)}</option>)}
        </SelectField>
      </label>}
      {selected.engine === 'voxcpm2' && <EmotionInstructions value={instruction?.modelId === selected.id ? instruction.text : ''}
        onChange={text => setInstruction({ modelId: selected.id, text })} disabled={busy} />}
      <NarrationControls value={narration} onChange={setNarration} disabled={busy} hasReference={styles.length > 0} />
      <div className="player-actions">
        <button className="button button-primary" disabled={busy || tooLong || !text.trim() || cueIssues.length > 0} onClick={() => void speak(text.trim())}><Volume2 size={17} /> {last && isActive(last) ? 'Generating…' : 'Generate audio'}</button>
        <button className="button button-ghost" onClick={() => void run(() => window.maestro.revealModel({ modelId: selected.id }))}><FolderOpen size={17} /> Model files</button>
      </div>
      <SpeechResult job={last} run={run} report={report} label="Audio generation" />
    </section>
    <VoiceProfileEditor model={selected}
      onSave={input => window.maestro.saveVoiceProfile(input)}
      onImportEffect={input => window.maestro.saveVoiceEffect(input)}
      onSaveDelivery={input => window.maestro.saveVoiceDelivery(input)}
      onPlayEffect={input => window.maestro.getVoiceEffect(input)} />
    </div>
  </div>
}

function SpeechResult({ job: last, run, report, label }: {
  job?: Job
  run: (action: () => Promise<unknown>) => Promise<void>
  report: (error: unknown) => void
  label: string
}) {
  const [audio, setAudio] = useState<{ jobId: string; url: string }>()
  useEffect(() => {
    if (!last || last.state !== 'succeeded') return
    let alive = true
    let url = ''
    window.maestro.getAudio({ jobId: last.id }).then(bytes => {
      if (!alive) return
      const data = bytes instanceof Uint8Array ? new Uint8Array(bytes).buffer : bytes
      url = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
      setAudio({ jobId: last.id, url })
    }).catch(error => { if (alive) report(error) })
    return () => { alive = false; if (url) URL.revokeObjectURL(url) }
  }, [last?.id, last?.state, report])

  if (!last) return null
  if (last.state !== 'succeeded') {
    return <JobCard job={last} label={label} cancel={() => void run(() => window.maestro.cancelJob({ jobId: last.id }))} />
  }
  if (audio && audio.jobId === last.id) return <AudioResult key={audio.jobId} jobId={audio.jobId} url={audio.url} />
  return <p className="muted" role="status">Loading your audio…</p>
}

export default function App() {
  const [state, setState] = useState<Studio>()
  const [page, setPage] = useState<Page>('overview')
  const [recordingEntry, setRecordingEntry] = useState<'training' | 'long' | 'expression' | 'evaluation'>('training')
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem('maestro-project') ?? '')
  const [modelId, setModelId] = useState(() => localStorage.getItem('maestro-selected-voice') ?? '')
  const [noteJobId, setNoteJobId] = useState(() => localStorage.getItem('maestro-last-voice-note') ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [epochs, setEpochs] = useState<number>()
  const [trainingMode, setTrainingMode] = useState<TrainingMode>('clone')
  const [dark, setDark] = useState(() => localStorage.getItem('maestro-theme') === 'dark')
  const [sidebarWidth, resizeSidebar] = useSidebarWidth()
  const onError = useRef((cause: unknown) => setError(message(cause))).current
  const refreshSequence = useRef(0)
  const latestRefresh = useRef<{ sequence: number; state: Studio } | null>(null)

  async function refresh() {
    const sequence = ++refreshSequence.current
    const next = await window.maestro.getState()
    if (!latestRefresh.current || sequence > latestRefresh.current.sequence) {
      latestRefresh.current = { sequence, state: next }
      setState(next)
    }
    return latestRefresh.current.state
  }

  useEffect(() => {
    if (!window.maestro) {
      setError('Open ForgeMaestro from the desktop app to use the recording studio.')
      return
    }
    refresh().then(next => { if (next.projects.length === 0) setPage('setup') }).catch(onError)
    return window.maestro.onChange(() => { refresh().catch(onError) })
  }, [onError])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('maestro-theme', dark ? 'dark' : 'light')
  }, [dark])

  function selectProject(id: string) {
    setSelectedId(id)
    localStorage.setItem('maestro-project', id)
    setEpochs(undefined)
    setTrainingMode('clone')
    setRecordingEntry('training')
    setError('')
  }

  async function run(action: () => Promise<unknown>) {
    setError('')
    try { await action(); await refresh() } catch (error) { onError(error) }
  }

  function go(next: Page, entry: typeof recordingEntry = 'training') {
    setError('')
    setRecordingEntry(entry)
    setPage(next)
  }

  const project = state?.projects.find(entry => entry.id === selectedId) ?? state?.projects[0]
  const preparation = state?.jobs.find(job => job.kind === 'preparation' && job.engine === project?.engine)
  const device = useReadiness(project?.engine, page === 'train' && Boolean(project), preparation?.finishedAt, trainingMode)

  if (!state) return <main className="boot"><Logo /><p role={error ? 'alert' : 'status'}>{error || 'Opening your studio…'}</p></main>
  if (page === 'setup') return <Setup runtime={state.runtime} jobs={state.jobs} run={run}
    onClose={state.projects.length ? () => go('overview') : undefined}
    onIntegrations={state.projects.length ? undefined : () => go('integrations')}
    onCreate={async settings => {
      const project = await window.maestro.createProject(settings)
      selectProject(project.id)
      await refresh()
      go('record')
    }} />

  const currentSection = sections.find(section => section.id === page)
  const jobs = state.jobs.filter(job => job.projectId === project?.id && job.kind === 'training')
  const models = state.models
  const selectedModel = models.find(model => model.id === modelId) ?? models[0]
  const projectModels = models.filter(model => model.projectId === project?.id)
  const samples = project?.clips.filter(clip => !/^T\d/i.test(clip.id)) ?? []
  const pendingEnhancements = samples.filter(clip => clip.enhancement === 'pending').length
  const failedEnhancements = samples.filter(clip => clip.enhancement === 'failed').length
  const level = project?.recordingLevel ?? 'balanced'
  const professional = level === 'professional'
  const plan = [...promptsForLevel(level), ...(professional ? longPromptsForLevel(level) : [])]
  const guidedCount = plan.filter(prompt => samples.some(clip => clip.id === prompt.id)).length
  const importedCount = samples.filter(clip => clip.id.startsWith('I-')).length
  const recordedMs = samples.reduce((sum, clip) => sum + clip.durationMs, 0)
  const trainingExists = state.jobs.some(isActive)
  const noteJob = state.jobs.find(job => job.id === noteJobId)
  const backgroundPreparation = state.jobs.find(job => job.kind === 'preparation' && isActive(job))
  const engine = project ? engines[project.engine] : undefined
  const minimumClips = engine?.recording.minimumClips ?? 1
  const isVoxCPM2 = project?.engine === 'voxcpm2'
  const cloning = isVoxCPM2 && trainingMode === 'clone'
  const missingReference = (project?.engine === 'gpt-sovits' && !samples.some(clip => clip.durationMs >= 3000 && clip.durationMs <= 10000))
    || (isVoxCPM2 && !samples.some(clip => clip.durationMs >= 1000))
  const missingReferenceText = isVoxCPM2 ? 'Add a reference take of at least 1 second' : 'Add a 3 to 10 second take'

  function selectVoice(id: string) {
    setModelId(id)
    localStorage.setItem('maestro-selected-voice', id)
  }

  function openVoice(id: string) {
    selectVoice(id)
    go('library')
  }

  async function createVoiceNote(input: DialogueTurn) {
    const job = await window.maestro.startSynthesis(input)
    setNoteJobId(job.id)
    localStorage.setItem('maestro-last-voice-note', job.id)
  }

  async function train() {
    if (!project || !engine || busy || trainingExists || pendingEnhancements > 0 || device.checking || device.report?.ready !== true) return
    setBusy(true)
    await run(async () => {
      await window.maestro.startTraining({ projectId: project.id, epochs: cloning ? 1 : epochs ?? engine.epochs,
        ...(isVoxCPM2 ? { trainingMode } : {}),
      })
      go('train')
    })
    setBusy(false)
  }

  return <div className="shell" style={sidebarWidth ? { '--sidebar-preference': `${sidebarWidth}px` } as CSSProperties : undefined}>
    <aside className="sidebar" id="studio-sidebar">
      <div className="sidebar-top drag"><Logo /></div>
      <div className="sidebar-content">
        {project && <label className="project-picker">
          <span className="eyebrow muted">Voice project</span>
          <SelectField className="project-select" aria-label="Voice project" value={project.id} onChange={event => selectProject(event.target.value)}>
            {state.projects.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </SelectField>
        </label>}
        <nav aria-label="Studio navigation">
          {sections.map(({ id, title, icon: Icon }) => <button key={id} className={page === id ? 'nav active' : 'nav'} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}><Icon size={18} /> {title}</button>)}
        </nav>
        <button className="button button-secondary new-voice" onClick={() => go('setup')}><Plus size={17} /> New voice</button>
      </div>
      <footer className="sidebar-footer">
        <span className="local-status"><i /> Local storage</span>
        <button className="icon-button" title={dark ? 'Use light theme' : 'Use dark theme'} aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
      </footer>
      <SidebarResize onResize={resizeSidebar} />
    </aside>
    <div className="workspace">
      <header className="workspace-top drag"><div className="title-line">{currentSection?.title}<StudioInfo topic={currentSection?.help ?? 'setup'} /></div><span>{backgroundPreparation?.engine
        ? <><Download size={15} /> Preparing {backgroundPreparation.engine === 'kokoro' ? 'Kokoro 82M' : engines[backgroundPreparation.engine].name}</>
        : <><Monitor size={15} /> {state.runtime.platform === 'darwin' ? 'macOS' : state.runtime.platform === 'win32' ? 'Windows' : state.runtime.platform}</>}</span></header>
      <main className="workspace-content">
        {error && <div className="alert" role="alert"><CircleHelp size={18} /><span>{error}</span><button className="icon-button" aria-label="Dismiss message" onClick={() => setError('')}><X size={16} /></button></div>}
        {page === 'overview' && selectedModel && <HomeVoiceNote
          models={models}
          selectedModelId={selectedModel.id}
          onSelectVoice={selectVoice}
          onGenerate={createVoiceNote}
          busy={noteJob ? isActive(noteJob) : false}
          disabled={trainingExists && (!noteJob || !isActive(noteJob))}
          result={<SpeechResult job={noteJob}
            run={run} report={onError} label="Voice note" />}
        />}
        {page === 'overview' && project && engine && <>
          <section className="card hero">
            <div className="hero-content">
              <span className="pill"><Radio size={14} /> {project.use === 'personal' ? 'Personal voice' : 'Commercial voice'}</span>
              <h1>{project.name}</h1>
              <p>{isVoxCPM2 ? 'Record your voice, clone or fine-tune it and direct how it speaks.' : 'Record your voice, train a checkpoint and hear it read your own text.'}</p>
              <div className="actions"><button className="button button-primary" onClick={() => go('record')}><Mic size={17} /> {samples.length ? 'Continue recording' : 'Start recording'}</button>
                <button className="button button-secondary" onClick={() => go('train')}><Activity size={17} /> {isVoxCPM2 ? 'Create voice' : 'Train model'}</button>
                {(level === 'quality' || professional) && <button className="button button-ghost" onClick={() => go('record', 'long')}>Continue long reads <ArrowRight size={16} /></button>}
                {projectModels.length > 0 && <button className="button button-ghost" onClick={() => go('record', 'evaluation')}>Record a listening test</button>}
              </div>
            </div>
            <Waveform className="hero-wave" />
          </section>
          <div className="overview-grid">
            <section className="card metric-card"><span className="section-icon"><Mic size={22} /></span><div><h2>Recordings</h2><p>{guidedCount} of {plan.length} planned {professional ? "prompts" : "lines"}{importedCount > 0 ? ' · ' + importedCount + ' imported' : ''} · {duration(recordedMs)}{professional && engine ? ` / ${duration(engine.recording.targetMs[level])}` : ""} of audio</p></div><progress max={plan.length} value={guidedCount} aria-label="Planned prompts recorded" /></section>
            <section className="card metric-card"><span className="section-icon"><Sparkles size={22} /></span><div><h2>{engine.name}</h2><p>{engine.variant} · {engine.license}</p></div><span className="pill">{engine.build}</span></section>
          </div>
          {projectModels.length > 0 && <section className="card model-ready"><span className="section-icon"><Library size={22} /></span><div><h2>Voice ready to audition</h2><p>{projectModels[0].name} · {dateLabel(projectModels[0].createdAt)}</p></div><button className="button button-secondary" onClick={() => openVoice(projectModels[0].id)}>Open voice <ArrowRight size={16} /></button></section>}
        </>}
        {page === 'record' && project && <RecordingSession key={project.id} project={project} initialSection={recordingEntry} jobs={state.jobs}
          canIdentifyBackgroundSounds={!isIntelMac(state.runtime)} onDone={() => go('overview')} onRefresh={refresh} />}
        {page === 'train' && project && engine && <>
          <div className="page-title"><h1>Training</h1><p>{isVoxCPM2 ? `Clone or fine-tune ${project.name}.` : `Build a reusable voice checkpoint for ${project.name}.`}</p></div>
          {isVoxCPM2 && <section className="card train-card">
            <label className="sample-label">Voice creation method
              <SelectField value={trainingMode} disabled={busy || trainingExists} onChange={event => {
                setTrainingMode(event.target.value === 'finetune' ? 'finetune' : 'clone')
                setEpochs(undefined)
              }}>
                <option value="clone">Reference clone (default)</option>
                <option value="finetune">Fine-tune (LoRA)</option>
              </SelectField>
            </label>
            <p className="muted">{cloning ? 'Clone from a clean 3 to 10 second recording. Use at least 16 GB memory (32 GB recommended). Apple Silicon and CPU playback can be slow. NVIDIA CUDA is preferred.' : 'Fine-tuning uses your full training set. CUDA requires at least 20 GB VRAM and 32 GB system RAM (24 GB VRAM and 64 GB RAM recommended). Experimental Apple Silicon fine-tuning requires 64 GB unified memory.'}</p>
          </section>}
          <DeviceReadinessPanel {...device} />
          <ModelPreparation engine={project.engine} jobs={state.jobs} device={device} runtime={state.runtime} run={run} />
          <section className="card train-card">
            <div className="card-title"><span className="section-icon"><AudioLines size={24} /></span><div><h2>{engine.name} {engine.variant}</h2><p>{samples.length} training clips · {duration(recordedMs)} · {engine.license}</p></div></div>
            <p className="muted">{cloning ? 'Save a reusable reference voice. No training passes are required.' : 'Training prepares any missing model files. Your recordings and checkpoint stay on this device.'}</p>
            {pendingEnhancements > 0 && <p className="muted" role="status">Removing noise from {pendingEnhancements} {pendingEnhancements === 1 ? 'recording' : 'recordings'}. Training is available when enhancement finishes.</p>}
            {failedEnhancements > 0 && <p className="muted">Noise removal failed for {failedEnhancements} {failedEnhancements === 1 ? 'recording' : 'recordings'}. Original audio will be used.</p>}
            {samples.length < minimumClips || missingReference ? <button className="button button-secondary" onClick={() => go('record')}><Mic size={17} /> {samples.length < minimumClips ? minimumClips > 1 ? 'Add at least two training clips' : 'Add a training clip' : missingReferenceText}</button> :
              <>
                {!cloning && <TrainingOptions engine={project.engine} name={engine.name} defaultEpochs={engine.epochs}
                  workload={{ epochs: epochs ?? engine.epochs, clips: samples.length, audioMs: recordedMs }}
                  runtime={state.runtime} report={device.report} history={isVoxCPM2 ? state.jobs.filter(job => job.trainingMode !== 'clone') : state.jobs} onChange={setEpochs} disabled={busy || trainingExists} />}
                <button className="button button-primary" onClick={() => void train()} disabled={busy || trainingExists || pendingEnhancements > 0 || device.checking || device.report?.ready !== true || (!cloning && epochs !== undefined && (!Number.isInteger(epochs) || epochs < 1 || epochs > 100))}><Activity size={17} /> {busy ? 'Starting…' : cloning ? 'Clone voice' : isVoxCPM2 ? 'Fine-tune voice' : 'Train model'}</button>
              </>}
          </section>
          <section className="card train-card" aria-label="Expressions">
            <div className="card-title"><span className="section-icon"><Volume2 size={22} /></span>
              <div><h2>Expressions</h2><p>Record short reactions such as “Ahh,” “Bam” and “Whoa” in your own voice.</p></div>
            </div>
            {jobs.some(isActive) && <p className="muted">New takes will be included in your next training run.</p>}
            <button className="button button-secondary" onClick={() => go('record', 'expression')}><Mic size={17} /> Record expressions</button>
          </section>
          <section className="job-list" aria-label="Training runs">
            {jobs.map(job => <JobCard key={job.id} job={job} label={`${job.trainingMode === 'clone' ? 'Reference clone' : job.trainingMode === 'finetune' ? 'Fine-tuning' : 'Training'} · ${dateLabel(job.createdAt)}`}
              history={job.engine === 'voxcpm2' ? state.jobs.filter(entry => entry.kind !== 'training' || entry.trainingMode === job.trainingMode) : state.jobs} runtime={state.runtime}
              cancel={() => void run(() => window.maestro.cancelJob({ jobId: job.id }))}
              openVoice={job.modelId ? () => openVoice(job.modelId!) : undefined} />)}
          </section>
        </>}
        {page === 'library' && <>
          <div className="page-title"><h1>Voice library</h1><p>Choose a trained voice, generate your script and save the audio.</p></div>
          {selectedModel ? <PlayVoice models={models} selected={selectedModel} setSelected={model => selectVoice(model.id)} state={state} run={run} report={onError} /> :
            <Empty icon={<Library size={26} />} title="No trained voices yet" description="Completed checkpoints appear here for playback." action={<button className="button button-primary" onClick={() => go('train')}>Open training <ArrowRight size={16} /></button>} />}
        </>}
        {page === 'dialogue' && (selectedModel
          ? <DialogueEditor models={models} selectedModelId={selectedModel.id} busy={trainingExists}
            onGenerate={turns => window.maestro.startDialogue({ turns })}
            result={<SpeechResult job={state.jobs.find(job => job.dialogue)} run={run} report={onError} label="Dialogue generation" />} />
          : <Empty icon={<MessagesSquare size={26} />} title="Train a voice to make dialogue"
            description="Once a voice is ready, you can use it for any speaker turn."
            action={<button className="button button-primary" onClick={() => go('train')}>Open training <ArrowRight size={16} /></button>} />)}
        {page === 'integrations' && <IntegrationsPage hasProject={Boolean(project)} hasVoices={models.length > 0}
          onTrain={() => go(project ? 'train' : 'setup')} report={message} />}
        {!project && page !== 'library' && page !== 'dialogue' && page !== 'integrations' && <Empty icon={<Mic size={26} />} title="Create a voice project" description="Choose a model and start recording." action={<button className="button button-primary" onClick={() => go('setup')}><Plus size={17} /> New voice</button>} />}
      </main>
    </div>
  </div>
}
