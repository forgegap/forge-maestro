import { useEffect, useId, useState } from 'react'
import type { Engine, Job, Studio, TrainingWorkload } from '../contracts'
import type { DeviceReadinessReport } from '../device/DeviceReadiness'
import { estimateModelChoice } from '../setup/ModelChoices'
import {
  currentJobPhase, elapsedTraining, estimateLiveStep, estimatePreparationStep, estimateTraining,
  formatElapsed, formatEstimate, remaining,
} from './job-timing'
import './job-timing.css'

export function JobTiming({ job, runtime, history = [] }: {
  job: Job
  runtime?: Studio['runtime']
  history?: Job[]
}) {
  const [clock, setClock] = useState(Date.now)
  const active = job.state === 'queued' || job.state === 'running'
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])

  const now = Math.max(clock, job.timing?.activityAtMs ?? 0)
  const elapsed = (active ? now : Date.parse(job.finishedAt ?? '')) - Date.parse(job.createdAt)
  if (!Number.isFinite(elapsed)) return null

  const phase = currentJobPhase(job)
  const gettingFiles = phase?.kind === 'download' || phase?.kind === 'setup'
  const setupEstimate = runtime && gettingFiles ? estimatePreparationStep(job, runtime, history, now) : undefined
  const live = active ? estimateLiveStep(job, now) : undefined
  const workload = job.timing?.workload
  const historical = active && !gettingFiles && runtime && workload && job.engine && job.engine !== 'kokoro'
    ? remaining(estimateTraining(job.engine, runtime, workload, history), elapsedTraining(job, now))
    : undefined
  const files = job.timing?.files
  const stepEstimate = live ?? setupEstimate
  return <div className="job-timing">
    <dl>
      <div><dt>{active ? 'Elapsed' : 'Total time'}</dt><dd>{formatElapsed(elapsed)}</dd></div>
      {active && phase && job.kind !== 'synthesis' && <div>
        <dt>Current step</dt><dd>{formatElapsed(now - phase.beganAtMs)}</dd>
      </div>}
      {active && files && gettingFiles && <div><dt>Files fetched</dt><dd>{files.done} of {files.total}</dd></div>}
      {stepEstimate && <div><dt>Time left in this step</dt><dd>{formatEstimate(stepEstimate)}</dd></div>}
      {historical && <div><dt>Training time left</dt><dd>{formatEstimate(historical)}</dd></div>}
    </dl>
    {active && job.kind !== 'synthesis' && <p>
      {gettingFiles ? setupEstimate
        ? 'Based on earlier preparation on this device. Download speed can vary.'
        : phase?.kind === 'download'
          ? 'Estimating download time. Your connection and saved files affect how long this takes.'
          : 'Checking what’s already on this device. Training time starts after setup.'
        : live ? 'Based on progress reported by the trainer.'
          : historical ? 'Based on previous training on this device, adjusted for these recordings and passes.'
            : 'Estimating training time as the model reports progress.'}
    </p>}
  </div>
}

export function TrainingOptions({ engine, name, defaultEpochs, workload, runtime, report, history, disabled, onChange }: {
  engine: Engine
  name: string
  defaultEpochs: number
  workload: TrainingWorkload
  runtime: Studio['runtime']
  report: DeviceReadinessReport | null
  history: Job[]
  disabled: boolean
  onChange: (epochs: number) => void
}) {
  const id = useId()
  const validEpochs = Number.isInteger(workload.epochs) && workload.epochs >= 1 && workload.epochs <= 100
  const estimated = validEpochs ? estimateTraining(engine, runtime, workload, history) : undefined
  const reference = estimateModelChoice(engine, runtime, report)
  const canShowReference = report?.ready === true && !estimated && validEpochs
  return <div className="training-options">
    <div className="training-epoch-input">
      <label htmlFor={id}>Training passes (epochs)</label>
      <input className="field epochs" id={id} aria-describedby={`${id}-help`} type="number" min={1} max={100} step={1}
        disabled={disabled} value={workload.epochs || ''} onChange={event => onChange(Number(event.target.value))} />
    </div>
    <p id={`${id}-help`}>One epoch means one pass through your recordings. {defaultEpochs} is the default for {name}. More passes take longer, and the quality of your recordings matters.</p>
    {estimated ? <div className="training-estimate">
      <strong>{formatEstimate(estimated)} of training</strong>
      <p>Based on {estimated.runs === 1 ? 'a previous run' : `${estimated.runs} previous runs`} on this device, adjusted for your clips and passes. Setup and downloads take additional time.</p>
    </div> : canShowReference && <div className="training-estimate">
      <strong>{reference.duration} for a short first test</strong>
      <p>{reference.basis}. This is a starting range for the default passes, after setup. Your estimate updates from measured training progress.</p>
    </div>}
  </div>
}
