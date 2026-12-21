import { Children, useId, type ReactNode } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import type { NarrationSettings } from '../contracts'
import { SelectField } from '../ui/SelectField'
import './narration-controls.css'

const speedRange = { min: 0.75, max: 1.5, step: 0.05 }
const energyLabels = ['Calm', 'Mellow', 'Natural', 'Bright', 'Lively']
const pauseOptions = [0, 250, 400, 600, 1000]

function pauseLabel(pauseMs: number) {
  return pauseMs ? `${pauseMs / 1000} s` : 'Natural'
}

export function readNarrationSettings(input: unknown): NarrationSettings | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return
  const { speed, energy, pauseMs } = input as Record<string, unknown>
  const settings: NarrationSettings = {}
  if (typeof speed === 'number' && speed >= speedRange.min && speed <= speedRange.max && speed !== 1) settings.speed = speed
  if (typeof energy === 'number' && Number.isInteger(energy) && energy >= -2 && energy <= 2 && energy !== 0) settings.energy = energy
  if (typeof pauseMs === 'number' && Number.isInteger(pauseMs) && pauseMs > 0 && pauseMs <= 1000) settings.pauseMs = pauseMs
  if (Object.keys(settings).length > 0) return settings
}

export function NarrationControls({ value, onChange, disabled, hasReference, children, selectionSummary = [], presentation = 'compact' }: {
  value?: NarrationSettings
  onChange: (settings?: NarrationSettings) => void
  disabled?: boolean
  hasReference?: boolean
  children?: ReactNode
  selectionSummary?: string[]
  presentation?: 'compact' | 'dialogue'
}) {
  const id = useId()
  const isDialogue = presentation === 'dialogue'
  const label = isDialogue ? 'Narration settings' : 'Delivery settings'
  const speed = value?.speed ?? 1
  const energy = value?.energy ?? 0
  const pauseMs = value?.pauseMs ?? 0
  const speedLabel = `${speed.toFixed(2)}×`
  const energyLabel = energyLabels[energy + 2]
  const narrationSummary = [
    value?.speed && speedLabel,
    value?.energy && energyLabel,
    pauseMs && `${pauseLabel(pauseMs)} pauses`,
  ].filter(Boolean)
  const summary = [...selectionSummary, ...narrationSummary].join(' · ')

  function update(settings: NarrationSettings) {
    onChange(readNarrationSettings({ ...value, ...settings }))
  }

  return <details className="narration-controls" data-presentation={presentation}>
    <summary>
      <SlidersHorizontal size={16} aria-hidden="true" />
      <span>{label}</span>
      {summary && <span className="narration-summary" title={summary}>{summary}</span>}
      <ChevronDown size={15} className="narration-chevron" aria-hidden="true" />
    </summary>
    <fieldset className="narration-fields" aria-label={label} disabled={disabled}>
      {Children.toArray(children).length > 0 && <div className="narration-options">{children}</div>}
      <div className="narration-grid">
        <div className="narration-range">
          <div className="narration-value">
            <label htmlFor={id + '-speed'}>Speed</label>
            <span aria-hidden="true">{speedLabel}</span>
          </div>
          <input id={id + '-speed'} type="range" {...speedRange} value={speed}
            aria-valuetext={`${speed.toFixed(2)} times`}
            onChange={event => update({ speed: event.currentTarget.valueAsNumber })} />
        </div>
        <div className="narration-range">
          <div className="narration-value">
            <label htmlFor={id + '-energy'}>Energy</label>
            <span aria-hidden="true">{energyLabel}</span>
          </div>
          <input id={id + '-energy'} type="range" min={-2} max={2} step={1} value={energy}
            aria-valuetext={energyLabel} aria-describedby={isDialogue ? id + '-energy-note' : undefined}
            title={isDialogue ? undefined : 'Adjusts pitch and vocal presence'}
            onChange={event => update({ energy: event.currentTarget.valueAsNumber })} />
        </div>
        <label className="voice-field">
          Sentence pause
          <SelectField value={pauseMs} onChange={event => update({ pauseMs: Number(event.currentTarget.value) })}>
            {!pauseOptions.includes(pauseMs) && <option value={pauseMs}>{pauseLabel(pauseMs)}</option>}
            {pauseOptions.map(ms => <option value={ms} key={ms}>{pauseLabel(ms)}</option>)}
          </SelectField>
        </label>
      </div>
      <div className="narration-footer">
        <p id={isDialogue ? id + '-energy-note' : undefined}>{isDialogue
          ? `Energy adjusts the overall pitch and presence of the rendered audio. ${hasReference ? 'For natural expression, choose a saved delivery with the tone you want.' : 'Natural expression depends on your model and recorded delivery.'}`
          : `Energy adjusts pitch and vocal presence.${hasReference ? ' For natural expression, choose a reference delivery.' : ''}`}</p>
        <button type="button" className="button button-ghost" disabled={!narrationSummary.length} onClick={() => onChange(undefined)}>
          Reset narration
        </button>
      </div>
    </fieldset>
  </details>
}
