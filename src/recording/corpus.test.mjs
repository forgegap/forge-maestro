import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("./corpus.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const {
  evaluationPassages, evaluationPrompts, longFormEvaluationPrompts, longFormPrompts, longPromptsForLevel,
  professionalPassages, professionalPrompts, promoEvaluationPrompts, promptsForLevel, recordingPrompts,
} = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

test("long-form takes have stable IDs and stay outside the original recording plans", () => {
  assert.deepEqual(longFormPrompts.map(prompt => prompt.id),
    Array.from({ length: 18 }, (_, index) => "L" + String(index + 1).padStart(3, "0")));
  const extendedIds = new Set(longFormPrompts.map(prompt => prompt.id));
  assert.equal(recordingPrompts.filter(prompt => extendedIds.has(prompt.id)).length, longFormPrompts.length);
  for (const plan of ["quick", "balanced", "quality"]) {
    assert.ok(promptsForLevel(plan).every(prompt => !extendedIds.has(prompt.id)), plan);
  }
});

test("extended passages use the expected length range and have distinct held-out text and IDs", () => {
  assert.deepEqual(longFormEvaluationPrompts.map(prompt => prompt.id),
    ["T025", "T026", "T027", "T028", "T029", "T030"]);
  assert.deepEqual(evaluationPrompts.slice(-evaluationPassages.length), evaluationPassages);
  const all = [...recordingPrompts, ...evaluationPrompts];
  assert.equal(new Set(all.map(prompt => prompt.id)).size, all.length);
  // The desktop training snapshot excludes T IDs.
  assert.ok(recordingPrompts.every(prompt => !/^T\d/i.test(prompt.id)));
  const normalize = text => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
  for (const prompt of [...longFormPrompts, ...professionalPassages, ...evaluationPassages]) {
    const words = prompt.text.trim().split(/\s+/).length;
    assert.ok(words >= 35 && words <= 52, prompt.id);
    assert.ok(prompt.direction && prompt.coverage, prompt.id);
    assert.equal(all.filter(other => normalize(other.text) === normalize(prompt.text)).length, 1, prompt.id);
  }
});

test("professional adds unique short delivery cues and manual passages to the existing quality plan", () => {
  const quality = promptsForLevel("quality");
  assert.deepEqual(promptsForLevel("professional"), [...quality, ...professionalPrompts]);
  assert.deepEqual(longPromptsForLevel("professional"), [...longFormPrompts, ...professionalPassages]);
  for (const plan of ["quick", "balanced", "quality"]) {
    assert.deepEqual(longPromptsForLevel(plan), longFormPrompts);
    assert.ok(promptsForLevel(plan).every(prompt => !prompt.id.startsWith("A")));
  }

  assert.deepEqual(professionalPrompts.map(prompt => prompt.id),
    Array.from({ length: 18 }, (_, index) => "A" + String(index + 1).padStart(3, "0")));
  assert.deepEqual(professionalPassages.map(prompt => prompt.id),
    Array.from({ length: 88 }, (_, index) => "B" + String(index + 1).padStart(3, "0")));
  assert.deepEqual(promoEvaluationPrompts.map(prompt => prompt.id),
    ["T031", "T032", "T033", "T034", "T035", "T036"]);

  const plan = [...promptsForLevel("professional"), ...longPromptsForLevel("professional")];
  const wordCount = plan.reduce((count, prompt) => count + (prompt.text.match(/[\p{L}]+(?:['’][\p{L}]+)*/gu)?.length ?? 0), 0);
  assert.ok(wordCount >= 5_400, "Enough text for 30 minutes even at 180 words per minute");

  for (const style of ["Excited", "Confident", "Curious", "Celebratory", "Inspired", "Anticipation"]) {
    assert.ok(professionalPrompts.filter(prompt => prompt.style === style).length >= 3, style);
    assert.ok(professionalPassages.filter(prompt => prompt.style === style).length >= 4, style);
    assert.ok(promoEvaluationPrompts.some(prompt => prompt.style === style), style);
  }
});
