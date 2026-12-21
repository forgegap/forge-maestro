import { BookOpen, ChevronDown, Headphones, Megaphone, MessageCircle, Radio, Type } from 'lucide-react'
import type { ReactNode } from 'react'
import { StudioInfo } from '../ui/StudioInfo'
import './voice.css'

const scenarios = [
  {
    name: 'Conversation',
    icon: MessageCircle,
    text: 'Hey, do you still have the keys? I’m downstairs with the groceries, and I’ve just realized I left my phone in the car.',
  },
  {
    name: 'Narration',
    icon: BookOpen,
    text: 'By sunrise, the last streetlight had gone dark. Farther down the road, a bakery door opened, and the scent of warm bread drifted onto the sidewalk.',
  },
  {
    name: 'Announcement',
    icon: Radio,
    text: 'A quick update for everyone heading downtown. The seven forty-five train leaves from platform six. Please give yourself a few extra minutes.',
  },
  {
    name: 'Product launch',
    icon: Megaphone,
    text: 'Here’s the part I’ve been waiting to show you. One tap, and the whole thing comes together. Look at that! We just saved an hour of work. Now imagine what you could do with that time.',
  },
  {
    name: 'Pronunciation',
    icon: Type,
    text: 'Ayo will demo SQLite and Kubernetes after lunch in Montréal. Ask Saoirse to bring the USB-C adapter and a printout of the API notes.',
  },
]

export function AuditionScenarios({ onSelect, disabled, children }: { onSelect: (text: string) => void; disabled?: boolean; children?: ReactNode }) {
  return <details className="voice-audition voice-disclosure">
    <summary><Headphones size={16} aria-hidden="true" /> <span>Voice tests</span><ChevronDown size={15} className="voice-disclosure-chevron" aria-hidden="true" /></summary>
    <div className="voice-disclosure-body">
      <div className="title-line"><h3>Play a sample</h3><StudioInfo topic="audition" /></div>
      <div className="voice-scenarios" aria-label="Generate a sample">
      {scenarios.map(({ name, icon: Icon, text }) => <button
        key={name}
        type="button"
        className="button button-secondary"
        disabled={disabled}
        onClick={() => onSelect(text)}
      ><Icon size={15} aria-hidden="true" /> {name}</button>)}
      </div>
      {children}
    </div>
  </details>
}
