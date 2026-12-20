import type { Model } from '../contracts'
import { SelectField } from '../ui/SelectField'
import './voice.css'

const qwenLanguages = [
  'Auto', 'Chinese', 'English', 'French', 'German', 'Italian', 'Japanese', 'Korean',
  'Portuguese', 'Russian', 'Spanish',
]

export function supportedVoiceLanguage(model?: Pick<Model, 'engine'>, language?: string) {
  if (model?.engine === 'voxcpm2') return 'auto'
  if (model?.engine !== 'qwen') return 'english'
  return qwenLanguages.find(option => option.toLowerCase() === language)?.toLowerCase() ?? 'auto'
}

export function VoiceLanguageField({ model, value, onChange, disabled }: {
  model?: Pick<Model, 'engine'>
  value?: string
  onChange: (language: string) => void
  disabled?: boolean
}) {
  const languages = model?.engine === 'qwen' ? qwenLanguages : model?.engine === 'voxcpm2' ? ['Auto'] : ['English']
  return <label className="voice-field">
    Language
    <SelectField value={supportedVoiceLanguage(model, value)} disabled={disabled} onChange={event => onChange(event.target.value)}>
      {languages.map(language => <option key={language} value={language.toLowerCase()}>{language}</option>)}
    </SelectField>
  </label>
}
