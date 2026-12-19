export type TakeIssueCode = "background-noise" | "low-signal" | "clipping" | "transient";
export type TakeQuality = { score: number; issues: { code: TakeIssueCode; atMs?: number }[] };

const invalidWav = "Choose a valid PCM WAV recording.";
const frameMs = 10;

function readWav(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  function tag(offset: number) {
    return String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
  }

  if (view.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error(invalidWav);

  const end = 8 + view.getUint32(4, true);
  if (end > view.byteLength) throw new Error(invalidWav);

  let format: { channels: number; sampleRate: number; bits: number; blockSize: number } | undefined;
  let audio: { offset: number; size: number } | undefined;
  for (let chunk = 12; chunk + 8 <= end;) {
    const size = view.getUint32(chunk + 4, true);
    const offset = chunk + 8;
    if (offset + size > end) throw new Error(invalidWav);
    const name = tag(chunk);
    if (name === "fmt " && !format) {
      if (size < 16 || view.getUint16(offset, true) !== 1) throw new Error(invalidWav);
      const channels = view.getUint16(offset + 2, true);
      const sampleRate = view.getUint32(offset + 4, true);
      const blockSize = view.getUint16(offset + 12, true);
      const bits = view.getUint16(offset + 14, true);
      if (![16, 24, 32].includes(bits) || channels < 1 || channels > 2 ||
        sampleRate < 8000 || sampleRate > 96000 || blockSize !== channels * bits / 8) {
        throw new Error(invalidWav);
      }
      format = { channels, sampleRate, bits, blockSize };
    }
    if (name === "data" && !audio) audio = { offset, size };
    if (format && audio) break;
    chunk = offset + size + size % 2;
  }

  if (!format || !audio || !audio.size || audio.size % format.blockSize !== 0) throw new Error(invalidWav);

  const readSample = format.bits === 16
    ? (offset: number) => view.getInt16(offset, true) / 32768
    : format.bits === 24
      ? (offset: number) => (view.getInt8(offset + 2) * 65536 + view.getUint16(offset, true)) / 8388608
      : (offset: number) => view.getInt32(offset, true) / 2147483648;
  return { ...format, ...audio, readSample };
}

type Frame = { rms: number; peakStep: number; stepAtMs: number };

function summarizeWav(bytes: ArrayBuffer) {
  const { channels, sampleRate, bits, blockSize, offset, size, readSample } = readWav(bytes);
  const frames: Frame[] = [];
  const previous = new Float64Array(channels);
  const saturationRuns = new Uint32Array(channels);
  const samplesPerFrame = Math.round(sampleRate * frameMs / 1000);
  const sampleCount = size / blockSize;
  let nearRailCount = 0;
  let firstNearRailMs: number | undefined;
  let firstPlateauMs: number | undefined;

  for (let start = 0; start < sampleCount; start += samplesPerFrame) {
    const end = Math.min(start + samplesPerFrame, sampleCount);
    let sumSquares = 0;
    let peakStep = 0;
    let peakStepSample = start;

    for (let sample = start; sample < end; sample++) {
      const base = offset + sample * blockSize;
      for (let channel = 0; channel < channels; channel++) {
        const value = readSample(base + channel * bits / 8);
        sumSquares += value * value;
        const delta = sample ? Math.abs(value - previous[channel]) : 0;
        if (delta > peakStep) {
          peakStep = delta;
          peakStepSample = sample;
        }
        if (Math.abs(value) >= .998) {
          nearRailCount++;
          firstNearRailMs ??= Math.round(sample * 1000 / sampleRate);
          saturationRuns[channel] = delta <= .002 ? saturationRuns[channel] + 1 : 1;
          if (saturationRuns[channel] >= 3) {
            firstPlateauMs ??= Math.round((sample - 2) * 1000 / sampleRate);
          }
        } else {
          saturationRuns[channel] = 0;
        }
        previous[channel] = value;
      }
    }

    frames.push({ rms: Math.sqrt(sumSquares / ((end - start) * channels)), peakStep, stepAtMs: Math.round(peakStepSample * 1000 / sampleRate) });
  }

  const clippedRatio = nearRailCount / (sampleCount * channels);
  return { frames, clippedRatio, clippingAtMs: firstPlateauMs ?? (clippedRatio >= .002 ? firstNearRailMs : undefined) };
}

function backgroundAtMs(frames: Frame[], floor: number, strongLevel: number) {
  // The quiet portion cannot estimate a noise floor when speech fills the take.
  const contrast = strongLevel / floor;
  if (floor < .009 || contrast < 1.65 || contrast > 13) return undefined;

  let count = 0;
  for (let i = 0; i < frames.length; i++) {
    const level = frames[i].rms;
    count = level >= floor * .65 && level <= floor * 1.42 ? count + 1 : 0;
    if (count >= 8) return (i - count + 1) * frameMs;
  }
  return undefined;
}

function transientTimes(frames: Frame[], speechLevel: number, expressive: boolean) {
  const nearbyQuiet = Math.min(.026, Math.max(.004, speechLevel * .23));
  const flank = expressive ? 6 : 4;
  const times: number[] = [];
  for (let i = flank + 1; i < frames.length - flank - 1; i++) {
    const candidate = frames[i];
    if (candidate.peakStep < (expressive ? .19 : .10)) continue;
    let nearbyRms = 0;
    for (let j = i - flank - 1; j <= i + flank + 1; j++) {
      if (Math.abs(j - i) > 1) nearbyRms = Math.max(nearbyRms, frames[j].rms);
    }
    if (nearbyRms <= nearbyQuiet &&
      candidate.rms > Math.max(.007, nearbyRms * 2.6) &&
      candidate.peakStep / candidate.rms > (expressive ? 5 : 3.8)) {
      times.push(candidate.stepAtMs);
      if (times.length === 3) break;
      i += flank * 2;
    }
  }
  return times;
}

export function analyzeTake(bytes: ArrayBuffer, { expressive = false } = {}): TakeQuality {
  const { frames, clippedRatio, clippingAtMs } = summarizeWav(bytes);
  const levels = frames.map(frame => frame.rms).sort((a, b) => a - b);
  const strongLevel = levels[Math.floor((levels.length - 1) * .85)];
  const floor = levels[Math.floor((levels.length - 1) * .20)];
  const issues: TakeQuality["issues"] = [];
  let score = 100;

  if (strongLevel < (expressive ? .004 : .011)) {
    issues.push({ code: "low-signal" });
    score -= strongLevel < .001 ? 55 : 30;
  }
  if (clippingAtMs !== undefined) {
    issues.push({ code: "clipping", atMs: clippingAtMs });
    score -= clippedRatio > .02 ? 42 : 28;
  }
  const backgroundAt = backgroundAtMs(frames, floor, strongLevel);
  if (backgroundAt !== undefined) {
    issues.push({ code: "background-noise", atMs: backgroundAt });
    score -= 23;
  }
  for (const atMs of transientTimes(frames, strongLevel, expressive)) {
    issues.push({ code: "transient", atMs });
    score -= 12;
  }

  return { score: Math.max(0, score), issues };
}
