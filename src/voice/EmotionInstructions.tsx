import { useId } from 'react'
import { SelectField } from '../ui/SelectField'
import { MAX_INSTRUCTION_CHARS } from '../contracts'
import './voice.css'

const examples = [
  'Excited, energetic, like a product launch',
  'Warm and conversational',
  'Confident and reassuring',
  'Curious and playful',
  'Calm and reflective',
  'Urgent with a dramatic build',
]

export function EmotionInstructions({ value, onChange, disabled, presentation = 'compact' }: {
  value?: string
  onChange: (instruction: string) => void
  disabled?: boolean
  presentation?: 'compact' | 'dialogue'
}) {
  const id = useId()
  return <div className="voice-field voice-instructions">
    <div className="voice-instruction-label">
      <label htmlFor={id}>{presentation === 'dialogue' ? 'Delivery instructions' : 'Emotion instructions'}</label>
      <SelectField className="voice-examples" aria-label="Use an example instruction" value="" disabled={disabled}
        onChange={event => onChange(event.target.value)}>
        <option value="" disabled>Examples</option>
        {examples.map(instruction => <option key={instruction}>{instruction}</option>)}
      </SelectField>
    </div>
    <textarea className="field" id={id} rows={4} value={value ?? ''} maxLength={MAX_INSTRUCTION_CHARS}
      placeholder="e.g. Excited, upbeat and confident" disabled={disabled} onChange={event => onChange(event.target.value)} />
  </div>
}
