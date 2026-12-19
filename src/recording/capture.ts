/// <reference types="vite/client" />

import workletUrl from "./capture-worklet.js?url&no-inline";

export type Take = { wav: ArrayBuffer; durationMs: number };

type CaptureActivity = {
  level: number;
  hasSpeech: boolean;
  ready: boolean;
  shouldAdvance: boolean;
  atLimit: boolean;
  seconds: number;
};

export const AUDIO_FILE_ACCEPT = '.wav,.mp3,.m4a,.aac,.flac,.ogg,.opus,.webm';
const MAX_AUDIO_BYTES = 32 * 1024 * 1024;
const MIN_VOICED_SECONDS = 0.25;
const SILENCE_SECONDS = 1.6;

export function encodeWav(samples: Float32Array, sampleRate: number): Take {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const label = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  label(0, "RIFF");
  view.setUint32(4, buffer.byteLength - 8, true);
  label(8, "WAVE");
  label(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }

  return { wav: buffer, durationMs: Math.round(samples.length / sampleRate * 1000) };
}

export class SpeechCapture {
  private preRoll: Float32Array[] = [];
  private preRollSamples = 0;
  private frames: Float32Array[] = [];
  private samples = 0;
  private voicedSamples = 0;
  private silenceSamples = 0;
  private onsetSamples = 0;
  private inputSamples = 0;
  private noiseFloor = 0.003;

  constructor(private readonly sampleRate: number, private readonly maxClipSeconds: number) {}

  get ready() {
    return this.voicedSamples >= this.sampleRate * MIN_VOICED_SECONDS;
  }

  push(frame: Float32Array): CaptureActivity {
    let sum = 0;
    for (const sample of frame) sum += sample * sample;
    const rms = Math.sqrt(sum / frame.length);
    const threshold = Math.max(0.007, Math.min(0.04, this.noiseFloor * 2.8));
    const voiced = rms > threshold;
    this.inputSamples += frame.length;
    const warmedUp = this.inputSamples >= this.sampleRate * 0.16;

    if (this.frames.length > 0) {
      this.frames.push(frame);
      this.samples += frame.length;
      if (voiced) {
        this.voicedSamples += frame.length;
        this.silenceSamples = 0;
      } else {
        this.silenceSamples += frame.length;
      }
    } else {
      this.preRoll.push(frame);
      this.preRollSamples += frame.length;
      while (this.preRollSamples > this.sampleRate * 0.28 && this.preRoll.length > 1) {
        this.preRollSamples -= this.preRoll.shift()!.length;
      }

      if (!voiced || !warmedUp) {
        this.noiseFloor = this.noiseFloor * 0.94 + Math.min(0.014, rms) * 0.06;
        this.onsetSamples = 0;
      } else {
        this.onsetSamples += frame.length;
        if (this.onsetSamples >= this.sampleRate * 0.085) {
          this.frames = this.preRoll;
          this.samples = this.preRollSamples;
          this.voicedSamples = this.onsetSamples;
          this.preRoll = [];
        }
      }
    }

    // Brief noise can open a candidate. Reset it after silence without saving or advancing.
    if (this.silenceSamples >= this.sampleRate * SILENCE_SECONDS && !this.ready) {
      this.frames = [];
      this.samples = 0;
      this.voicedSamples = 0;
      this.silenceSamples = 0;
      this.onsetSamples = 0;
    }

    const trimmedTail = Math.max(0, this.silenceSamples - Math.ceil(this.sampleRate * 0.2));
    return {
      level: Math.min(1, Math.sqrt(rms / 0.19)),
      hasSpeech: this.frames.length > 0,
      ready: this.ready,
      shouldAdvance: this.ready && this.silenceSamples >= this.sampleRate * SILENCE_SECONDS,
      atLimit: this.samples >= this.sampleRate * this.maxClipSeconds,
      seconds: Math.min((this.samples - trimmedTail) / this.sampleRate, this.maxClipSeconds),
    };
  }

  take(): Take | null {
    if (!this.ready) return null;
    const tail = Math.max(0, this.silenceSamples - Math.ceil(this.sampleRate * 0.2));
    const outputLength = Math.min(this.samples - tail, this.maxClipSeconds * this.sampleRate);
    const samples = new Float32Array(outputLength);
    let position = 0;
    for (const frame of this.frames) {
      const count = Math.min(frame.length, outputLength - position);
      if (count <= 0) break;
      samples.set(frame.subarray(0, count), position);
      position += count;
    }
    return encodeWav(samples, this.sampleRate);
  }
}

export async function openMicrophone(onSample: (samples: Float32Array) => void) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone access is unavailable.");
  const context = new AudioContext();
  let stream: MediaStream | undefined;
  let node: AudioWorkletNode | undefined;
  function close() {
    stream?.getTracks().forEach((track) => track.stop());
    if (node) node.port.onmessage = null;
    if (context.state !== "closed") void context.close().catch(() => {});
  }

  try {
    await context.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, autoGainControl: false, echoCancellation: false, noiseSuppression: false },
    });
    await context.audioWorklet.addModule(workletUrl);
    const source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, "maestro-capture", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => onSample(data);

    // Route through a silent gain so the audio graph stays active without mic feedback.
    const silent = context.createGain();
    silent.gain.value = 0;
    source.connect(node).connect(silent).connect(context.destination);
    return { sampleRate: context.sampleRate, close };
  } catch (error) {
    close();
    throw error;
  }
}

export async function importAudio(file: File, maxSeconds: number): Promise<Take> {
  if (file.size > MAX_AUDIO_BYTES) throw new Error("Choose an audio file no larger than 32 MB.");
  const context = new AudioContext({ sampleRate: 48_000 });
  try {
    const audio = await context.decodeAudioData(await file.arrayBuffer()).catch(() => {
      throw new Error("ForgeMaestro could not open this audio file. Try exporting it as WAV.");
    });
    if (audio.duration < 0.3 || audio.duration > maxSeconds) {
      throw new Error(`Choose a clip between 0.3 and ${maxSeconds} seconds long.`);
    }
    const mono = new Float32Array(audio.length);
    for (let channel = 0; channel < audio.numberOfChannels; channel++) {
      const input = audio.getChannelData(channel);
      for (let i = 0; i < input.length; i++) mono[i] += input[i] / audio.numberOfChannels;
    }
    return encodeWav(mono, audio.sampleRate);
  } finally {
    await context.close();
  }
}
