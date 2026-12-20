import type { Engine, Studio, Use } from './contracts'
import type { RecordingLevel } from './recording/corpus'

type RecordingGuide = { targetMs: Record<RecordingLevel, number>; minimumClips: number; maxClipSeconds: number; tip: string }

export const engines: Record<Engine, {
  name: string; variant: string; license: string; build: string; description: string; epochs: number; recording: RecordingGuide
}> = {
  voxcpm2: {
    name: 'VoxCPM2', variant: '2B', license: 'Apache 2.0', build: 'High-memory Apple GPU or NVIDIA CUDA',
    description: 'Clone your voice from recordings or fine-tune it on a powerful GPU. Guide delivery with natural-language instructions.',
    epochs: 6,
    recording: { targetMs: { quick: 60_000, balanced: 240_000, quality: 480_000, professional: 1_800_000 }, minimumClips: 1, maxClipSeconds: 30,
      tip: 'Record clear, expressive takes. A clean 3–10 second reference is ideal for cloning. Use the professional plan for fine-tuning.' },
  },
  qwen: {
    name: 'Qwen3-TTS', variant: '0.6B Base', license: 'Apache 2.0', build: 'Apple GPU or CUDA',
    description: 'Train a named voice that can speak without a reference recording at playback.',
    epochs: 6,
    recording: { targetMs: { quick: 60_000, balanced: 240_000, quality: 480_000, professional: 1_800_000 }, minimumClips: 1, maxClipSeconds: 45,
      tip: 'Start with your everyday voice. Mix in names, numbers and words you say a particular way.' },
  },
  'gpt-sovits': {
    name: 'GPT-SoVITS', variant: 'v2Pro', license: 'MIT weights', build: 'Mac CPU or CUDA',
    description: 'Tune with short recordings and switch delivery by choosing a reference take.',
    epochs: 8,
    recording: { targetMs: { quick: 60_000, balanced: 180_000, quality: 360_000, professional: 1_800_000 }, minimumClips: 2, maxClipSeconds: 45,
      tip: 'Include a clean take lasting 3 to 10 seconds for playback. Record delivery styles separately.' },
  },
  f5: {
    name: 'F5-TTS', variant: 'v1 Base', license: 'CC BY-NC 4.0', build: 'Mac CPU or CUDA',
    description: 'Train an expressive personal voice and use a recording to guide its delivery.',
    epochs: 12,
    recording: { targetMs: { quick: 60_000, balanced: 240_000, quality: 480_000, professional: 1_800_000 }, minimumClips: 1, maxClipSeconds: 30,
      tip: 'Use short, clearly spoken lines. Include examples of the pacing and delivery you want to hear.' },
  },
  csm: {
    name: 'Sesame CSM', variant: '1B', license: 'Apache 2.0 base', build: 'Apple GPU',
    description: 'Train a voice through Apple MLX. Best suited to conversational delivery.',
    epochs: 3,
    recording: { targetMs: { quick: 60_000, balanced: 180_000, quality: 420_000, professional: 1_800_000 }, minimumClips: 1, maxClipSeconds: 45,
      tip: 'Speak the way you would in a conversation. Mix questions and replies with longer sentences.' },
  },
}

export function availableEngines(use: Use): Engine[] {
  return ['voxcpm2', 'qwen', 'gpt-sovits', use === 'personal' ? 'f5' : 'csm']
}

export function isIntelMac({ platform, arch }: Studio['runtime']): boolean {
  return platform === 'darwin' && arch === 'x64'
}

export function isSupported(engine: Engine, runtime: Studio['runtime']): boolean {
  if (isIntelMac(runtime)) return engine === 'qwen'
  if (engine === 'voxcpm2') return (runtime.platform === 'darwin' && runtime.arch === 'arm64')
    || (['win32', 'linux'].includes(runtime.platform) && runtime.arch === 'x64')
  return engine !== 'csm' || (runtime.platform === 'darwin' && runtime.arch === 'arm64')
}

export function defaultEngine(runtime: Studio['runtime']): Engine {
  return isSupported('voxcpm2', runtime) ? 'voxcpm2' : 'qwen'
}
