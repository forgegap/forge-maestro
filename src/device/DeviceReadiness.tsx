import { ChevronDown, CircleAlert, Cpu, HardDrive, Monitor, RefreshCw } from 'lucide-react'
import { useId } from 'react'
import type { Engine, TrainingMode } from '../contracts'
import './device.css'

export type DeviceReadinessReport = {
  engine: Engine
  trainingMode?: TrainingMode
  checkedAt: string
  ready: boolean
  device: {
    platform: string
    arch: string
    totalMemoryBytes: number
    freeMemoryBytes: number
    freeDiskBytes: number | null
    accelerator: 'apple-gpu' | 'nvidia-detected' | 'cpu'
    uvAvailable: boolean
    nvidia?: { name: string; memoryBytes: number | null } | null
  }
  limits: {
    minimumMemoryBytes: number
    recommendedMemoryBytes: number
    minimumDiskBytes: number
    recommendedDiskBytes: number
    cachedRuntime: boolean
    cachedWeights: boolean
    cachedAssets: boolean
  }
  issues: { id: string; severity: 'blocker' | 'recommendation'; message: string }[]
}

type Props = {
  report: DeviceReadinessReport | null
  checking: boolean
  error?: string
  onRecheck: () => void
}

const GiB = 1024 ** 3
const capacity = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

function space(bytes: number | null): string {
  return bytes === null ? 'Unavailable' : `${capacity.format(Math.floor(bytes / GiB * 100) / 100)} GiB`
}

function platformName(platform: string, arch: string): string {
  if (platform === 'darwin' && arch === 'arm64') return 'macOS · Apple Silicon'
  if (platform === 'darwin' && arch === 'x64') return 'macOS · Intel or Rosetta'
  if (platform === 'win32') return `Windows · ${arch}`
  if (platform === 'linux') return `Linux · ${arch}`
  return `${platform} · ${arch}`
}

function computeName(device: DeviceReadinessReport['device']): string {
  if (device.accelerator === 'apple-gpu') return 'Apple GPU detected'
  if (device.nvidia) return device.nvidia.name
  return 'CPU detected'
}

export function DeviceReadinessPanel({ report, checking, error, onRecheck }: Props) {
  const id = useId()
  const action = report?.trainingMode === 'clone' ? 'cloning' : report?.trainingMode === 'finetune' ? 'fine-tuning' : 'training'
  const ready = report?.trainingMode === 'clone' ? 'Ready to clone' : report?.trainingMode === 'finetune' ? 'Ready to fine-tune' : 'Ready to train'
  const status = checking ? 'Checking…'
    : error ? 'Device check unavailable'
      : !report ? 'Check required'
        : !report.ready ? `Action needed before ${action}`
          : ready
  const tone = error || report?.ready === false ? 'blocked' : report?.ready ? 'ready' : 'pending'
  const blockers = report?.issues.filter(issue => issue.severity === 'blocker') ?? []
  const recommendations = report?.issues.filter(issue => issue.severity === 'recommendation') ?? []
  const recheck = <button className="button button-ghost device-readiness-recheck" type="button" onClick={onRecheck} disabled={checking}>
    <RefreshCw size={14} aria-hidden="true" /> {report || error ? 'Check again' : 'Check device'}
  </button>

  return (
    <section className="card fg-lit device-readiness" aria-labelledby={id}>
      <header className="device-readiness-header">
        <h2 id={id} className="fg-title-sm">Device check</h2>
        <span role="status" className="pill device-readiness-status" data-tone={checking ? 'pending' : tone}>{status}</span>
      </header>
      {error && <p className="device-readiness-error" role="alert">{error}</p>}
      {blockers.length > 0 && <ul className="device-readiness-issues" aria-label="Device requirements">
        {blockers.map(({ id: issue, message }) => <li key={issue} data-severity="blocker">
          <CircleAlert size={15} aria-hidden="true" /><span>{message}</span>
        </li>)}
      </ul>}
      {report && <dl className="device-overview fg-body-sm">
        <div><dt><Monitor size={15} /> {platformName(report.device.platform, report.device.arch)}</dt><dd>{computeName(report.device)}</dd></div>
        <div><dt><Cpu size={15} /> Memory</dt><dd>{space(report.device.totalMemoryBytes)}</dd></div>
        <div><dt><HardDrive size={15} /> Free storage</dt><dd>{space(report.device.freeDiskBytes)}</dd></div>
      </dl>}
      {!report ? recheck : <div className="device-actions">
        {recheck}
        <details className="device-readiness-details" aria-busy={checking}>
          <summary className="button button-secondary">
            Device details
            {recommendations.length > 0 && <span className="device-readiness-count" title="Recommendations">{recommendations.length}</span>}
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <dl className="device-readiness-metrics">
            <div>
              <dt>Free storage</dt>
              <dd>{space(report.device.freeDiskBytes)}</dd>
              <small>{space(report.limits.minimumDiskBytes)} minimum · {space(report.limits.recommendedDiskBytes)} recommended</small>
            </div>
            <div>
              <dt>Installed memory</dt>
              <dd>{space(report.device.totalMemoryBytes)}</dd>
              <small>{space(report.limits.minimumMemoryBytes)} estimated minimum · {space(report.limits.recommendedMemoryBytes)} recommended</small>
            </div>
            <div>
              <dt>Device</dt>
              <dd>{platformName(report.device.platform, report.device.arch)}</dd>
              <small>{computeName(report.device)}{report.device.nvidia?.memoryBytes ? ` · ${space(report.device.nvidia.memoryBytes)} VRAM` : ''}</small>
            </div>
            <div>
              <dt>Setup files</dt>
              <dd>{report.limits.cachedAssets ? 'Saved locally' : 'Downloads needed'}</dd>
              <small>
                {!report.limits.cachedRuntime && !report.limits.cachedWeights ? 'Python packages and model weights'
                  : !report.limits.cachedRuntime ? 'Python packages'
                    : !report.limits.cachedWeights ? 'Model weights' : 'Python packages and model weights available'}
              </small>
            </div>
          </dl>
          {recommendations.length > 0 && (
            <ul className="device-readiness-issues" aria-label="Device recommendations">
              {recommendations.map(({ id: issue, message }) => (
                <li key={issue}>
                  <CircleAlert size={15} aria-hidden="true" />
                  <span>{message}</span>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>}
    </section>
  )
}
