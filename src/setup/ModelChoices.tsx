import { useEffect, useId, useState } from 'react'
import { ArrowRight, AudioLines, BookOpen, ChevronDown, MessagesSquare, SlidersHorizontal, Sparkles } from 'lucide-react'
import { availableEngines, defaultEngine, engines, isIntelMac, isSupported } from '../catalog'
import type { Engine, Studio, Use } from '../contracts'
import type { DeviceReadinessReport } from '../device/DeviceReadiness'
import './model-choices.css'

type Runtime = Studio['runtime']
type DeviceReports = Partial<Record<Engine, DeviceReadinessReport | null>>

const choices = {
  voxcpm2: {
    title: 'Expressive voice cloning',
    reason: 'Guide delivery and emotion with text.',
    icon: Sparkles,
    setup: 'Time varies',
    weights: 'Time varies',
    cpu: 'Time varies',
  },
  qwen: {
    title: 'Everyday voice training',
    reason: 'Generate speech without a reference take.',
    icon: AudioLines,
    setup: '5 to 25 min',
    weights: '3 to 15 min',
    cpu: '25 to 90 min',
    apple: '5 to 20 min',
    cuda: '5 to 20 min',
  },
  'gpt-sovits': {
    title: 'Flexible delivery',
    reason: 'Switch delivery with a reference take.',
    icon: SlidersHorizontal,
    setup: '10 to 35 min',
    weights: '5 to 20 min',
    cpu: '15 to 60 min',
    cuda: '5 to 25 min',
  },
  f5: {
    title: 'Expressive narration',
    reason: 'Guide narration with a reference take.',
    icon: BookOpen,
    setup: '10 to 35 min',
    weights: '5 to 20 min',
    cpu: '25 to 90 min',
  },
  csm: {
    title: 'Conversational delivery',
    reason: 'Guide dialogue with a reference take.',
    icon: MessagesSquare,
    setup: '5 to 25 min',
    weights: '3 to 15 min',
    cpu: '5 to 25 min',
    apple: '5 to 25 min',
  },
} satisfies Record<Engine, {
  title: string
  reason: string
  icon: typeof AudioLines
  setup: string
  weights: string
  cpu: string
  apple?: string
  cuda?: string
}>

export function estimateModelChoice(engine: Engine, runtime: Runtime, report: DeviceReports[Engine]) {
  const detail = choices[engine]
  const appleSilicon = runtime.platform === 'darwin' && runtime.arch === 'arm64'
  const mode = report?.device.accelerator ?? (appleSilicon ? 'apple-gpu' : 'cpu')
  if (report?.ready === false) {
    return { setup: 'Check device first', duration: 'After device check', basis: 'A setup requirement needs attention.' }
  }
  if (engine === 'voxcpm2') return {
    setup: report?.limits.cachedAssets ? 'Files cached' : 'Time varies',
    duration: 'Time varies',
    basis: 'VoxCPM2 depends heavily on hardware and recording length',
  }
  if (isIntelMac(runtime)) {
    return {
      setup: report?.limits.cachedAssets ? 'Files cached' : 'Time varies',
      duration: 'Time varies',
      basis: 'Training and playback use the Intel CPU.',
    }
  }

  const setup = report?.limits.cachedAssets ? 'Files cached'
    : report?.limits.cachedRuntime ? `About ${detail.weights}`
      : report?.limits.cachedWeights ? 'About 3 to 15 min'
        : `About ${detail.setup}`
  if (mode === 'apple-gpu' && 'apple' in detail) {
    return { setup, duration: `About ${detail.apple}`, basis: 'Apple GPU estimate' }
  }
  if (mode === 'nvidia-detected' && 'cuda' in detail) {
    return { setup, duration: `About ${detail.cuda}`, basis: `If CUDA is available · CPU about ${detail.cpu}` }
  }
  return { setup, duration: `About ${detail.cpu}`, basis: 'CPU estimate' }
}

