import { readFile } from "node:fs/promises";
import ts from "typescript";

const dictionaryPath = process.argv[2];
if (!dictionaryPath) {
  console.error("Usage: node scripts/audit-english-coverage.mjs /path/to/cmudict.dict");
  process.exit(1);
}
const dictionary = new Map();
for (const line of (await readFile(dictionaryPath, "utf8")).split(/\r?\n/u)) {
  const [word, ...phones] = line.trim().split(/\s+/u);
  if (!word || word.startsWith("#") || word.startsWith(";;;") || /\(\d+\)$/u.test(word) || !phones.length) continue;
  const comment = phones.indexOf("#");
  dictionary.set(word.toLowerCase(), (comment < 0 ? phones : phones.slice(0, comment)).map(phone => phone.replace(/[012]$/u, "")));
}
const inventory = "AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH".split(" ");

const source = await readFile(new URL("../src/recording/corpus.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { promptsForLevel, longPromptsForLevel } = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

for (const level of ["quick", "balanced", "quality", "professional"]) {
  const script = level === "professional" ? [...promptsForLevel(level), ...longPromptsForLevel(level)] : promptsForLevel(level);
  const words = script.flatMap(({ text }) => text.toLowerCase().replace(/’/gu, "'").match(/[\p{L}]+(?:'[\p{L}]+)*/gu) ?? []);
  const counts = new Map(inventory.map(phone => [phone, 0]));
  const pairs = new Set();
  const missingWords = new Set();
  let lookupCount = 0;
  for (const word of words) {
    const phones = dictionary.get(word);
    if (!phones) { missingWords.add(word); continue; }
    lookupCount += 1;
    phones.forEach((phone, index) => {
      if (counts.has(phone)) counts.set(phone, counts.get(phone) + 1);
      if (index > 0) pairs.add(phones[index - 1] + " " + phone);
    });
  }
  const missingPhones = inventory.filter(phone => !counts.get(phone));
  console.log(JSON.stringify({
    level,
    prompts: script.length,
    wordTokens: words.length,
    estimatedMinutesAt150Wpm: +(words.length / 150).toFixed(1),
    estimatedMinutesAt180Wpm: +(words.length / 180).toFixed(1),
    dictionaryLookupRate: +(lookupCount / words.length * 100).toFixed(1),
    phonemes: inventory.length - missingPhones.length,
    missingPhones,
    distinctWithinWordPhonePairs: pairs.size,
    outOfDictionaryWords: Array.from(missingWords).sort(),
    leastFrequentPhones: Array.from(counts).sort((a, b) => a[1] - b[1]).slice(0, 5),
  }, null, 2));
}
