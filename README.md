<h1 align="center"><img src="docs/media/maestro.png" alt="ForgeMaestro" width="100%"></h1>

<p align="center"><strong>Fix a voiceover after you’ve packed up the mic.</strong><br>
ForgeMaestro turns text into speech in your voice, locally on Mac and Windows.</p>

<p align="center">
  <a href="https://github.com/forgegap/forge-maestro/releases/latest/download/ForgeMaestro-mac-arm64.dmg"><strong>Mac (Apple silicon)</strong></a> ·
  <a href="https://github.com/forgegap/forge-maestro/releases/latest/download/ForgeMaestro-mac-x64.dmg"><strong>Mac (Intel)</strong></a> ·
  <a href="https://github.com/forgegap/forge-maestro/releases/latest/download/ForgeMaestro-windows-x64.exe"><strong>Windows x64</strong></a>
</p>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/composer.png">
  <img src="docs/media/composer.gif" alt="In Home, change the ferry departure from six to seven, generate the new reading and play it back." width="100%">
</picture>

*Demo recorded in the desktop app with a sample project and simulated speech generation. [View a still image](docs/media/composer.png).*

## Try a one-word edit

Your travel film is ready. Then the ferry company changes its timetable.

```text
At dawn, the harbor belongs to the gulls.
[pause] The first ferry leaves at six.
```