export function ModelChoices({ use, runtime, onSelect }: {
  use: Use
  runtime: Runtime
  onSelect: (engine: Engine) => void
}) {
  const [reports, setReports] = useState<DeviceReports>({})
  const group = useId()

  useEffect(() => {
    let active = true
    setReports({})
    for (const engine of availableEngines(use)) {
      if (!isSupported(engine, runtime)) continue
      Promise.resolve().then(() => window.maestro.getDeviceReadiness({ engine })).then(report => {
        if (active) setReports(previous => ({ ...previous, [engine]: report }))
      }).catch(() => {
        if (active) setReports(previous => ({ ...previous, [engine]: null }))
      })
    }
    return () => { active = false }
  }, [use, runtime.arch, runtime.platform])

  const voxReport = reports.voxcpm2
  const lowMemory = voxReport !== undefined && voxReport !== null && voxReport.device.totalMemoryBytes < 16 * 1024 ** 3
  const recommended = defaultEngine(runtime) === 'voxcpm2' && voxReport?.ready !== false && !lowMemory ? 'voxcpm2' : 'qwen'

  const alternatives = availableEngines(use).filter(engine => engine !== recommended)

  function renderChoice(engine: Engine) {
    const choice = choices[engine]
    const model = engines[engine]
    const supported = isSupported(engine, runtime)
    const report = reports[engine]
    const times = estimateModelChoice(engine, runtime, report)
    const id = `${group}-${engine}`
    const Icon = choice.icon
    const showEstimate = supported && engine !== 'voxcpm2' && report?.ready !== false && times.duration !== 'Time varies'
    const needsMemory = engine === 'voxcpm2' && lowMemory
    const badge = !supported ? (engine === 'csm' ? 'Apple Silicon only' : 'Unavailable on this device')
      : report?.ready === false ? 'Check device' : needsMemory ? 'Low memory' : engine === recommended ? 'Recommended' : undefined
    return (
      <li key={engine}>
        <button
          type="button"
          className="setup-model-card"
          data-recommended={engine === recommended && supported}
          disabled={!supported}
          aria-labelledby={`${id}-title ${id}-model`}
          aria-describedby={`${id}-reason${badge ? ` ${id}-badge` : ''}${supported && engine === 'voxcpm2' ? ` ${id}-hardware` : ''}${showEstimate ? ` ${id}-estimates` : ''}`}
          onClick={() => onSelect(engine)}
        >
          <span className="setup-model-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>
          <span className="setup-model-body">
            <span className="setup-model-title-row">
              <strong className="setup-model-title" id={`${id}-title`}>{choice.title}</strong>
              {badge && <span className="setup-model-badge" id={`${id}-badge`}>{badge}</span>}
            </span>
            <span className="setup-model-meta" id={`${id}-model`}>
              {model.name} {model.variant} <span aria-hidden="true">·</span> {model.license}
            </span>
            <span className="setup-model-reason" id={`${id}-reason`}>{choice.reason}</span>
            {supported && engine === 'voxcpm2' && <span className="setup-model-hardware" id={`${id}-hardware`}>
              <span>32 GB RAM recommended (16 GB minimum).</span>
              <span>Fine-tuning needs 20 GB NVIDIA VRAM or 64 GB on Apple Silicon (experimental).</span>
            </span>}
            {showEstimate && <span className="setup-model-estimates" id={`${id}-estimates`}>
              First test voice <strong>{times.duration}</strong>
            </span>}
          </span>
          {supported && <ArrowRight className="setup-model-arrow" size={17} aria-hidden="true" />}
        </button>
      </li>
    )
  }

  return (
    <div className="setup-model-choices">
      <ul className="setup-model-list" aria-label="Recommended model">{renderChoice(recommended)}</ul>
      {alternatives.length > 0 && <details className="setup-other-models">
        <summary>Other models ({alternatives.length})<ChevronDown size={16} aria-hidden="true" /></summary>
        <ul className="setup-model-list" aria-label="Other models">{alternatives.map(renderChoice)}</ul>
      </details>}
    </div>
  )
}
