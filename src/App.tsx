import { Fragment, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight, ChevronsUpDown, ChevronRight, Layers, LockKeyhole, ShieldCheck, Cpu, FileAudio, PanelLeft,
  Activity, ArrowLeft, ArrowRight, AudioLines, BriefcaseBusiness,
  Check, ChevronDown, CircleHelp, Download, FolderOpen, HardDrive, Headphones, House, Library, MessagesSquare, Mic,
  Moon, Plug, Plus, Sun, UserRound, X,
} from 'lucide-react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { availableEngines, defaultEngine, engines, isIntelMac } from './catalog'
import { MAX_SCRIPT_CHARS } from './contracts'
import type { AudioFormat, DialogueTurn, Engine, Job, Model, NarrationSettings, Studio, TrainingMode, Use, VoiceLabel } from './contracts'
import { HomeVoiceNote } from './home/HomeVoiceNote'
import { IntegrationsPage } from './integrations/IntegrationsPage'
import { SetupCrest } from './setup/SetupCrest'
import { ModelChoices } from './setup/ModelChoices'
import { RecordingExamplePreparation, recordingExamplePreparation } from './setup/RecordingExamplePreparation'
import { DeviceReadinessPanel } from './device/DeviceReadiness'
import type { DeviceReadinessReport } from './device/DeviceReadiness'
import { MotionStep } from './ui/MotionStep'
import { StudioInfo } from './ui/StudioInfo'
import { SelectField } from './ui/SelectField'
import { Composer } from './ui/Composer'
import { ImportScript } from './voice/ImportScript'
import { AudioPlayer } from './ui/AudioPlayer'
import { VoiceMark } from './ui/VoiceMark'
import { SidebarResize, useCompactSidebar, useSidebarWidth } from './ui/SidebarResize'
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

function Logo() {
  return <span className="logo">
    <span className="logo-icon" aria-hidden="true">
      <svg width="18" height="24" viewBox="9 4 30 40" fill="currentColor">
        <path d="M9 44V20A16 16 0 0 1 25 4H39L34.65 14.5H25A5.5 5.5 0 0 0 19.5 20V44Z" />
      </svg>
    </span>
    <strong>ForgeMaestro</strong>
  </span>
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
  const [startError, setStartError] = useState('')
  const downloaded = device.report?.limits.cachedAssets === true

  if (latest && isActive(latest)) {
    return <JobCard job={latest} label={'Preparing ' + engines[engine].name} history={jobs} runtime={runtime}
      cancel={() => void run(() => window.maestro.cancelJob({ jobId: latest.id }))} />
  }

  async function prepare() {
    setStarting(true)
    try {
      setStartError('')
      await run(async () => {
        try {
          await window.maestro.startPreparation({ engine })
        } catch (cause) {
          setStartError(message(cause))
        }
      })
    } finally {
      setStarting(false)
    }
  }

  return <section className="card fg-lit model-files" aria-label="Model files">
    <div className="row">
      <span className="symbol peri"><Layers size={18} aria-hidden="true" /></span>
      <div className="model-files-copy">
        <h2 className="fg-card-title">{engines[engine].name} {engines[engine].variant}</h2>
        <p className="fg-caption muted">{downloaded ? engines[engine].license : 'Download now or during training.'}</p>
      </div>
      {downloaded
        ? <span className="pill model-preparation-ready" role="status"><Check size={13} /> Model files ready</span>
        : <button className="button button-secondary" type="button" disabled={
          starting || device.checking || device.report?.ready !== true || jobs.some(isActive)
        } onClick={() => void prepare()}><Download size={14} />{starting ? 'Starting…' : latest?.state === 'failed' ? 'Retry download' : 'Prepare'}</button>}
    </div>
    {!downloaded && (startError || latest?.state === 'failed') && <p className="error" role="alert">{startError || latest?.error}</p>}
  </section>
}

