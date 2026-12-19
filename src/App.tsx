import { useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, AudioLines, BriefcaseBusiness,
  Check, ChevronDown, CircleHelp, FolderOpen, HardDrive, House, Library, Mic,
  Monitor, Moon, Plus, Radio, Sparkles, Sun, UserRound, Volume2, X,
} from 'lucide-react'
import type { FormEvent, ReactNode } from 'react'
import { availableEngines, engines, isSupported } from './catalog'
import type { Engine, Job, Model, Project, Studio, Use } from './contracts'
import RecordingSession from './recording/RecordingSession'
import { evaluationPrompts, recordingPrompts } from './recording/corpus'

type Page = 'setup' | 'overview' | 'record' | 'train' | 'library'

const sections = [
  { id: 'overview', title: 'Overview', icon: House },
  { id: 'record', title: 'Record', icon: Mic },
  { id: 'train', title: 'Training', icon: Activity },
  { id: 'library', title: 'Voice library', icon: Library },
] as const

const wave = [8,14,12,23,34,19,32,48,31,22,39,56,43,27,49,71,58,32,64,93,73,40,52,69,49,31,27,44,29,18,34,21,12,18,10,6]

function Waveform({ className = '' }: { className?: string }) {
  return <span className={`waveform ${className}`} aria-hidden="true">
    {wave.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
  </span>
}

function Logo() {
  return <span className="logo"><span className="logo-icon"><AudioLines size={19} strokeWidth={2.5} /></span><strong>MaestroAI</strong></span>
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

function Setup({ runtime, onCreate, onClose }: {
  runtime: Studio['runtime']
  onCreate: (settings: { use: Use; name: string; engine: Engine }) => Promise<void>
  onClose?: () => void
}) {
  const [step, setStep] = useState(0)
  const [use, setUse] = useState<Use>('personal')
  const [engine, setEngine] = useState<Engine>('qwen')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const focus = useRef<HTMLHeadingElement>(null)

  useEffect(() => { focus.current?.focus() }, [step])

  function pickUse(next: Use) {
    if (!availableEngines(next).includes(engine)) setEngine('qwen')
    setUse(next)
    setStep(1)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await onCreate({ use, engine, name: name.trim() })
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
        <div className="steps" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map(item => <i className={item <= step ? 'reached' : ''} key={item} />)}</div>
        <section className="setup-question enter" key={step}>
          <div className="eyebrow muted">Step {step + 1} of 3</div>
          {step === 0 && <>
            <h1 ref={focus} tabIndex={-1}>How will you use<br />your voice?</h1>
            <p className="setup-copy">Choose a use so MaestroAI can show you the right model licenses.</p>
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
          </>}
          {step === 1 && <>
            <h1 ref={focus} tabIndex={-1}>Choose a model</h1>
            <p className="setup-copy">MaestroAI downloads and prepares it when you start training.</p>
            <div className="model-options">
              {availableEngines(use).map((value, index) => {
                const entry = engines[value]
                const enabled = isSupported(value, runtime)
                return <button className="choice model-choice" key={value} disabled={!enabled} onClick={() => { setEngine(value); setStep(2) }}>
                  <span className="section-icon"><AudioLines size={21} /></span>
                  <span className="model-choice-body"><strong>{entry.name} <span>{entry.variant}</span></strong><span>{entry.description}</span></span>
                  <span className="pill">{!enabled ? 'Apple Silicon only' : index === 0 ? 'Recommended' : entry.license}</span>
                  <ArrowRight className="model-choice-arrow" size={18} />
                </button>
              })}
            </div>
          </>}
          {step === 2 && <>
            <h1 ref={focus} tabIndex={-1}>Name your voice</h1>
            <p className="setup-copy">This is how the project will appear in your studio and voice library.</p>
            <form className="card naming-form" onSubmit={submit}>
              <label htmlFor="voice-name">Voice name</label>
              <input id="voice-name" className="field" value={name} onChange={event => setName(event.target.value)} placeholder="My voice" maxLength={64} required />
              <div className="naming-meta"><span className="pill">{engines[engine].name} {engines[engine].variant}</span><span className="pill">{use === 'personal' ? 'Personal use' : 'Commercial use'}</span></div>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="button button-primary" disabled={!name.trim() || busy}>{busy ? 'Creating voice project…' : 'Open recording studio'} <ArrowRight size={17} /></button>
            </form>
          </>}
        </section>
        {step > 0 && <button className="button button-ghost setup-back" onClick={() => { setStep(step - 1); setError('') }} disabled={busy}><ArrowLeft size={17} /> Back</button>}
      </div>
      <aside className="setup-aside" aria-hidden="true">
        <div className="visual-orbit orbit-outer" /><div className="visual-orbit orbit-inner" />
        <div className="setup-signal"><Waveform /></div>
      </aside>
    </main>
  </div>
}

function JobCard({ job, label, cancel, openVoice }: { job: Job; label: string; cancel: () => void; openVoice?: () => void }) {
  const [showLogs, setShowLogs] = useState(false)
  const logs = useRef<HTMLPreElement>(null)
  const active = isActive(job)
  const value = job.progress === null ? null : Math.round(Math.max(0, Math.min(1, job.progress)) * 100)

  useEffect(() => {
    if (logs.current && active) logs.current.scrollTop = logs.current.scrollHeight
  }, [job.logs.length, active])

  return <article className="card job">
    <div className="job-heading">
      <span className="section-icon"><Activity size={22} /></span>
      <div><strong>{label}</strong><p>{job.stage}</p></div>
      <span className={`pill state-${job.state}`}>{({ queued: 'Queued', running: 'Running', succeeded: 'Complete', failed: 'Failed', cancelled: 'Cancelled' })[job.state]}</span>
    </div>
    {active && <div className="job-progress"><progress max={100} value={value ?? undefined} aria-label={job.stage} />{value !== null && <span>{value}%</span>}</div>}
    {job.error && <p className="error" role="alert">{job.error}</p>}
    <div className="job-actions">
      {openVoice && <button className="button button-secondary" onClick={openVoice}>Open voice <ArrowRight size={16} /></button>}
      {job.logs.length > 0 && <button className="button button-ghost" onClick={() => setShowLogs(!showLogs)} aria-expanded={showLogs}>{showLogs ? 'Hide logs' : 'View logs'} <ChevronDown size={15} /></button>}
      {active && <button className="button button-ghost" onClick={cancel}>Cancel</button>}
    </div>
    {showLogs && <pre ref={logs} className="job-logs">{job.logs.join('\n')}</pre>}
  </article>
}

function PlayVoice({ models, state, selected, setSelected, run, report }: {
  models: Model[]
  state: Studio
  selected: Model
  setSelected: (model: Model) => void
  run: (action: () => Promise<unknown>) => Promise<void>
  report: (error: unknown) => void
}) {
  const [text, setText] = useState(evaluationPrompts[0]?.text ?? 'Could it wait until Tuesday, or do you need it this weekend?')
  const [style, setStyle] = useState('')
  const [audio, setAudio] = useState('')
  const last = state.jobs.find(job => job.kind === 'synthesis' && job.modelId === selected.id)
  const busy = state.jobs.some(isActive)
  const styles = selected.styles

  useEffect(() => {
    if (!last || last.state !== 'succeeded') return
    let alive = true
    let url = ''
    window.maestro.getAudio({ jobId: last.id }).then(bytes => {
      if (!alive) return
      const data = bytes instanceof Uint8Array ? new Uint8Array(bytes).buffer : bytes
      url = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
      setAudio(url)
    }).catch(error => { if (alive) report(error) })
    return () => { alive = false; if (url) URL.revokeObjectURL(url) }
  }, [last?.id, last?.state, report])

  return <div className="library-layout">
    <section className="model-list" aria-label="Trained voices">
      {models.map(model => <button key={model.id} className={`card voice-select ${selected.id === model.id ? 'chosen' : ''}`} aria-pressed={selected.id === model.id}
        onClick={() => {
          if (selected.id === model.id) return
          setSelected(model)
          setAudio('')
          setStyle('')
        }}>
        <span className="section-icon"><AudioLines size={22} /></span>
        <span><strong>{model.name}</strong><span>{engines[model.engine].name} · {dateLabel(model.createdAt)}</span></span>
      </button>)}
    </section>
    <section className="card player">
      <div className="card-title"><span className="section-icon"><Volume2 size={24} /></span><div><h2>{selected.name}</h2><p>{engines[selected.engine].name} · {engines[selected.engine].variant}</p></div></div>
      <label htmlFor="synthesis-text">Text to read</label>
      <textarea id="synthesis-text" className="field" value={text} maxLength={4000} onChange={event => setText(event.target.value)} rows={5} />
      {evaluationPrompts.length > 1 && <label className="sample-label">Try a test prompt
        <select className="field" value="" onChange={event => {
          const prompt = evaluationPrompts.find(item => item.id === event.target.value)
          if (prompt) setText(prompt.text)
        }}>
          <option value="" disabled>Choose a held-out line</option>
          {evaluationPrompts.filter(prompt => prompt.text).map(prompt => <option value={prompt.id} key={prompt.id}>{prompt.text}</option>)}
        </select>
      </label>}
      {styles.length > 0 && <label className="sample-label">Reference delivery
        <select className="field" value={style} onChange={event => setStyle(event.target.value)}>
          <option value="">Default reference</option>
          {styles.map(name => <option value={name} key={name}>{name.charAt(0).toUpperCase() + name.slice(1)}</option>)}
        </select>
      </label>}
      <div className="player-actions">
        <button className="button button-primary" disabled={busy || !text.trim()} onClick={() => {
          setAudio('')
          void run(() => window.maestro.startSynthesis({ modelId: selected.id, text: text.trim(), ...(style ? { style } : {}) }))
        }}><Volume2 size={17} /> {last && isActive(last) ? 'Generating…' : 'Generate audio'}</button>
        <button className="button button-ghost" onClick={() => void run(() => window.maestro.revealModel({ modelId: selected.id }))}><FolderOpen size={17} /> Model files</button>
      </div>
      {last && (isActive(last) || last.state === 'failed') && <JobCard job={last} label="Audio generation" cancel={() => void run(() => window.maestro.cancelJob({ jobId: last.id }))} />}
      {audio && <div className="audio-result"><audio controls src={audio} aria-label="Generated voice audio" /><a className="button button-secondary" href={audio} download="maestro-voice.wav"><ArrowDownToLine size={16} /> WAV</a></div>}
    </section>
  </div>
}

export default function App() {
  const [state, setState] = useState<Studio>()
  const [page, setPage] = useState<Page>('overview')
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem('maestro-project') ?? '')
  const [modelId, setModelId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [epochs, setEpochs] = useState<number>()
  const [dark, setDark] = useState(() => localStorage.getItem('maestro-theme') === 'dark')
  const onError = useRef((cause: unknown) => setError(message(cause))).current

  async function refresh() {
    const next = await window.maestro.getState()
    setState(next)
    return next
  }

  useEffect(() => {
    if (!window.maestro) {
      setError('Open MaestroAI from the desktop app to use the recording studio.')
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
    setError('')
  }

  async function run(action: () => Promise<unknown>) {
    setError('')
    try { await action(); await refresh() } catch (error) { onError(error) }
  }

  function go(next: Page) {
    setError('')
    setPage(next)
  }

  if (!state) return <main className="boot"><Logo /><p role={error ? 'alert' : 'status'}>{error || 'Opening your studio…'}</p></main>
  if (page === 'setup') return <Setup runtime={state.runtime} onClose={state.projects.length ? () => go('overview') : undefined}
    onCreate={async settings => {
      const project = await window.maestro.createProject(settings)
      selectProject(project.id)
      await refresh()
      go('record')
    }} />

  const project = state.projects.find(entry => entry.id === selectedId) ?? state.projects[0]
  const jobs = state.jobs.filter(job => job.projectId === project?.id && job.kind === 'training')
  const models = state.models
  const selectedModel = models.find(model => model.id === modelId) ?? models[0]
  const projectModels = models.filter(model => model.projectId === project?.id)
  const count = project?.clips.filter(clip => !clip.id.startsWith('R')).length ?? 0
  const total = recordingPrompts.filter(prompt => !prompt.id.startsWith('R')).length
  const recordedMs = project?.clips.filter(clip => !clip.id.startsWith('R')).reduce((sum, clip) => sum + clip.durationMs, 0) ?? 0
  const trainingExists = Boolean(state.jobs.some(isActive))
  const engine = project ? engines[project.engine] : undefined
  const minimumClips = project?.engine === 'gpt-sovits' ? 2 : 1

  function openVoice(id: string) {
    setModelId(id)
    go('library')
  }

  async function train() {
    if (!project || !engine || busy || trainingExists) return
    setBusy(true)
    await run(async () => {
      await window.maestro.startTraining({ projectId: project.id, epochs: epochs ?? engine.epochs })
      go('train')
    })
    setBusy(false)
  }

  return <div className="shell">
    <aside className="sidebar">
      <div className="sidebar-top drag"><Logo /></div>
      <div className="sidebar-content">
        <label className="project-picker">
          <span className="eyebrow muted">Voice project</span>
          <span className="select-wrap"><select aria-label="Voice project" value={project?.id ?? ''} onChange={event => selectProject(event.target.value)}>
            {state.projects.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select><ChevronDown size={15} /></span>
        </label>
        <nav aria-label="Studio navigation">
          {sections.map(({ id, title, icon: Icon }) => <button key={id} className={page === id ? 'nav active' : 'nav'} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}><Icon size={18} /> {title}</button>)}
        </nav>
        <button className="button button-secondary new-voice" onClick={() => go('setup')}><Plus size={17} /> New voice</button>
      </div>
      <footer className="sidebar-footer">
        <span className="local-status"><i /> Local storage</span>
        <button className="icon-button" title={dark ? 'Use light theme' : 'Use dark theme'} aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
      </footer>
    </aside>
    <div className="workspace">
      <header className="workspace-top drag"><span>{sections.find(section => section.id === page)?.title}</span><span><Monitor size={15} /> {state.runtime.platform === 'darwin' ? 'macOS' : state.runtime.platform === 'win32' ? 'Windows' : state.runtime.platform}</span></header>
      <main className="workspace-content">
        {error && <div className="alert" role="alert"><CircleHelp size={18} /><span>{error}</span><button className="icon-button" aria-label="Dismiss message" onClick={() => setError('')}><X size={16} /></button></div>}
        {page === 'overview' && project && engine && <>
          <section className="card hero">
            <div className="hero-content">
              <span className="pill"><Radio size={14} /> {project.use === 'personal' ? 'Personal voice' : 'Commercial voice'}</span>
              <h1>{project.name}</h1>
              <p>Record your voice, train a checkpoint and hear it read your own text.</p>
              <div className="actions"><button className="button button-primary" onClick={() => go('record')}><Mic size={17} /> {count ? 'Continue recording' : 'Start recording'}</button>
                <button className="button button-secondary" onClick={() => go('train')}><Activity size={17} /> Train model</button></div>
            </div>
            <Waveform className="hero-wave" />
          </section>
          <div className="overview-grid">
            <section className="card metric-card"><span className="section-icon"><Mic size={22} /></span><div><h2>Recordings</h2><p>{count} of {total} training prompts · {duration(recordedMs)} recorded</p></div><progress max={Math.max(total, 1)} value={count} aria-label="Training prompts recorded" /></section>
            <section className="card metric-card"><span className="section-icon"><Sparkles size={22} /></span><div><h2>{engine.name}</h2><p>{engine.variant} · {engine.license}</p></div><span className="pill">{engine.build}</span></section>
          </div>
          {projectModels.length > 0 && <section className="card model-ready"><span className="section-icon"><Library size={22} /></span><div><h2>Voice ready to audition</h2><p>{projectModels[0].name} · {dateLabel(projectModels[0].createdAt)}</p></div><button className="button button-secondary" onClick={() => openVoice(projectModels[0].id)}>Open voice <ArrowRight size={16} /></button></section>}
        </>}
        {page === 'record' && project && <RecordingSession key={project.id} project={project} onDone={() => go('overview')} />}
        {page === 'train' && project && engine && <>
          <div className="page-title"><h1>Training</h1><p>Build a reusable voice checkpoint for {project.name}.</p></div>
          <section className="card train-card">
            <div className="card-title"><span className="section-icon"><AudioLines size={24} /></span><div><h2>{engine.name} {engine.variant}</h2><p>{count} training clips · {duration(recordedMs)} · {engine.license}</p></div></div>
            <p className="muted">The first run prepares the model and its dependencies. Your recordings and the resulting checkpoint stay on this device.</p>
            {count < minimumClips ? <button className="button button-secondary" onClick={() => go('record')}><Mic size={17} /> {minimumClips > 1 ? 'Record at least two training clips' : 'Record training clips'}</button> :
              <div className="train-actions"><label>Epochs <input className="field epochs" type="number" min={1} max={100} step={1} value={epochs ?? engine.epochs} onChange={event => setEpochs(Number(event.target.value))} /></label>
                <button className="button button-primary" onClick={() => void train()} disabled={busy || trainingExists || (epochs !== undefined && (!Number.isInteger(epochs) || epochs < 1 || epochs > 100))}><Activity size={17} /> {busy ? 'Starting…' : 'Train model'}</button></div>}
          </section>
          <section className="job-list" aria-label="Training runs">
            {jobs.map(job => <JobCard key={job.id} job={job} label={`Training · ${dateLabel(job.createdAt)}`}
              cancel={() => void run(() => window.maestro.cancelJob({ jobId: job.id }))}
              openVoice={job.modelId ? () => openVoice(job.modelId!) : undefined} />)}
          </section>
        </>}
        {page === 'library' && <>
          <div className="page-title"><h1>Voice library</h1><p>Load a trained voice and listen to it read anything you write.</p></div>
          {selectedModel ? <PlayVoice models={models} selected={selectedModel} setSelected={model => setModelId(model.id)} state={state} run={run} report={onError} /> :
            <Empty icon={<Library size={26} />} title="No trained voices yet" description="Completed checkpoints appear here for playback." action={<button className="button button-primary" onClick={() => go('train')}>Open training <ArrowRight size={16} /></button>} />}
        </>}
        {!project && page !== 'library' && <Empty icon={<Mic size={26} />} title="Create a voice project" description="Choose a model and start recording." action={<button className="button button-primary" onClick={() => go('setup')}><Plus size={17} /> New voice</button>} />}
      </main>
    </div>
  </div>
}
