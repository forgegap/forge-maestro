import type { Engine, Job, JobPhase, Studio, TrainingWorkload } from '../contracts'

export type TimeRange = { lowMs: number; highMs: number; runs: number }
type Device = Studio['runtime']

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function timeRange(values: number[], lowerFactor: number, upperFactor: number): TimeRange | undefined {
  if (!values.length) return undefined
  const midpoint = median(values)
  return {
    lowMs: Math.min(midpoint * lowerFactor, ...values),
    highMs: Math.max(midpoint * upperFactor, ...values),
    runs: values.length,
  }
}

function comparable(job: Job, kind: Job['kind'], engine: NonNullable<Job['engine']>, device: Device) {
  return job.kind === kind && job.state === 'succeeded' && job.engine === engine &&
    job.timing?.platform === device.platform && job.timing.arch === device.arch
}

function phaseMs(phase: JobPhase, now?: number) {
  const end = phase.endedAtMs ?? now
  return end === undefined || !Number.isFinite(phase.beganAtMs) || end < phase.beganAtMs ? 0 : end - phase.beganAtMs
}

function relative(value: number, reference: number) {
  const ratio = value / reference
  return Number.isFinite(ratio) && ratio >= .25 && ratio <= 4 ? ratio : undefined
}

export function estimateTraining(engine: Engine, device: Device, target: TrainingWorkload, jobs: Job[]): TimeRange | undefined {
  const forecasts: number[] = []
  for (const job of jobs) {
    if (!comparable(job, 'training', engine, device)) continue
    const sample = job.timing?.workload
    if (!sample) continue
    const audioRatio = relative(target.audioMs, sample.audioMs)
    const clipsRatio = relative(target.clips, sample.clips)
    const epochRatio = relative(target.epochs, sample.epochs)
    if (audioRatio === undefined || clipsRatio === undefined || epochRatio === undefined) continue

    const dataRatio = Math.sqrt(audioRatio * clipsRatio)
    let training = 0
    let preparation = 0
    let saving = 0
    for (const phase of job.timing?.phases ?? []) {
      if (phase.kind === 'recordings') preparation += phaseMs(phase)
      if (phase.kind === 'training') training += phaseMs(phase)
      if (phase.kind === 'saving') saving += phaseMs(phase)
    }
    if (training >= 3_000) forecasts.push(preparation * dataRatio + training * dataRatio * epochRatio + saving)
    if (forecasts.length === 5) break
  }
  return timeRange(forecasts, .7, 1.55)
}

export function currentJobPhase(job: Job) {
  const phase = job.timing?.phases.at(-1)
  return phase?.endedAtMs === undefined ? phase : undefined
}

export function estimatePreparationStep(job: Job, device: Device, jobs: Job[], now: number): TimeRange | undefined {
  const phase = currentJobPhase(job)
  if (!phase || (phase.kind !== 'download' && phase.kind !== 'setup') || !job.engine) return undefined
  const past: number[] = []
  for (const entry of jobs) {
    if (entry.id === job.id || !comparable(entry, 'preparation', job.engine, device)) continue
    const match = entry.timing?.phases.find(sample => sample.label === phase.label && sample.kind === phase.kind)
    const measured = match && phaseMs(match)
    if (measured && measured >= 3_000) past.push(measured)
    if (past.length === 5) break
  }
  const range = timeRange(past, .5, phase.kind === 'download' ? 2.2 : 1.7)
  return remaining(range, phaseMs(phase, now))
}

function liveTarget(job: Job, phase: JobPhase): number | undefined {
  if (phase.label === 'Encoding recordings' && job.engine === 'qwen') return .25
  if (phase.kind !== 'training') return undefined
  if (job.engine === 'gpt-sovits') return phase.label === 'Training acoustic model' ? .66 : undefined
  return job.engine ? .94 : undefined
}

export function estimateLiveStep(job: Job, now: number): TimeRange | undefined {
  const phase = currentJobPhase(job)
  const target = phase && liveTarget(job, phase)
  if (!phase || target === undefined) return undefined
  const [first] = phase.samples
  const last = phase.samples.at(-1)
  if (!last || !first || first === last || last.fraction >= target) return undefined
  const finished = last.fraction - first.fraction
  const elapsed = last.atMs - first.atMs
  const sinceReport = now - last.atMs
  if (finished < .02 || elapsed < 8_000 || sinceReport < 0 || sinceReport > Math.max(30_000, elapsed * 1.5)) {
    return undefined
  }
  const forecast = elapsed / finished * (target - last.fraction)
  return remaining(timeRange([forecast], .65, 1.6), sinceReport)
}

export function elapsedTraining(job: Job, now: number) {
  return (job.timing?.phases ?? []).reduce((total, phase) =>
    total + (['recordings', 'training', 'saving'].includes(phase.kind) ? phaseMs(phase, now) : 0), 0)
}

export function remaining(range: TimeRange | undefined, elapsed: number): TimeRange | undefined {
  if (!range || elapsed >= range.highMs) return undefined
  return { ...range, lowMs: Math.max(0, range.lowMs - elapsed), highMs: range.highMs - elapsed }
}

export function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds % 3600 / 60)
  if (hours) return `${hours} hr ${minutes} min`
  if (minutes) return `${minutes} min ${seconds % 60} sec`
  return `${seconds} sec`
}

export function formatEstimate({ lowMs, highMs }: TimeRange) {
  if (highMs <= 60_000 && lowMs < 10_000) return 'Under a minute'
  if (highMs <= 60_000) {
    const low = Math.floor(lowMs / 5000) * 5
    const high = Math.ceil(highMs / 5000) * 5
    return low === high ? `About ${high} sec` : `About ${low} to ${high} sec`
  }
  const low = Math.floor(lowMs / 60_000)
  const high = Math.ceil(highMs / 60_000)
  return low <= 0 ? `Up to ${high} min` : low === high ? `About ${high} min` : `About ${low} to ${high} min`
}
