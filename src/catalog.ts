import type { Engine, Studio, Use } from './contracts'

export const engines: Record<Engine, { name: string; variant: string; license: string; build: string; description: string; epochs: number; href: string }> = {
  qwen: {
    name: 'Qwen3-TTS', variant: '0.6B Base', license: 'Apache 2.0', build: 'Apple GPU or CUDA',
    description: 'Train a named voice that can speak without a reference recording at playback.',
    epochs: 6, href: 'https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base',
  },
  'gpt-sovits': {
    name: 'GPT-SoVITS', variant: 'v2Pro', license: 'MIT weights', build: 'Mac CPU or CUDA',
    description: 'Tune with short recordings and switch delivery by choosing a reference take.',
    epochs: 8, href: 'https://huggingface.co/lj1995/GPT-SoVITS',
  },
  f5: {
    name: 'F5-TTS', variant: 'v1 Base', license: 'CC BY-NC 4.0', build: 'Mac CPU or CUDA',
    description: 'Train an expressive personal voice and use a recording to guide its delivery.',
    epochs: 12, href: 'https://huggingface.co/SWivid/F5-TTS',
  },
  csm: {
    name: 'Sesame CSM', variant: '1B', license: 'Apache 2.0 base', build: 'Apple GPU',
    description: 'Train a voice through Apple MLX. Best suited to conversational delivery.',
    epochs: 3, href: 'https://huggingface.co/sesame/csm-1b',
  },
}

export function availableEngines(use: Use): Engine[] {
  return ['qwen', 'gpt-sovits', use === 'personal' ? 'f5' : 'csm']
}

export function isSupported(engine: Engine, runtime: Studio['runtime']): boolean {
  return engine !== 'csm' || (runtime.platform === 'darwin' && runtime.arch === 'arm64')
}
