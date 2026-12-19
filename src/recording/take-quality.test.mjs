import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

// The test runner also supports Node versions that need a flag to execute TypeScript directly.
const source = await readFile(new URL("./take-quality.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { analyzeTake } = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

const sampleRate = 16000;
const sampleCount = sampleRate * 1.2;

function wav(getValue, bits = 16, channels = 1) {
  const bytesPerSample = bits / 8;
  const blockSize = channels * bytesPerSample;
  const dataSize = sampleCount * blockSize;
  const bytes = Buffer.alloc(44 + dataSize);
  bytes.write("RIFF");
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(channels, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * blockSize, 28);
  bytes.writeUInt16LE(blockSize, 32);
  bytes.writeUInt16LE(bits, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < sampleCount; i++) {
    for (let channel = 0; channel < channels; channel++) {
      const value = getValue(i / sampleRate, i, channel);
      const multiplier = 2 ** (bits - 1);
      bytes.writeIntLE(Math.round(Math.max(-1, Math.min(1 - 1 / multiplier, value)) * multiplier),
        44 + i * blockSize + channel * bytesPerSample, bytesPerSample);
    }
  }
  return Uint8Array.from(bytes).buffer;
}

function voiced(t) {
  if ((t > .2 && t < .45) || (t > .68 && t < .98)) {
    return (.14 + .035 * Math.cos(t * 37)) * Math.sin(2 * Math.PI * 170 * t);
  }
  return 0;
}

test("pauses in clean takes do not lower the score", () => {
  assert.deepEqual(analyzeTake(wav(voiced)), { score: 100, issues: [] });
});

test("flags a persistent background in breaks, with a listening point", () => {
  const result = analyzeTake(wav(t => voiced(t) + .035 * Math.sin(2 * Math.PI * 217 * t)));
  assert.ok(result.score < 100);
  assert.deepEqual(result.issues, [{ code: "background-noise", atMs: 0 }]);
});

test("flags saturated 24-bit and 32-bit stereo even when channels cancel", () => {
  for (const bits of [24, 32]) {
    const result = analyzeTake(wav((t, _, channel) =>
      1.3 * Math.sin(2 * Math.PI * 170 * t) * (channel ? -1 : 1), bits, 2));
    const issue = result.issues.find(issue => issue.code === "clipping");
    assert.ok(issue);
    assert.ok(issue.atMs < 10);
  }
});

test("flags a short isolated click without calling it clipping", () => {
  const result = analyzeTake(wav((t, i) => voiced(t) + (i === .55 * sampleRate ? .7 : 0)));
  assert.deepEqual(result.issues, [{ code: "transient", atMs: 550 }]);
});

test("allows quieter expressive takes and preserves a voiced laugh envelope", () => {
  const quiet = wav(t => voiced(t) * .07);
  assert.deepEqual(analyzeTake(quiet).issues, [{ code: "low-signal" }]);
  assert.deepEqual(analyzeTake(quiet, { expressive: true }).issues, []);
  const laugh = wav(t => t > .2 && t < .95
    ? (.36 + .23 * Math.sin(2 * Math.PI * 8 * t)) * Math.sin(2 * Math.PI * 205 * t)
    : 0);
  assert.deepEqual(analyzeTake(laugh, { expressive: true }).issues, []);
});

test("handles silence and rejects malformed or unsupported WAV files", () => {
  assert.deepEqual(analyzeTake(wav(() => 0)), { score: 45, issues: [{ code: "low-signal" }] });
  assert.throws(() => analyzeTake(new ArrayBuffer(64)), /PCM WAV/);
  assert.throws(() => analyzeTake(wav(voiced).slice(0, -10)), /PCM WAV/);
  const unsupported = wav(voiced);
  new DataView(unsupported).setUint16(20, 3, true);
  assert.throws(() => analyzeTake(unsupported), /PCM WAV/);
});
