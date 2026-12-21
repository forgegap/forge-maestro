# Voice quality

## Professional recording

Professional targets 30 minutes of saved training audio across 260 prompts. It extends Quality with 18 short delivery cues and 88 long reads, including Excited, Confident, Curious, Celebratory, Inspired and Anticipation. ElevenLabs recommends 30–180 minutes for professional cloning, with more data for higher fidelity. [ElevenLabs guidance](https://elevenlabs.io/docs/eleven-creative/voices/voice-cloning/professional-voice-cloning)

Record with consistent microphone placement. Follow the delivery cues in your own voice, preserve natural changes in pitch and pace and use exact transcripts. Review takes for clipping, noise and incomplete readings before training. Save a clean 3–10 second reference for GPT-SoVITS.

## Background noise removal

Maestro uses [DeepFilterNet3](https://github.com/Rikorose/DeepFilterNet) on your computer to reduce noise in recorded and imported takes. The original is retained. Listen to both versions and select the one that best preserves your voice for cloning or fine-tuning. Re-record takes with clipping, heavy distortion or competing speech if enhancement cannot recover clear speech.

## English coverage

The [pinned CMUdict](https://github.com/cmusphinx/cmudict/tree/74790861f652b15e4ac49015a90074ad62a27690) audit counts standard English phonemes and adjacent phoneme pairs within words, ignoring stress. Professional includes both short prompts and long reads.

| Plan | Prompts | Phonemes | Within-word pairs |
| --- | ---: | ---: | ---: |
| Quick clone (short) | 22 | 37/39 | 245 |
| Balanced (short) | 78 | 39/39 | 417 |
| Quality (short) | 136 | 39/39 | 477 |
| Professional | 260 | 39/39 | 641 |

CMUdict recognized 99.8% of Professional's 6,140 word tokens. Regional pronunciations, prosody and other languages require listening tests.

```sh
curl -fsSL https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/cmudict.dict -o /tmp/maestro-cmudict.dict
node scripts/audit-english-coverage.mjs /tmp/maestro-cmudict.dict
```

## Compare checkpoints

Keep the held-out prompts T001–T036 and any matching human reference takes out of training imports. Use the **Listening test** recordings and **Voice library** samples to compare Quality against Quality plus Professional using the same engine, reference, training and generation settings.

Listen blind against the speaker's own read for identity, natural expression, rhythm, pronunciation, missing words and audible joins. Measure the voiced F0 10th–90th percentile span in semitones when comparing pitch variation. Retain the stronger checkpoint.

## Expressive voice generation

GPT-SoVITS, F5-TTS and Sesame support recorded delivery references. Maestro's Qwen3-TTS 0.6B playback disables natural-language emotion instructions. [Qwen generation implementation](https://github.com/QwenLM/Qwen3-TTS/blob/main/qwen_tts/inference/qwen3_tts_model.py)

VoxCPM2 supports reference cloning and natural-language emotion instructions. Record a clean 5–10 second reference and try an instruction such as "Excited product announcement, lively pitch, clear emphasis and an upbeat pace." Use the Professional plan for LoRA fine-tuning. OpenBMB recommends 16 GB Apple Silicon memory or 8 GB NVIDIA VRAM for inference and estimates 20 GB CUDA VRAM for LoRA training. Maestro also offers experimental LoRA on Apple Silicon with at least 64 GB unified memory. [Deployment guide](https://openbmb.cn/en/blog/voxcpm2-deployment-fine-tuning-guide), [fine-tuning guide](https://voxcpm.readthedocs.io/en/latest/finetuning/finetune.html)

Earlier research using an 8-bit and 4-bit local VoxCPM2 runtime on a 128 GB M5 Max measured 11.50 GiB peak process memory at 8-bit and 12.28 GiB at 4-bit. All four samples matched the script through on-device speech recognition. Excited readings had higher median pitch and faster pacing, with a narrower pitch span. In Maestro’s Torch runner, the same synthetic script produced 4.64 seconds of neutral speech and 4.00 seconds with an excited instruction. Median pitch rose from 180.5 to 185.8 Hz and pitch span decreased from 9.3 to 8.2 semitones. Use held-out listening tests to assess natural expression and identity with your own voice.
