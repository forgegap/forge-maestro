import type { Job } from '../contracts'
import './generation-activity.css'

type GenerationJob = Pick<Job, 'stage' | 'state' | 'progress' | 'createdAt' | 'finishedAt'>

function stageParts(stage: string) {
  const match = /^(?:(Speaking|Rendering) )?part (\d+) of (\d+)(?:\s*:\s*(.+))?$/i.exec(stage)
  if (!match) return { detail: stage }
  const current = Number(match[2])
  const total = Number(match[3])
  if (!Number.isSafeInteger(total) || current < 1 || current > total) return { detail: stage }
  return { part: { current, total }, detail: match[4] ?? match[1] ?? 'Rendering' }
}

function stageLabel(detail: string) {
  if (/^Preparing (?:the local Python )?runtime$/i.test(detail)) return 'Preparing audio tools'
  if (/^Downloading .* (?:code|weights|data)$/i.test(detail)) return 'Downloading voice files'
  if (/^Loading your .+ voice$/i.test(detail)) return 'Loading your voice'
  if (/^Speaking\b/i.test(detail)) return 'Speaking'
  if (/^Rendering$/i.test(detail)) return 'Creating audio'
  if (detail === 'Audio ready' || detail === 'Complete') return 'Audio ready'
}

export function generationStatusText(stage: string): string {
  const { part, detail } = stageParts(stage)
  const label = stageLabel(detail) ?? detail
  if (!part) return label
  const position = `part ${part.current} of ${part.total}`
  if (label === 'Speaking') return `Speaking ${position}`
  if (label === 'Creating audio') return `Creating ${position}`
  if (label === 'Audio ready') return `Finishing ${position}`
  return `${label} for ${position}`
}

const activityLabels: Partial<Record<NonNullable<ReturnType<typeof stageLabel>>, string>> = {
  'Preparing audio tools': 'Audio tool setup',
  'Downloading voice files': 'Voice file download',
  'Loading your voice': 'Voice loading',
  Speaking: 'Speech generation',
  'Creating audio': 'Audio assembly',
}

export function GenerationActivity({
  job,
  observedStages = [],
}: {
  job: GenerationJob
  observedStages?: readonly string[]
}) {
  const active = job.state === 'running' || job.state === 'queued'
  const { part, detail } = stageParts(job.stage)
  const currentLabel = stageLabel(detail)
  const precedingStages = [...new Set(observedStages.map(stage => stageLabel(stageParts(stage).detail)))]
    .map(label => label && label !== currentLabel ? activityLabels[label] : undefined)
    .filter(label => label !== undefined)
    .slice(-3)

  if (!active && !precedingStages.length) return null

  const completed = part && part.current > 1 ? part.current - 1 : undefined
  const percent = Math.round(100 * Math.min(1, Math.max(0, job.progress ?? 0)))
  const progressValue = part ? completed : percent || undefined
  const count = completed !== undefined && part ? `${completed} of ${part.total} parts complete` : undefined

  return <div className="generation-activity">
    {active && <div className="job-progress">
      <progress
        max={part?.total ?? 100}
        value={progressValue}
        aria-label="Audio generation progress"
        aria-valuetext={count}
      />
      {(count || (!part && progressValue)) && <span>{count ?? `${percent}%`}</span>}
    </div>}
    {precedingStages.length > 0 && <div className="generation-activity-history">
      <span>Earlier activity</span>
      <ul aria-label="Earlier activity">
        {precedingStages.map(label => <li key={label}>{label}</li>)}
      </ul>
    </div>}
  </div>
}