function Setup({ runtime, jobs, onCreate, onClose, onIntegrations, run, themeControl }: {
  themeControl?: ReactNode
  runtime: Studio['runtime']
  jobs: Job[]
  run: (action: () => Promise<unknown>) => Promise<void>
  onCreate: (settings: { use: Use; name: string; engine: Engine; labels: VoiceLabel[] }) => Promise<void>
  onClose?: () => void
  onIntegrations?: () => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const [details, setDetails] = useState(false)
  const [use, setUse] = useState<Use>('personal')
  const [engine, setEngine] = useState<Engine>(() => defaultEngine(runtime))
  const [name, setName] = useState('')
  const [labels, setLabels] = useState<VoiceLabel[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const preparation = jobs.find(job => job.kind === 'preparation' && job.engine === engine)
  const examples = recordingExamplePreparation(jobs)
  const device = useReadiness(engine, step === 2, preparation?.finishedAt)

  const incompleteLabel = labels.some(entry => Boolean(entry.label.trim()) !== Boolean(entry.value.trim()))

  useEffect(() => {
    viewport.current?.scrollTo(0, 0)
  }, [step])

  function pickUse(next: Use) {
    if (!availableEngines(next).includes(engine)) setEngine(defaultEngine(runtime))
    setUse(next)
    setStep(1)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || incompleteLabel || busy) return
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

  function back(index: number) {
    setStep(index)
    setError('')
  }

  return <div className="setup" ref={viewport}>
    <header className="setup-top drag">
      <Logo />
      <span className="setup-privacy fg-body-sm muted"><HardDrive size={16} /> Local voice studio</span>
      {themeControl}
      <StudioInfo topic={(['usage', 'engine', 'readiness', 'setup'] as const)[step]} />
      {onClose && <button className="icon-button" aria-label="Close setup" onClick={onClose}><X size={18} /></button>}
    </header>
    <main className="setup-main">
      <div className="setup-panel">
        <ol className="setup-steps" aria-label="Voice setup">
          {['Use', 'Model', 'Device', 'Voice'].map((label, index) => (
            <li key={label} data-complete={index < step}>
              <button type="button" disabled={index >= step || busy} aria-current={index === step ? 'step' : undefined}
                onClick={() => back(index)}>
                <span>{index < step ? <Check size={13} strokeWidth={3} /> : index + 1}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>
        <MotionStep step={step}>
          <section className="setup-question">
            <h1 tabIndex={-1} className="fg-display-lg">
              {['How will you use your voice?', 'Choose a model', 'Check your device', 'Name your voice'][step]}
            </h1>
            {step === 0 && <>
              <div className="usage-options">
                {([
                  ['personal', UserRound, 'Personal use', 'Private projects, experiments and narration.'],
                  ['commercial', BriefcaseBusiness, 'Commercial use', 'Client work, products and paid content.'],
                ] as const).map(([value, Icon, label, detail]) =>
                  <button className="card fg-lit usage-choice" key={value} onClick={() => pickUse(value)}>
                    <span className={value === 'personal' ? 'symbol large coral' : 'symbol large amber'}><Icon size={21} /></span>
                    <span className="setup-description">
                      <strong className="fg-title-sm">{label}</strong>
                      <span className="fg-body-sm muted">{detail}</span>
                    </span>
                    <ArrowRight size={18} />
                  </button>
                )}
              </div>
              <div className="setup-actions">
                <p className="fg-caption muted">We’ll show models licensed for your use.</p>
                {onIntegrations && <button type="button" className="button button-ghost" onClick={onIntegrations}>
                  <Plug size={16} aria-hidden="true" /> Integrations
                </button>}
              </div>
            </>}
            {step === 1 && <ModelChoices details={details} use={use} runtime={runtime} onSelect={value => { setEngine(value); setStep(2) }} />}
            {step === 2 && <div className="job-list">
              <DeviceReadinessPanel {...device} />
              <ModelPreparation key={engine} engine={engine} jobs={jobs} device={device} runtime={runtime} run={run} />
              <details className="setup-examples">
                <summary>
                  <span className="symbol"><Headphones size={17} aria-hidden="true" /></span>
                  <span className="setup-description">
                    <strong>Pronunciation examples</strong>
                    <span className="fg-caption muted">Kokoro 82M · {examples?.state === 'succeeded' ? 'Ready' : examples && isActive(examples) ? 'Preparing…' : 'Optional download'}</span>
                  </span>
                  <ChevronDown size={16} aria-hidden="true" />
                </summary>
                <RecordingExamplePreparation jobs={jobs} compact />
              </details>
            </div>}
            {step === 3 && <form className="naming-form" id="naming" onSubmit={submit}>
              <div className="row naming-meta">
                <span className="pill">{engines[engine].name} {engines[engine].variant}</span>
                <span className="pill">{use === 'personal' ? 'Personal use' : 'Commercial use'}</span>
              </div>
              <VoiceProfileFields showLabels name={name} labels={labels} onNameChange={setName} onLabelsChange={setLabels} disabled={busy} />
              {incompleteLabel && <p className="error" role="alert">Complete both fields or remove the label.</p>}
              <p className="row fg-body-sm muted"><ShieldCheck size={17} /> Only use recordings you have permission to train on.</p>
              {error && <p className="error" role="alert">{error}</p>}
            </form>}
            {step > 0 && <div className="setup-actions">
              <button className="button button-ghost setup-back" onClick={() => back(step - 1)} disabled={busy}><ArrowLeft size={16} /> Back</button>
              {step === 1 && <button className="button button-ghost model-details-toggle" type="button" aria-expanded={details}
                onClick={() => setDetails(value => !value)}>
                {details ? 'Hide model details' : 'Compare model details'} <ChevronDown size={15} aria-hidden="true" />
              </button>}
              {step === 2 && <button className="button button-primary setup-continue" disabled={device.checking} onClick={() => setStep(3)}>Continue <ArrowRight size={16} /></button>}
              {step === 3 && <button form="naming" type="submit" className="button button-primary" disabled={!name.trim() || incompleteLabel || busy}>
                {busy ? 'Creating voice project…' : 'Open recording studio'} <ArrowRight size={16} />
              </button>}
            </div>}
          </section>
        </MotionStep>
      </div>
      <aside className="setup-aside">
        <SetupCrest step={step} />
        <p className="row muted fg-body-sm"><LockKeyhole size={15} /> Recordings and generated audio stay on this device.</p>
      </aside>
    </main>
  </div>
}

// Match save_reference_recordings and model_reference in the VoxCPM2 runner.
// Prefer a complete 3–10s reference, then the shortest longer take, then a shorter one.
function defaultReference(samples: Studio['projects'][number]['clips']) {
  const eligible = samples.filter(clip => clip.durationMs >= 1000)
  const style = (clip: typeof samples[number]) => (clip.style || 'neutral').trim().toLowerCase()
  const preferred = eligible.find(clip => style(clip) === 'neutral') ?? eligible[0]
  if (!preferred) return
  function rank(ms: number) {
    return ms < 3000 ? 0 : ms > 10000 ? 1 : 2
  }
  return eligible.filter(clip => style(clip) === style(preferred)).sort((a, b) =>
    rank(b.durationMs) - rank(a.durationMs) ||
    (a.durationMs > 10000 ? a.durationMs - b.durationMs : b.durationMs - a.durationMs)
  )[0]
}

function ReferencePreview({ projectId, samples }: {
  projectId: string
  samples: Studio['projects'][number]['clips']
}) {
  const candidate = defaultReference(samples)
  const promptId = candidate?.id
  const variant = candidate?.audioVariant
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    setUrl('')
    setError('')
    if (!promptId) return
    let active = true
    let source = ''
    window.maestro.getClip({ projectId, promptId, variant }).then(bytes => {
      if (!active) return
      const data = bytes instanceof Uint8Array ? new Uint8Array(bytes).buffer : bytes
      source = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
      setUrl(source)
    }).catch(cause => { if (active) setError(message(cause)) })
    return () => {
      active = false
      if (source) URL.revokeObjectURL(source)
    }
  }, [projectId, promptId, variant, candidate?.recordingId])

  if (!candidate) return null
  return <div className="training-example">
    <div className="row">
      <span className="symbol coral"><AudioLines size={17} aria-hidden="true" /></span>
      <div>
        <b>Reference preview</b>
        <p className="fg-caption muted">{candidate.style} · {duration(candidate.durationMs)}</p>
      </div>
    </div>
    {error ? <p className="error" role="alert">{error}</p> : url
      ? <AudioPlayer url={url} label="reference take" />
      : <p className="muted fg-body-sm" role="status">Loading take…</p>}
  </div>
}

function JobCard({ job, label, cancel, openVoice, history, runtime }: {
  job: Job; label: string; cancel: () => void; openVoice?: () => void; history?: Job[]; runtime?: Studio['runtime']
}) {
  const [showLogs, setShowLogs] = useState(false)
  const logs = useRef<HTMLPreElement>(null)
  const confirmation = useRef<HTMLDialogElement>(null)
  const training = job.kind === 'training'
  const complete = job.state === 'succeeded'
  const showRing = training && (isActive(job) || complete)
  const active = isActive(job)
  const value = job.progress && Math.round(Math.max(0, Math.min(1, job.progress)) * 100)
  const synthesis = job.kind === 'synthesis'
  const stage = synthesis ? generationStatusText(job.stage) : job.stage

  useEffect(() => {
    if (logs.current && active) logs.current.scrollTop = logs.current.scrollHeight
  }, [job.logs.length, active])

  return <article className="card fg-lit job" data-kind={job.kind}>
    <div className="job-heading">
      {showRing
        ? <div className="job-ring" data-complete={complete} role="progressbar" aria-label={stage} aria-valuenow={complete ? 100 : value ?? undefined}>
          <svg className="job-arc" viewBox="0 0 112 112" aria-hidden="true">
            <circle cx="56" cy="56" r="52" />
            <circle cx="56" cy="56" r="52" pathLength="100" strokeDasharray="100"
              strokeDashoffset={complete ? 0 : 100 - (value ?? 24)} data-busy={active && value == null} />
          </svg>
          {complete ? <Check size={32} /> : value != null && <strong className="fg-title">{value}%</strong>}
        </div>
        : <span className="symbol peri"><Activity size={18} /></span>}
      <div className="job-copy"><strong className="fg-card-title">{label}</strong><p role={active ? 'status' : undefined}>{stage}</p></div>
      <span className={`pill state-${job.state}`}>{({ queued: 'Queued', running: 'Running', succeeded: 'Complete', failed: 'Failed', cancelled: 'Cancelled' })[job.state]}</span>
    </div>
    {synthesis
      ? <GenerationActivity job={job} observedStages={job.timing?.phases.map(phase => phase.label)} />
      : !training && active && <div className="job-progress"><progress max={100} value={value || undefined} aria-label={stage} />{value ? <span>{value}%</span> : null}</div>}
    <JobTiming job={job} history={history} runtime={runtime} />
    {job.error && <p className="error" role="alert">{job.error}</p>}
    <div className="job-actions">
      {openVoice && <button className="button button-primary" onClick={openVoice}>Open voice <ArrowRight size={16} /></button>}
      {job.logs.length > 0 && <button className="button button-ghost" onClick={() => setShowLogs(!showLogs)} aria-expanded={showLogs}>Technical details <ChevronDown size={15} /></button>}
      {active && <button className="button button-secondary" onClick={() => training ? confirmation.current?.showModal() : cancel()}>Cancel</button>}
    </div>
    {showLogs && <pre ref={logs} className="job-logs">{job.logs.join('\n')}</pre>}
    {active && training && <dialog ref={confirmation} className="card cancel-training" aria-label="Cancel training">
      <h2 className="fg-title">Cancel training?</h2>
      <p className="muted">Your recordings will stay on this device. You can start a new run later.</p>
      <div className="row">
        <button className="button button-secondary" onClick={() => confirmation.current?.close()}>Keep training</button>
        <button className="button" onClick={() => { confirmation.current?.close(); cancel() }}>Cancel training</button>
      </div>
    </dialog>}
  </article>
}

function AudioResult({ jobId, url, model, label }: { jobId: string; url: string; model?: Model; label: string }) {
  const [seconds, setSeconds] = useState(0)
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

  return <section className="card audio-result" aria-label="Spoken script">
    <div className="row audio-export">
      <span className="symbol mint"><AudioLines size={18} /></span>
      <div className="grow">
        <h3 className="fg-card-title">{model?.name ?? label}</h3>
        <p className="fg-caption muted">{model && engines[model.engine].name + ' · '}{duration(seconds * 1000)}</p>
      </div>
      <SelectField aria-label="Audio format" value={format} disabled={saving} onChange={event => {
        setSaved('')
        setError('')
        setFormat(event.target.value as AudioFormat)
      }}>
        {Object.entries(formatOptions).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </SelectField>
      <button className="button button-primary" disabled={saving} onClick={() => void save()}>
        <Download size={15} /> {saving ? 'Saving audio…' : 'Save audio'}
      </button>
    </div>
    <AudioPlayer url={url} label="generated voice audio" onDuration={setSeconds} />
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
    if (next.length <= MAX_SCRIPT_CHARS) localStorage.setItem('maestro-script-draft', next)
  }

  return <div className="library-layout">
    <section className="model-list" aria-label="Trained voices">
      {models.map((model, index) => <button key={model.id} className="voice-select" aria-pressed={selected.id === model.id}
        title={model.name + ' · ' + dateLabel(model.createdAt)}
        onClick={() => {
          if (selected.id === model.id) return
          setSelected(model)
          setStyle('')
          setLanguage('english')
          setInstruction(undefined)
        }}>
        <VoiceMark index={index} />
        <span className="voice-select-details">
          <strong>{model.name}</strong>
          <span className="fg-caption">{engines[model.engine].name}</span>
          {model.labels?.[0] && <span className="fg-caption">{model.labels[0].label} · {model.labels[0].value}</span>}
        </span>
        {selected.id === model.id && <Check size={15} aria-hidden="true" />}
      </button>)}
    </section>
    <section className="voice-workbench" aria-label={selected.name}>
      <div className="player-heading">
        <div>
          <h2 className="fg-title">{selected.name}</h2>
          <p className="fg-caption muted">{engines[selected.engine].name} · {engines[selected.engine].variant}{selected.trainingMode && ` · ${selected.trainingMode === 'clone' ? 'Reference clone' : 'Fine-tuned'}`}</p>
        </div>
        <button className="icon-button" title="Model files" aria-label="Model files" onClick={() => void run(() => window.maestro.revealModel({ modelId: selected.id }))}><FolderOpen size={16} /></button>
        <VoiceProfileEditor model={selected}
          onSave={input => window.maestro.saveVoiceProfile(input)}
          onImportEffect={input => window.maestro.saveVoiceEffect(input)}
          onSaveDelivery={input => window.maestro.saveVoiceDelivery(input)}
          onPlayEffect={input => window.maestro.getVoiceEffect(input)} />
      </div>
      <div className="script-editor">
        <div className="script-toolbar">
          <div className="title-line"><label className="fg-title-sm" htmlFor="synthesis-text">Script</label><StudioInfo topic="production" /></div>
          <ImportScript onImport={updateScript} />
        </div>
        <Composer disabled={busy || tooLong || !text.trim() || cueIssues.length > 0} busy={!!last && isActive(last)}
          onSubmit={() => void speak(text.trim())}
          tools={<>
            <ScriptCues model={selected} text={text} onChange={updateScript} textareaRef={scriptTextarea} />
            <NarrationControls voiceName={selected.name} value={narration} onChange={setNarration} disabled={busy} hasReference={styles.length > 0}
              selectionSummary={[
                selected.engine === 'qwen' && language !== 'english' ? language.charAt(0).toUpperCase() + language.slice(1) : '',
                style ? style.charAt(0).toUpperCase() + style.slice(1) : '',
                selected.engine === 'voxcpm2' && instruction?.modelId === selected.id && instruction.text.trim() ? 'Instructions set' : '',
              ].filter(Boolean)}>
              {selected.engine === 'qwen' && <VoiceLanguageField model={selected} value={language} onChange={setLanguage} disabled={busy} />}
              {styles.length > 0 && <label className="voice-field">Reference delivery
                <SelectField value={style} onChange={event => setStyle(event.target.value)}>
                  <option value="">Default reference</option>
                  {styles.map(name => <option value={name} key={name}>{name.charAt(0).toUpperCase() + name.slice(1)}</option>)}
                </SelectField>
              </label>}
              {selected.engine === 'voxcpm2' && <EmotionInstructions value={instruction?.modelId === selected.id ? instruction.text : ''}
                onChange={text => setInstruction({ modelId: selected.id, text })} disabled={busy} />}
            </NarrationControls>
          </>}>
          <textarea id="synthesis-text" ref={scriptTextarea} value={text} onChange={event => updateScript(event.target.value)}
            rows={6} placeholder="Write something for your voice to read…" spellCheck aria-describedby="script-length"
            aria-invalid={tooLong || cueIssues.length > 0 || undefined} />
        </Composer>
        {cueIssues.map(({ tag, issue }) => <p key={tag} className="error" role="alert"><code>[{tag}]</code> {issue}</p>)}
        <p id="script-length" className={tooLong ? 'error fg-caption' : 'muted fg-caption'}>{text.length.toLocaleString()} / {MAX_SCRIPT_CHARS.toLocaleString()} characters</p>
      </div>
      <SpeechResult job={last} model={selected} run={run} report={report} label="Audio generation" />
      <AuditionScenarios onSelect={sample => { void speak(sample, 'english') }} disabled={busy} />
      {evaluationPrompts.length > 1 && <details className="voice-disclosure">
        <summary><span>Listening test prompts</span><ChevronDown size={15} className="voice-disclosure-chevron" aria-hidden="true" /></summary>
        <div className="voice-disclosure-body"><label className="voice-field">Test prompt
          <SelectField value="" onChange={event => {
            const prompt = evaluationPrompts.find(item => item.id === event.target.value)
            if (prompt) updateScript(prompt.text)
          }}>
            <option value="" disabled>Choose a held-out line</option>
            {evaluationPrompts.filter(prompt => prompt.text).map(prompt => <option value={prompt.id} key={prompt.id}>{prompt.text}</option>)}
          </SelectField>
        </label></div>
      </details>}
    </section>
  </div>
}

function SpeechResult({ job: last, run, report, label, model }: {
  model?: Model
  job?: Job
  run: (action: () => Promise<unknown>) => Promise<void>
  report: (error: unknown) => void
  label: string
}) {
  const [audio, setAudio] = useState<{ jobId: string; url: string }>()
  const [loadFailed, setLoadFailed] = useState(false)
  useEffect(() => {
    setAudio(undefined)
    setLoadFailed(false)
    if (!last || last.state !== 'succeeded') return
    let alive = true
    let url = ''
    window.maestro.getAudio({ jobId: last.id }).then(bytes => {
      if (!alive) return
      const data = bytes instanceof Uint8Array ? new Uint8Array(bytes).buffer : bytes
      url = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
      setAudio({ jobId: last.id, url })
    }).catch(error => {
      if (alive) {
        setLoadFailed(true)
        report(error)
      }
    })
    return () => { alive = false; if (url) URL.revokeObjectURL(url) }
  }, [last?.id, last?.state, report])

  if (!last) return null
  if (last.state !== 'succeeded') {
    return <JobCard job={last} label={label} cancel={() => void run(() => window.maestro.cancelJob({ jobId: last.id }))} />
  }
  if (audio && audio.jobId === last.id) return <AudioResult key={audio.jobId} jobId={audio.jobId} url={audio.url} label={label} model={model} />
  if (loadFailed) return null
  return <p className="muted" role="status">Loading your audio…</p>
}

export default function App() {
  const [state, setState] = useState<Studio>()
  const [page, setPage] = useState<Page>('overview')
  const [recordingEntry, setRecordingEntry] = useState<'training' | 'long' | 'expression' | 'evaluation'>('training')
  const [recordingSource, setRecordingSource] = useState<'record' | 'import'>('record')
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem('maestro-project') ?? '')
  const [modelId, setModelId] = useState(() => localStorage.getItem('maestro-selected-voice') ?? '')
  const [noteJobId, setNoteJobId] = useState(() => localStorage.getItem('maestro-last-voice-note') ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [epochs, setEpochs] = useState<number>()
  const [trainingMode, setTrainingMode] = useState<TrainingMode>('clone')
  const [dark, setDark] = useState(() => localStorage.getItem('maestro-theme') !== 'light')
  const [compact, toggleSidebar] = useCompactSidebar()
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
    setRecordingSource('record')
    setError('')
  }

  async function run(action: () => Promise<unknown>) {
    setError('')
    try { await action(); await refresh() } catch (error) { onError(error) }
  }

  function go(next: Page, entry: typeof recordingEntry = 'training') {
    setError('')
    setRecordingEntry(entry)
    setRecordingSource('record')
    setPage(next)
  }

  const project = state?.projects.find(entry => entry.id === selectedId) ?? state?.projects[0]
  const preparation = state?.jobs.find(job => job.kind === 'preparation' && job.engine === project?.engine)
  const device = useReadiness(project?.engine, page === 'train' && Boolean(project), preparation?.finishedAt, trainingMode)

  const themeLabel = dark ? 'Use light theme' : 'Use dark theme'
  const themeControl = <button className="icon-button" title={themeLabel} aria-label={themeLabel} onClick={() => setDark(!dark)}>
    {dark ? <Sun size={16} /> : <Moon size={16} />}
  </button>

  if (!state) return <main className="boot"><Logo /><p role={error ? 'alert' : 'status'}>{error || 'Opening your studio…'}</p></main>
  if (page === 'setup') return <Setup themeControl={themeControl} runtime={state.runtime} jobs={state.jobs} run={run}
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

  function renderTrainingRun(job: Job) {
    return <JobCard key={job.id} job={job} label={`${job.trainingMode === 'clone' ? 'Reference clone' : job.trainingMode === 'finetune' ? 'Fine-tuning' : 'Training'} · ${dateLabel(job.createdAt)}`}
      history={job.engine === 'voxcpm2' ? state!.jobs.filter(entry => entry.kind !== 'training' || entry.trainingMode === job.trainingMode) : state!.jobs} runtime={state!.runtime}
      cancel={() => void run(() => window.maestro.cancelJob({ jobId: job.id }))}
      openVoice={job.modelId ? () => openVoice(job.modelId!) : undefined} />
  }

  const projectIndex = project ? state.projects.indexOf(project) : 0
  const percent = plan.length ? Math.round(guidedCount * 100 / plan.length) : 0
  return <div className="shell" data-compact={compact} style={sidebarWidth ? { '--sidebar-preference': `${sidebarWidth}px` } as CSSProperties : undefined}>
    <aside className="sidebar" id="studio-sidebar">
      <div className="sidebar-top drag"><Logo /></div>
      <div className="sidebar-content">
        {project && <label className="project-picker" title={project.name}>
          <VoiceMark index={projectIndex} />
          <span className="grow"><span className="fg-caption muted">Voice project</span><strong>{project.name}</strong></span>
          <ChevronsUpDown className="muted" size={15} aria-hidden="true" />
          <select aria-label="Voice project" value={project.id} onChange={event => selectProject(event.target.value)}>
            {state.projects.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>}
        <nav aria-label="Studio navigation">
          {sections.map(({ id, title, icon: Icon }) => <Fragment key={id}>
            {id === 'library' && <hr />}
            <button className={page === id ? 'nav active' : 'nav'} aria-current={page === id ? 'page' : undefined}
              aria-label={title} title={compact ? title : undefined} onClick={() => go(id)}>
              <Icon size={16} /><span>{title}</span>
            </button>
          </Fragment>)}
        </nav>
        <button className="button button-secondary new-voice" aria-label="New voice" title="New voice" onClick={() => go('setup')}>
          <Plus size={16} /><span>New voice</span>
        </button>
      </div>
      <footer className="sidebar-footer">
        <span className="local-status" title="Local storage"><HardDrive size={15} /><span>Local storage</span><i /></span>
      </footer>
      {!compact && <SidebarResize onResize={resizeSidebar} />}
    </aside>
    <div className="workspace" data-page={page}>
      <header className="workspace-top drag">
        <button className="icon-button" title="Toggle sidebar" aria-label="Toggle sidebar" aria-expanded={!compact}
          aria-controls="studio-sidebar" onClick={toggleSidebar}><PanelLeft size={16} /></button>
        <span className="page-name">{currentSection?.title}</span>
        {backgroundPreparation?.engine && <span className="preparing" role="status"><Download size={15} /> Preparing {backgroundPreparation.engine === 'kokoro' ? 'Kokoro 82M' : engines[backgroundPreparation.engine].name}</span>}
        {page !== 'train' && jobs.some(isActive) && <button className="button button-ghost" onClick={() => go('train')}><Activity size={15} /> Training</button>}
        {themeControl}
        <StudioInfo topic={currentSection?.help ?? 'setup'} />
      </header>
      <main className="workspace-content" key={page}>
        <div className="page-body">
        {error && <div className="alert" role="alert"><CircleHelp size={18} /><span>{error}</span><button className="icon-button" aria-label="Dismiss message" onClick={() => setError('')}><X size={16} /></button></div>}
        {page === 'overview' && selectedModel && <HomeVoiceNote
          models={models}
          selectedModelId={selectedModel.id}
          onSelectVoice={selectVoice}
          onGenerate={createVoiceNote}
          busy={noteJob ? isActive(noteJob) : false}
          disabled={trainingExists && (!noteJob || !isActive(noteJob))}
          result={<SpeechResult job={noteJob} model={models.find(model => model.id === noteJob?.modelId)}
            run={run} report={onError} label="Voice note" />}
        />}
        {page === 'overview' && project && engine && <>
          {!selectedModel && <h1 className="fg-display-lg">{samples.length ? 'Your recordings are ready' : 'Record your first voice'}</h1>}
          <div className={selectedModel ? 'home-work' : undefined}>
            {selectedModel && <h2 className="fg-title">Voice project</h2>}
            <section className="card stack project-summary" aria-label="Voice project overview">
              <div className="row">
                <VoiceMark index={projectIndex} />
                <div className="grow">
                  <h3 className="fg-title-sm">{project.name}</h3>
                  <p className="fg-caption muted">{engine.name} {engine.variant} · {project.use === 'personal' ? 'Personal use' : 'Commercial use'}</p>
                </div>
                {projectModels.length > 0 && <button className="button button-ghost" title={projectModels[0].name}
                  onClick={() => openVoice(projectModels[0].id)}>Open voice <ArrowUpRight size={15} /></button>}
              </div>
              <div>
                <div className="row spread progress-copy">
                  <span className="fg-caption muted">{guidedCount} of {plan.length} prompts{importedCount > 0 && ` · ${importedCount} imported`} · {duration(recordedMs)}{professional && ` / ${duration(engine.recording.targetMs[level])}`}</span>
                  <span className="fg-data">{percent}%</span>
                </div>
                <progress max={plan.length} value={guidedCount} aria-label="Planned prompts recorded" />
              </div>
              <div className="row">
                <button className="button button-secondary" onClick={() => go('record')}><Mic size={16} /> {samples.length ? 'Continue recording' : 'Start recording'}</button>
                <button className="button button-ghost" onClick={() => go('train')}><Activity size={16} /> Training</button>
              </div>
            </section>
          </div>
          {!selectedModel && <section className="home-work">
            <h2 className="fg-title">Next steps</h2>
            <div className="next-steps">
              {([
                [Mic, 'Record prompts', 'coral', () => go('record')],
                [FileAudio, 'Import audio', 'coral', () => { go('record'); setRecordingSource('import') }],
                [Cpu, 'Prepare a model', 'peri', () => go('train')],
                [Plug, 'Connect a client', 'mint', () => go('integrations')],
              ] as const).map(([Icon, title, tone, action]) => <button className="card row" key={title} onClick={action}>
                <span className={'symbol ' + tone}><Icon size={18} /></span>
                <span className="grow">{title}</span><ArrowRight size={16} />
              </button>)}
            </div>
          </section>}
        </>}
        {page === 'record' && project && <RecordingSession key={project.id} project={project} initialSection={recordingEntry} initialSource={recordingSource} jobs={state.jobs}
          canIdentifyBackgroundSounds={!isIntelMac(state.runtime)} onDone={() => go('overview')} onRefresh={refresh} />}
        {page === 'train' && project && engine && <>
          <div className="page-title">
            <h1>Training</h1>
            <button className="button button-secondary" onClick={() => go('record', 'expression')}><Mic size={16} /> Record expressions</button>
          </div>
          <div className="training-grid">
            <div className="stack">
              <section className="card fg-lit training-primary">
                <div className="row">
                  <span className="symbol large peri"><Layers size={22} /></span>
                  <div className="grow">
                    <h2 className="fg-title">{engine.name} {engine.variant}</h2>
                    <p className="fg-caption muted">{samples.length} {samples.length === 1 ? 'recording' : 'recordings'} · {duration(recordedMs)}</p>
                  </div>
                </div>
                <hr />
                {jobs[0] && isActive(jobs[0])
                  ? <>
                    {renderTrainingRun(jobs[0])}
                    <p className="muted fg-body-sm">Added takes will be used in your next run.</p>
                  </>
                  : <>
                    {isVoxCPM2 && <>
                      <fieldset className="training-method" disabled={busy || trainingExists}>
                        <legend>Method</legend>
                        <div>
                          {(['clone', 'finetune'] as const).map(mode => <label key={mode}>
                            <input type="radio" name="training-method" value={mode} checked={trainingMode === mode}
                              onChange={() => { setTrainingMode(mode); setEpochs(undefined) }} />
                            <span>{mode === 'clone' ? 'Reference clone' : 'Fine-tune (LoRA)'}</span>
                          </label>)}
                        </div>
                      </fieldset>
                      <p className="muted">{cloning ? 'Use a clean recording of 3 to 10 seconds as the reference.' : 'Train an adapter on your saved recordings.'}</p>
                    </>}
                    {pendingEnhancements > 0 && <p className="muted" role="status">Removing noise from {pendingEnhancements} {pendingEnhancements === 1 ? 'recording' : 'recordings'}…</p>}
                    {failedEnhancements > 0 && <p className="muted">Using original audio for {failedEnhancements} {failedEnhancements === 1 ? 'recording' : 'recordings'} after noise removal failed.</p>}
                    {samples.length < minimumClips || missingReference
                      ? <div><button className="button button-secondary" onClick={() => go('record')}>
                        <Mic size={17} /> {samples.length < minimumClips ? minimumClips > 1 ? 'Add at least two training clips' : 'Add a training clip' : missingReferenceText}
                      </button></div>
                      : <>
                        {cloning ? <ReferencePreview projectId={project.id} samples={samples} />
                          : <TrainingOptions engine={project.engine} name={engine.name} defaultEpochs={engine.epochs}
                            workload={{ epochs: epochs ?? engine.epochs, clips: samples.length, audioMs: recordedMs }}
                            runtime={state.runtime} report={device.report} history={isVoxCPM2 ? state.jobs.filter(job => job.trainingMode !== 'clone') : state.jobs}
                            onChange={setEpochs} disabled={busy || trainingExists} />}
                        <div className="row spread">
                          <button className="button button-primary" onClick={() => void train()} disabled={
                            busy || trainingExists || pendingEnhancements > 0 || device.checking || device.report?.ready !== true ||
                            (!cloning && epochs !== undefined && (!Number.isInteger(epochs) || epochs < 1 || epochs > 100))
                          }>
                            <Activity size={17} /> {busy ? 'Starting…' : cloning ? 'Clone voice' : isVoxCPM2 ? 'Fine-tune voice' : 'Train model'}
                          </button>
                          <button className="button button-ghost" onClick={() => go('record')}>Open recordings <ChevronRight size={15} /></button>
                        </div>
                      </>}
                  </>}
              </section>
              {jobs.length > 0 && <section className="job-list" aria-label="Training runs">
                {!isActive(jobs[0]) && renderTrainingRun(jobs[0])}
                {jobs.length > 1 && <details className="training-history">
                  <summary>Past runs <span className="muted">{jobs.length - 1}</span></summary>
                  <div className="job-list">{jobs.slice(1).map(renderTrainingRun)}</div>
                </details>}
              </section>}
            </div>
            <div className="stack">
              <DeviceReadinessPanel {...device} />
              <ModelPreparation key={project.engine} engine={project.engine} jobs={state.jobs} device={device} runtime={state.runtime} run={run} />
            </div>
          </div>
        </>}
        {page === 'library' && <>
          <div className="page-title"><h1>Voice library</h1>
            <button className="button button-secondary" onClick={() => go('setup')}><Plus size={16} /> New voice</button>
          </div>
          {selectedModel ? <PlayVoice models={models} selected={selectedModel} setSelected={model => selectVoice(model.id)} state={state} run={run} report={onError} /> :
            <Empty icon={<Library size={26} />} title="No trained voices yet" description="Train a voice to generate audio." action={<button className="button button-primary" onClick={() => go('train')}>Open training <ArrowRight size={16} /></button>} />}
        </>}
        {page === 'dialogue' && !selectedModel && <div className="page-title"><h1>Dialogue</h1></div>}
        {page === 'dialogue' && (selectedModel
          ? <DialogueEditor models={models} selectedModelId={selectedModel.id} busy={trainingExists}
            onGenerate={turns => window.maestro.startDialogue({ turns })}
            result={<SpeechResult job={state.jobs.find(job => job.dialogue)} run={run} report={onError} label="Dialogue" />} />
          : <Empty icon={<MessagesSquare size={26} />} title="Train a voice to make dialogue"
            description="Once a voice is ready, you can use it for any speaker turn."
            action={<button className="button button-primary" onClick={() => go('train')}>Open training <ArrowRight size={16} /></button>} />)}
        {page === 'integrations' && <IntegrationsPage hasProject={Boolean(project)} hasVoices={models.length > 0}
          onTrain={() => go(project ? 'train' : 'setup')} report={message} />}
        {!project && page !== 'library' && page !== 'dialogue' && page !== 'integrations' && <Empty icon={<Mic size={26} />} title="Create a voice project" description="Choose a model and start recording." action={<button className="button button-primary" onClick={() => go('setup')}><Plus size={17} /> New voice</button>} />}
        </div>
      </main>
    </div>
  </div>
}
