import { useId } from 'react'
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
  const list = useId()
  return <label className={presentation === 'dialogue' ? 'voice-field' : 'voice-field voice-instructions'}>
    {presentation === 'dialogue' ? 'Delivery instructions (optional)' : 'Emotion instructions'}
    <input className="field" type="text" list={list} value={value ?? ''} maxLength={MAX_INSTRUCTION_CHARS}
      placeholder="e.g. Excited, upbeat and confident" disabled={disabled} onChange={event => onChange(event.target.value)} />
    <datalist id={list}>
      {examples.map(instruction => <option key={instruction} value={instruction} />)}
    </datalist>
  </label>
}
