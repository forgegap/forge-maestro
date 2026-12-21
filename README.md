# ForgeMaestro

ForgeMaestro is a desktop studio for training and using your own text-to-speech voice. Record guided takes or import audio, train with an open-weight model and turn scripts into speech. Your recordings, checkpoints and generated audio stay on your computer.

## Install or build

- [Download for Mac (Apple Silicon)](https://github.com/forgegap/forge-maestro/releases/latest/download/ForgeMaestro-mac-arm64.dmg). Open the DMG and drag ForgeMaestro to Applications.
- [Download for Windows (x64)](https://github.com/forgegap/forge-maestro/releases/latest/download/ForgeMaestro-windows-x64.exe). Run the installer to install ForgeMaestro for your Windows account. For the portable version, download the Windows ZIP from [Releases](https://github.com/forgegap/forge-maestro/releases), extract it and open `ForgeMaestro.exe`.

You can also find the downloads on the [ForgeGap product page](https://forgegap.ai/maestro).

### Build from source

Use Node.js 22.12 or newer and pnpm 10. On an Apple Silicon Mac, run:

```bash
git clone https://github.com/forgegap/forge-maestro.git
cd forge-maestro
pnpm install --frozen-lockfile
pnpm package:mac
```

On an Intel Mac, use `pnpm package:mac:intel` to build a DMG and ZIP. On Windows x64, use `pnpm package:win` to build the per-user setup EXE and portable ZIP. The packages are written to `release/` and bundle uv and DeepFilterNet3. Local Mac builds are ad hoc signed and local Windows builds are unsigned. See [Contributing](CONTRIBUTING.md) for a development setup.

The first model setup needs an internet connection to download its runtime and model files. Once those files are available, training and synthesis run locally. The optional recording examples, background sound check and non-WAV export can need separate first-use downloads.

## Record and train a voice

1. Create a voice project. VoxCPM2 is recommended on compatible hardware. Run the device check and prepare your chosen model in **Training**.
2. In **Record**, choose **Quick clone**, **Balanced**, **Quality** or **Professional** (30 minutes of saved audio). Read guided prompts or import audio with exact transcripts. Source files can be up to 32 MB and clips up to 45 seconds (30 for VoxCPM2 and F5-TTS).
3. Optionally prepare Kokoro 82M in setup or recording to hear pronunciation examples generated and cached on first play. **Long reads** covers connected speech and **Expressions** covers vocal reactions. **Listening test** takes are excluded from training.
4. Maestro reduces background noise locally with DeepFilterNet3 after each take. Listen to the original and enhanced versions and choose which to use. Review recordings using **Check saved takes** and, on supported devices, **Check background sounds**.
5. For VoxCPM2, choose reference cloning or LoRA fine-tuning in **Training**. For other engines, choose epochs. Audition your voice in **Voice library**. [Voice quality guide](docs/voice-quality.md)

Train only on your own voice or recordings you have permission to use.

## Generate audio

- Use **Home** for a quick voice note, **Voice library** for a full script or **Dialogue** to assign different voices to speaker turns. Scripts support up to 20,000 characters.
- Open **Narration settings** to set the speed, adjust energy or add a minimum pause between sentences. Energy adjusts pitch and presence. VoxCPM2 accepts emotion and delivery instructions in natural language. VoxCPM2, GPT-SoVITS, F5-TTS and Sesame support saved reference deliveries.
- Use `[pause]` for a break within a script. To use `[laughs]`, import a laugh WAV in the voice’s profile first.
- For Qwen, choose the script’s language under **Language**. For an unusual name or word, try a phonetic spelling or include it in your training recordings.
- Export as WAV, MP3, M4A, FLAC, Ogg Vorbis, Opus, AIFF, WebM or AAC. The first export in a format other than WAV can download a local converter.


## Connect an AI client through MCP

In ForgeMaestro, open **Integrations** and enable local MCP. Select **Install** for Codex, Claude Desktop, Claude Code CLI or Grok Build.

- For the **Claude Desktop** Code tab, quit and reopen Claude Desktop after installing, then start a local session. For manual setup, select **Copy setup** and add the `forge-maestro` entry under `mcpServers` in `claude_desktop_config.json`. On Mac, the file is at `~/Library/Application Support/Claude/claude_desktop_config.json`. On Windows, it is at `%APPDATA%\Claude\claude_desktop_config.json`. [Claude Desktop configuration guide](https://code.claude.com/docs/en/desktop#mcp-servers-from-the-claude-desktop-chat-app)
- For **Claude Code CLI**, start a new session in your terminal after installing. The CLI uses the profile selected by `CLAUDE_CONFIG_DIR` when that variable is set.

For Codex and Grok Build, start a new session after installing. You can also select **Copy setup** to configure an entry manually or choose **Other MCP clients** for a generic local stdio configuration.

Keep ForgeMaestro open while generating. The client can call `list_voices` to choose a built-in Kokoro 82M voice or a saved voice, `generate_speech` to submit a script and `get_speech` with the returned job ID to get status and the local WAV path. Use `cancel_speech` with the same job ID to cancel a generation started through MCP. Generation shares the app’s local queue and supports the voice’s languages, saved deliveries, narration settings and VoxCPM2 instructions. The MCP connection shares voice names and generation outputs with the client. ForgeMaestro handles synthesis on your computer.

## Models

| Model | Upstream weight license | ForgeMaestro support |
| --- | --- | --- |
| **VoxCPM2 2B** | [Apache 2.0](https://huggingface.co/openbmb/VoxCPM2) | Reference cloning, emotion instructions and LoRA fine-tuning on CUDA or experimental Apple Silicon. |
| Qwen3-TTS 0.6B Base | [Apache 2.0](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base) | Apple Silicon MPS, NVIDIA CUDA when available or CPU fallback for training. Multilingual synthesis. |
| GPT-SoVITS v2Pro | [MIT-tagged weights](https://huggingface.co/lj1995/GPT-SoVITS/tree/8f8857563c040d542de108a2c18b0425abd6c9c5) | English synthesis with a 3–10 second playback reference. |
| F5-TTS v1 Base | [CC BY-NC 4.0](https://huggingface.co/SWivid/F5-TTS/tree/84e5a410d9cead4de2f847e7c9369a6440bdfaca/F5TTS_v1_Base) | Personal projects only. English synthesis with reference delivery. |
| Sesame CSM-1B | [Apache 2.0 base weights](https://huggingface.co/sesame/csm-1b) | English synthesis. Apple Silicon only, using MLX. |

VoxCPM2 is a demanding model. OpenBMB recommends at least 16 GB of unified memory on Apple Silicon or 8 GB of NVIDIA VRAM for inference. Maestro recommends 32 GB of memory for playback headroom. Apple Silicon and CPU inference can be slow. For CUDA LoRA fine-tuning, Maestro recommends 24 GB of VRAM and 64 GB of system memory. Experimental Apple Silicon fine-tuning requires at least 64 GB of unified memory. [Upstream deployment and fine-tuning guide](https://openbmb.cn/en/blog/voxcpm2-deployment-fine-tuning-guide)

The Intel Mac build uses Qwen on the CPU. It supports the basic **Check saved takes** tool for recording quality. Check the [runner notes](runners/README.md) for current verification and the licenses of companion files, including Sesame’s separately licensed text and audio tokenizers. Before using a voice commercially or redistributing model files, check the upstream terms and confirm you have the rights to the source recordings.

## Storage

ForgeMaestro saves your library in the `studio` folder inside its app data directory. New installations use `~/Library/Application Support/ForgeMaestro` on macOS or `%APPDATA%\ForgeMaestro` on Windows. Existing libraries in a `forge-maestro` or `MaestroAI` folder can open in place, preserving checkpoint paths. Quit the other app before opening an existing library in ForgeMaestro.

Use **Model files** in the voice library to locate a checkpoint. Back up the complete folder along with its model license.

## Contribute

See [Contributing](CONTRIBUTING.md) for setup, checks and bug reports or [Security](SECURITY.md) to report a vulnerability.

## License

ForgeMaestro’s code is licensed under [Apache 2.0](LICENSE). Model weights and tokenizers have their own terms. See the [third-party notices](THIRD_PARTY_NOTICES.md) for shipped components and model licenses.
