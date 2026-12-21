import type { DeviceReadinessReport } from './device/DeviceReadiness'
import type { RecordingLevel } from './recording/corpus'

export const MAX_SCRIPT_CHARS = 20_000
export const MAX_INSTRUCTION_CHARS = 500
export type McpClient = 'codex' | 'claude-code' | 'claude-desktop' | 'grok-build' | 'other'
export type McpStatus = { enabled: boolean }
export type AudioFormat = 'wav' | 'mp3' | 'm4a' | 'flac' | 'ogg' | 'opus' | 'aiff' | 'webm' | 'aac'

export type Use = 'personal' | 'commercial'
export type Engine = 'voxcpm2' | 'qwen' | 'gpt-sovits' | 'f5' | 'csm'
export type TrainingMode = 'clone' | 'finetune'
export type VoiceLabel = { label: string; value: string }
export type NarrationSettings = { speed?: number; energy?: number; pauseMs?: number }
export type DialogueTurn = { modelId: string; text: string; style?: string; language?: string; narration?: NarrationSettings; instruction?: string }
export type VoiceProfileInput = { modelId: string; name: string; labels: VoiceLabel[] }
export type VoiceEffectInput = { modelId: string; effect: 'laughs' }
export type AudioVariant = 'original' | 'enhanced'
export type Clip = {
  id: string; text: string; style: string; durationMs: number
  recordingId?: string
  enhancement?: 'pending' | 'ready' | 'failed'
  audioVariant?: AudioVariant
}
export type Project = {
  recordingLevel?: RecordingLevel
  id: string
  name: string
  use: Use
  engine: Engine
  createdAt: string
  clips: Clip[]
  labels?: VoiceLabel[]
}
export type TrainingWorkload = { epochs: number; clips: number; audioMs: number }
export type JobPhase = {
  label: string
  kind: 'setup' | 'download' | 'recordings' | 'training' | 'saving' | 'synthesis'
  beganAtMs: number
  endedAtMs?: number
  samples: { atMs: number; fraction: number }[]
}
export type Job = {
  id: string
  projectId?: string
  modelId?: string
  engine?: Engine | 'kokoro'
  trainingMode?: TrainingMode
  kind: 'training' | 'synthesis' | 'preparation'
  dialogue?: true
  state: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  stage: string
  progress: number | null
  logs: string[]
  error?: string
  createdAt: string
  finishedAt?: string
  timing?: {
    platform: string
    arch: string
    activityAtMs: number
    phases: JobPhase[]
    workload?: TrainingWorkload
    files?: { done: number; total: number }
  }
}
export type Model = { id: string; projectId: string; engine: Engine; name: string; createdAt: string; styles: string[]; labels?: VoiceLabel[]; effects?: string[]; trainingMode?: TrainingMode }
export type Studio = {
  projects: Project[]
  jobs: Job[]
  models: Model[]
  runtime: { platform: string; arch: string }
}
export interface Maestro {
  getState(): Promise<Studio>
  getMcpStatus(): Promise<McpStatus>
  setMcpEnabled(input: { enabled: boolean }): Promise<McpStatus>
  installMcpClient(input: { client: McpClient }): Promise<{ status: 'installed' | 'already-installed' }>
  copyMcpConfig(input: { client: McpClient }): Promise<void>
  createProject(input: { name: string; use: Use; engine: Engine; labels?: VoiceLabel[] }): Promise<Project>
  saveClip(input: { projectId: string; promptId: string; text: string; style: string; durationMs: number; wav: ArrayBuffer }): Promise<Clip>
  setRecordingLevel(input: { projectId: string; level: RecordingLevel }): Promise<Project>
  getClip(input: { projectId: string; promptId: string; variant?: AudioVariant }): Promise<ArrayBuffer | Uint8Array>
  selectClipVariant(input: { projectId: string; promptId: string; variant: AudioVariant }): Promise<Clip>
  enhanceClip(input: { projectId: string; promptId: string }): Promise<Clip>
  checkTakeSounds(input: { projectId: string; clipIds: string[] }): Promise<Record<string, { label: string; atMs: number }[]>>
  getDeviceReadiness(input: { engine: Engine; trainingMode?: TrainingMode }): Promise<DeviceReadinessReport>
  startPreparation(input: { engine: Engine | 'kokoro' }): Promise<Job>
  startRecordingExample(input: { text: string }): Promise<Job>
  startTraining(input: { projectId: string; epochs: number; trainingMode?: TrainingMode }): Promise<Job>
  cancelJob(input: { jobId: string }): Promise<unknown>
  startSynthesis(input: DialogueTurn): Promise<Job>
  startDialogue(input: { turns: DialogueTurn[] }): Promise<Job>
  saveVoiceProfile(input: VoiceProfileInput): Promise<unknown>
  saveVoiceDelivery(input: { modelId: string; name: string; transcript: string; wav: ArrayBuffer }): Promise<unknown>
  saveVoiceEffect(input: VoiceEffectInput & { wav: ArrayBuffer }): Promise<unknown>
  getVoiceEffect(input: VoiceEffectInput): Promise<ArrayBuffer | Uint8Array>
  getAudio(input: { jobId: string }): Promise<ArrayBuffer | Uint8Array>
  exportAudio(input: { jobId: string; format: AudioFormat }): Promise<{ name: string; format: AudioFormat } | null>
  revealModel(input: { modelId: string }): Promise<unknown>
  onChange(callback: () => void): () => void
}

declare global {
  interface Window { maestro: Maestro }
}
