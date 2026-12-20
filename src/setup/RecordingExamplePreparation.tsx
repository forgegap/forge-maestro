import { useState } from 'react'
import { Check, Download, Headphones, Square } from 'lucide-react'
import type { Job } from '../contracts'

export function recordingExamplePreparation(jobs: Job[]) {
  return jobs.find(job => job.kind === 'preparation' && job.engine === 'kokoro')
}

function isActive(job: Job) {
  return job.state === 'queued' || job.state === 'running'
}

export function RecordingExamplePreparation({ jobs, compact = false, disabled = false }: {
  jobs: Job[]
  compact?: boolean
  disabled?: boolean
}) {
  const latest = recordingExamplePreparation(jobs)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const ready = latest?.state === 'succeeded'
  const preparing = Boolean(latest && isActive(latest))

  async function prepare() {
    setStarting(true)
    setError('')
    try {
      await window.maestro.startPreparation({ engine: 'kokoro' })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not prepare Kokoro. Try again.')
    } finally {
      setStarting(false)
    }
  }

  async function cancel() {
    if (!latest) return
    setError('')
    try {
      await window.maestro.cancelJob({ jobId: latest.id })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not cancel preparation.')
    }
  }

  return <section className={compact ? 'rec-example-preparation' : 'card train-card'} aria-label="Recording examples">
    {!compact && <div className="card-title">
      <span className="section-icon"><Headphones size={21} /></span>
      <div><h2>Recording examples (optional)</h2><p>Hear each script in a preset voice before you record.</p></div>
    </div>}
    {ready ? <p className="success-note" role="status"><Check size={16} /> Kokoro 82M is ready.</p> : <>
      <p className="muted">{compact ? 'Prepare Kokoro 82M once to hear script examples.' : 'Each example is generated locally and saved the first time you play it. Allow about 350 MB for model files, plus audio tools.'}</p>
      {preparing && latest ? <>
        <p className="muted" role="status">{latest.stage}</p>
        <progress max={1} value={latest.progress ?? undefined} aria-label="Kokoro preparation progress" />
        <button type="button" className="button button-secondary" onClick={() => void cancel()}>
          <Square size={15} aria-hidden="true" /> Cancel preparation
        </button>
      </> : <button type="button" className="button button-secondary"
        disabled={disabled || starting || jobs.some(isActive)} onClick={() => void prepare()}>
        <Download size={16} aria-hidden="true" /> {starting ? 'Starting…' : latest?.state === 'failed' ? 'Retry Kokoro download' : 'Prepare Kokoro 82M'}
      </button>}
      {!preparing && jobs.some(isActive) && <p className="muted">Finish the current job to prepare examples.</p>}
    </>}
    {(error || latest?.state === 'failed') && <p className="error" role="alert">{error || latest?.error}</p>}
  </section>
}