Pick a [saved voice](#record-and-train-a-voice) in **Home** or **Voice library**. Paste the script and select **Generate audio**. Change *six* to *seven* and generate again. For suspense, move `[pause]` just before *seven* and regenerate.

Select **Save audio** to export the full reading. Recordings, checkpoints and generated audio stay on your computer.

No mic? [Use an MCP client](#connect-an-ai-client-through-mcp) to try six built-in English voices.

## Install or build

Mac users can drag ForgeMaestro from the DMG to Applications. On Windows, run the installer for your account or extract the [portable ZIP](https://github.com/forgegap/forge-maestro/releases/latest/download/ForgeMaestro-windows-x64.zip) and open `ForgeMaestro.exe`. [All releases](https://github.com/forgegap/forge-maestro/releases) · [ForgeGap](https://forgegap.ai/maestro)

Setup downloads the runtime and model. Training and synthesis run locally. Examples, background sound checks and non-WAV export may need separate downloads.

### Build from source

Use Node.js 22.12 or newer and pnpm 10. These commands build for Apple silicon.

```bash
git clone https://github.com/forgegap/forge-maestro.git
cd forge-maestro
pnpm install --frozen-lockfile
pnpm package:mac
```

On Intel Macs, finish with `pnpm package:mac:intel`. On Windows x64, use `pnpm package:win`. Installers and ZIPs in `release/` include uv and DeepFilterNet3. Local builds use ad hoc signing on Mac and remain unsigned on Windows. [Development setup](CONTRIBUTING.md)

## Record and train a voice

Use your own voice or recordings you have permission to use.

1. Choose personal or commercial use. Select **VoxCPM2** and run the device check. On compatible hardware, prepare the model, name your project and select **Open recording studio**.
2. In **Record**, choose **Quick clone**. Save a clean take of 3 to 10 seconds or import one with an exact transcript.
3. In **Training**, choose **Reference clone**, then **Clone voice**. Once it’s ready, select **Open voice** and try the [ferry script](#try-a-one-word-edit).

On Intel Macs, choose **Qwen3-TTS**. Record your takes, then select **Train model** in **Training**.

![Live waveform below a recording prompt.](docs/media/recording.png)

<details>
<summary>Improve a recording or train on longer reads</summary>

- Try **Balanced**, **Quality** or **Professional** (30 minutes of saved audio). **Long reads** covers connected speech and **Expressions** covers reactions. **Listening test** takes stay out of training.
- Import up to 32 MB per file. Clip limits are 45 seconds, or 30 for VoxCPM2 and F5-TTS.
- Prepare Kokoro 82M for pronunciation examples. Maestro generates and caches each example on first play.
- Maestro reduces background noise locally with DeepFilterNet3. Compare each original take with the enhanced version and keep your favorite. Run **Check saved takes** or, on supported devices, **Check background sounds**.
- For VoxCPM2, choose **Fine-tune (LoRA)** to train on saved takes. Other engines let you set epochs. Audition the result in **Voice library**. [Voice quality guide](docs/voice-quality.md)

</details>

## Generate audio

In **Dialogue**, give each speaker a voice and select **Generate dialogue**.

![Mara and Julian discuss the ferry schedule over two dialogue turns.](docs/media/dialogue.png)

For scripts up to 20,000 characters, open **Voice library**. Use **Narration settings** to adjust speed, energy (pitch and presence) and sentence pauses.

<details>
<summary>Delivery, pronunciation and export formats</summary>

- Give VoxCPM2 instructions like “Read softly, as if the passengers are still asleep.” VoxCPM2, GPT-SoVITS, F5-TTS and Sesame also support saved reference deliveries.
- To use `[laughs]`, import a laugh WAV in the voice profile. For unusual names, try phonetic spelling or include them in training. For Qwen, set **Language** to the script’s language.
- Save as WAV, MP3, M4A, FLAC, Ogg Vorbis, Opus, AIFF, WebM or AAC.

</details>

## Connect an AI client through MCP

Open **Integrations**, enable local MCP and choose **Install** for Codex, Claude Desktop, Claude Code CLI or Grok Build. Start a new session and keep ForgeMaestro open. The client receives voice names and generation results.

> List my ForgeMaestro voices. Use a built-in Kokoro voice to say “The first ferry leaves at seven.” Tell me where you saved the WAV.

<details>
<summary>Client setup and MCP tools</summary>

For the Claude Desktop Code tab, quit and reopen Claude Desktop, then start a local session. Claude Code CLI uses the profile in `CLAUDE_CONFIG_DIR` when set.

For manual setup, choose **Copy setup** or **Other MCP clients** for local stdio. In [Claude Desktop](https://code.claude.com/docs/en/desktop#mcp-servers-from-the-claude-desktop-chat-app), add `forge-maestro` under `mcpServers` in `~/Library/Application Support/Claude/claude_desktop_config.json` on Mac or `%APPDATA%\Claude\claude_desktop_config.json` on Windows.

| Tool | Result |
| --- | --- |
| `list_voices` | Built-in Kokoro 82M voices and saved voices |
| `generate_speech` | A job ID in the app’s local queue |
| `get_speech` | Job status and the local WAV path when ready |
| `cancel_speech` | Cancels a generation started through MCP |

Pass the job ID to the last two tools. Generation supports the voice’s languages, saved deliveries, narration settings and VoxCPM2 instructions.

</details>


## Models

| Model | Upstream weight license | ForgeMaestro support |
| --- | --- | --- |
| **VoxCPM2 2B** | [Apache 2.0](https://huggingface.co/openbmb/VoxCPM2) | Reference cloning, emotion instructions and LoRA fine-tuning on CUDA or experimental Apple silicon. |
| Qwen3-TTS 0.6B Base | [Apache 2.0](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base) | Apple silicon MPS, NVIDIA CUDA when available or CPU fallback for training. Multilingual synthesis. |
| GPT-SoVITS v2Pro | [MIT-tagged weights](https://huggingface.co/lj1995/GPT-SoVITS/tree/8f8857563c040d542de108a2c18b0425abd6c9c5) | English synthesis with a playback reference of 3 to 10 seconds. |
| F5-TTS v1 Base | [CC BY-NC 4.0](https://huggingface.co/SWivid/F5-TTS/tree/84e5a410d9cead4de2f847e7c9369a6440bdfaca/F5TTS_v1_Base) | Personal projects only. English synthesis with reference delivery. |
| Sesame CSM-1B | [Apache 2.0 base weights](https://huggingface.co/sesame/csm-1b) | English synthesis. Apple silicon only, using MLX. |

For **VoxCPM2 playback**, [OpenBMB recommends](https://openbmb.cn/en/blog/voxcpm2-deployment-fine-tuning-guide) at least 16 GB unified memory on Apple silicon or 8 GB NVIDIA VRAM. Maestro recommends 32 GB system memory. Apple silicon and CPU inference can be slow.

For **VoxCPM2 fine-tuning** on CUDA, Maestro recommends 24 GB VRAM and 64 GB RAM. Experimental Apple silicon training requires 64 GB unified memory.

Intel Macs run Qwen on the CPU and support **Check saved takes**. See [runner notes](runners/README.md) for tested configurations and separate licenses, including Sesame’s tokenizers. Check upstream terms and recording rights before commercial use or redistribution.

## Storage

New libraries live in `~/Library/Application Support/ForgeMaestro/studio` on macOS or `%APPDATA%\ForgeMaestro\studio` on Windows. Quit the other app before opening older `forge-maestro` or `MaestroAI` libraries in place to preserve checkpoint paths.

Use **Model files** in the voice library to locate a checkpoint. Back up the complete folder along with its model license.

## Contribute

See [Contributing](CONTRIBUTING.md) for setup, checks and bug reports or [Security](SECURITY.md) to report a vulnerability.

## License

ForgeMaestro’s code is licensed under [Apache 2.0](LICENSE). Model weights and tokenizers have their own terms. See the [third-party notices](THIRD_PARTY_NOTICES.md) for shipped components and model licenses.
