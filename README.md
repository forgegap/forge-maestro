# ForgeMaestro

Record your voice, train a model on your computer and turn scripts into audio in your own voice. ForgeMaestro stores recordings, checkpoints and generated audio locally.

## Install or build

Download the Apple Silicon Mac or Windows x64 build from [Releases](https://github.com/mustro-ai/forge-maestro/releases). On Windows, extract the ZIP and open `ForgeMaestro.exe`. The Mac build uses an ad hoc signature. The Windows build is unsigned.

To build from source, use Node.js 22.12 or newer and pnpm 10.

```bash
git clone https://github.com/mustro-ai/forge-maestro.git
cd forge-maestro
pnpm install --frozen-lockfile
pnpm package:mac
```

Use `pnpm package:win` to build a portable Windows x64 ZIP. Packaged builds include uv. For development, install [uv](https://docs.astral.sh/uv/getting-started/installation/) and run `pnpm dev`.

The first model setup needs an internet connection to download the runtime and model files. Training and synthesis run on your computer.

## Record and train a voice

1. Create a voice project and choose a model for personal or commercial use. Select **Prepare model** in the device check to start the downloads.
2. In **Record**, choose **Quick clone**, **Balanced** or **Best quality**. Read the guided prompts or import audio with its exact transcript. You can listen back and redo takes. Imported clips can be up to 32 MB and 45 seconds each, or 30 seconds for F5-TTS.
3. Review your recordings before training. **Check saved takes** flags issues such as clipping and background noise. **Check background sounds** downloads [YAMNet](https://developers.google.com/edge/mediapipe/solutions/audio/audio_classifier) on first use, then runs locally.
4. In **Training**, choose the number of epochs and start training. An epoch is one pass through your training recordings. You can also record short expressions such as “Ahh” or “Whoa” for a later run.
5. Open the **Voice library** to try a sample or read your own script. Use the same sample when comparing checkpoints.

## Generate audio

- Use **Home** for a quick voice note, **Voice library** for a full script or **Dialogue** to assign different voices to speaker turns. Scripts support up to 20,000 characters.
- Open **Narration settings** to set the speed, adjust energy or add a minimum pause between sentences. Energy adjusts pitch and presence. GPT-SoVITS, F5-TTS and Sesame also support saved reference deliveries for a specific tone.
- Use `[pause]` for a break within a script. To use `[laughs]`, import a laugh WAV in the voice’s profile first.
- For Qwen, choose the script’s language under **Language**. For an unusual name or word, try a phonetic spelling or include it in your training recordings.
- Export as WAV, MP3, M4A, FLAC, Ogg Vorbis, Opus, AIFF, WebM or AAC. The first export in a format other than WAV can download a local converter.

## Models

| Model | Weight license | Training in ForgeMaestro |
| --- | --- | --- |
| Qwen3-TTS 0.6B Base | Apache 2.0 | Apple Silicon MPS, NVIDIA CUDA or CPU fallback |
| GPT-SoVITS v2Pro | MIT-tagged weights | CPU on Mac, NVIDIA CUDA or CPU on Windows |
| F5-TTS v1 Base | CC BY-NC 4.0 | CPU, personal projects only |
| Sesame CSM-1B | Apache 2.0 base | Apple Silicon with MLX |

Qwen is a good starting point on Apple Silicon. See the [runner notes](runners/README.md) for model sources, device support and verification details.

## Storage

ForgeMaestro saves your library in the `studio` folder inside its app data directory. New installations use `~/Library/Application Support/ForgeMaestro` on macOS or `%APPDATA%\ForgeMaestro` on Windows. Existing libraries in a `forge-maestro` or `MaestroAI` folder can open in place, preserving checkpoint paths. Quit the other app before opening an existing library in ForgeMaestro.

Use **Model files** in the voice library to locate a checkpoint. Back up the complete folder along with its model license.

## Development checks

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
```

## License

ForgeMaestro’s code is licensed under [Apache 2.0](LICENSE). Model weights and tokenizers have their own terms. See the [third-party notices](THIRD_PARTY_NOTICES.md) for shipped components and model licenses.
