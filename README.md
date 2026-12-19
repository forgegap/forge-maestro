# ForgeMaestro

ForgeMaestro, part of ForgeGap, records, trains and plays back your own voice from a local desktop studio. It uses Mustro’s Glow design system and stores recordings, jobs and checkpoints on your computer.

## Install or build

Download a Mac Apple Silicon or Windows x64 package from the [private releases page](https://github.com/mustro-ai/forge-maestro/releases), or clone and build with Node.js 22 and pnpm 10.

```bash
git clone https://github.com/mustro-ai/forge-maestro.git
cd forge-maestro
pnpm install --frozen-lockfile
pnpm package:mac
```

Use `pnpm package:win` for a portable Windows x64 ZIP. The packages include a verified uv executable, which provisions Python and model dependencies on the first training run. Internet access is required for the initial runtime and model downloads. The Mac build uses ad hoc signing and is not notarized. The Windows build is unsigned. On Windows, extract the ZIP and launch `ForgeMaestro.exe`. For source development, install [uv](https://docs.astral.sh/uv/getting-started/installation/) and run `pnpm dev`. For an installed-app startup check from source, run `pnpm build` and `pnpm smoke`.

## Record and train

1. Choose personal or commercial use and compare the model cards. The cards estimate model setup and the time to a first test voice after recording. In the device check, choose **Prepare model** to download the runtime and model files while you record. Then name the voice project.
2. In Record, choose **Quick clone**, **Balanced** or **Best quality**. The plan sets your guided script and sample-duration target for the selected model. Changing plans keeps the takes you already saved. The scripts include several emotions and spoken reactions, with directions beside the line.
3. Choose **Record audio** for hands-free or manual recording. You can pause, go back, play a take or replace it. Choose **Import files** to add existing clips with their exact transcripts. ForgeMaestro decodes audio on your device. Use files up to 32 MB and 45 seconds each, or 30 seconds each for F5-TTS. The orb tracks accepted audio from both sources toward the plan's target.
4. After the last planned line, use **Finish session** or **Review recordings**. To reach the same screen early, choose **Finish recording**. The review lists the script, references and imported takes. Use **Check saved takes** for a recording score and listening points for low levels, clipping, estimated background noise and isolated clicks. **Check background sounds** downloads [YAMNet](https://developers.google.com/edge/mediapipe/solutions/audio/audio_classifier) on first use and runs the check locally. Possible sound labels are listening hints. ForgeMaestro keeps the original takes.
5. Open Training. Use **Record expressions** for short reactions, or add your own expression. Any takes recorded after a run begins are available to the next run. An epoch is one pass through your recordings. ForgeMaestro shows elapsed time, reported download progress and estimated remaining time when it has enough measurements. A failed or interrupted run retains its technical details and your original takes.
6. Open Voice library and select a checkpoint. Use the same audition sample across checkpoints to compare how they sound.

| Model | License | Training route |
| --- | --- | --- |
| Qwen3-TTS 0.6B Base | Apache 2.0 | Apple Silicon MPS, NVIDIA CUDA or CPU fallback |
| GPT-SoVITS v2Pro | MIT-tagged weights | CPU on Mac, NVIDIA CUDA or CPU on Windows |
| F5-TTS v1 Base | CC BY-NC 4.0 base weights | Personal projects only. CPU in ForgeMaestro |
| Sesame CSM-1B | Apache 2.0 base | Apple Silicon only, using MLX |

Start with Qwen on Apple Silicon. Record clean speech and compare the same held-out lines across candidate checkpoints before committing to one. See [runner notes](runners/README.md) for the pinned sources, device choices and verification status.

## Make a voice note

After training a voice, open **Home** and choose it from the voice orb. Type your note in the composer and generate audio. Play the result or save it to your computer. Generation and playback run locally.

## Audition and produce audio

- In **Voice profile**, edit a saved voice’s name and optional label/value pairs, such as **Accent / Chicago**. Try the conversation, narration, announcement and pronunciation samples to audition the voice.
- For one voice, paste a script or import a UTF-8 text or Markdown file. For multiple voices, open **Dialogue**, choose a saved voice for each turn and order the turns before generating. Export the result as WAV, MP3, M4A, FLAC, Ogg Vorbis, Opus, AIFF, WebM or AAC. The first export in a format other than WAV can download a local conversion runtime.
- Insert `[pause]` for a short silence. Import a laugh WAV in the voice’s profile and insert `[laughs]` to play that recording at the cue.
- GPT-SoVITS, F5 and Sesame can change delivery within a script. Use a cue for a saved reference, or open **Add a delivery** in the voice profile and import a 3 to 10 second reference WAV with its transcript. Give the reference a name you can insert as a cue. Qwen uses its learned delivery.
- For Qwen, choose **Language** when generating audio and enter the script in that language. The setting guides synthesis. The original training prompts are in English, and voice profile labels are independent of the synthesis language. Supply your own translation when needed.

For unusual names and words, record their natural pronunciation in the editable training prompts and try a phonetic spelling in playback if needed. Scripts support up to 20,000 characters.

## License

ForgeMaestro’s first-party code is available under the [Apache License 2.0](LICENSE) for personal and commercial use. The [third-party notices](THIRD_PARTY_NOTICES.md) cover components shipped with the app and point to terms for downloads. Models, weights and tokenizers retain their upstream terms. Qwen is the recommended starting point for commercial projects. [F5-TTS v1 Base’s pretrained weights](https://huggingface.co/SWivid/F5-TTS) are limited to noncommercial use.

## Storage and checks

Recordings and outputs are stored under the Electron app data directory, in `studio`. Fresh installations use `~/Library/Application Support/ForgeMaestro` on macOS and `%APPDATA%\ForgeMaestro` on Windows. If you already have a library in a `forge-maestro` or `MaestroAI` data folder, ForgeMaestro can open it in place so checkpoint paths still work. It prefers an existing `ForgeMaestro` library, then `forge-maestro`, then `MaestroAI`. Quit MaestroAI before opening ForgeMaestro for the first time. Open **Model files** in the library to locate a checkpoint. Back up its complete folder and retain the model’s license.

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
```

This repository tracks the build in [ForgeMaestro on Linear](https://linear.app/tobiak/project/forge-maestro-51bc915199cb). The packaged workflow and model licenses have separate checks because a successful app launch does not verify training on every operating system.
