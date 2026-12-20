# Local training workers

ForgeMaestro starts `runner.py prepare|train|synthesize|compose --request request.json` using uv. The runner provisions an isolated Python 3.12 environment (Python 3.11 for VoxCPM2) and downloads the selected upstream source and model weights the first time they are needed. The app's data folder holds these caches and each job's voice files. The app can use an already populated cache offline. Recordings, training manifests and synthesized audio remain local.

On Intel Macs, Qwen3-TTS uses the CPU. ForgeMaestro uses a checksum-pinned [Pixi](https://github.com/prefix-dev/pixi) download and conda-forge to prepare the compatible Torch environment inside its app data folder. The first setup downloads the Intel Python runtime and the Qwen model files. Training time depends on the processor and the recording length.

The runner writes JSON Lines progress and terminal results to standard output alongside upstream logs. A training result includes a provider-specific model descriptor with absolute paths. Keep the descriptor and its files together in the model registry. A synthesis result points to a WAV in that synthesis job's folder.

Preparation accepts `engine`, `dataDir` and `workDir`. It fetches the same runtime, trainer and base files training uses. It also prepares the English pronunciation data for GPT-SoVITS, the Vocos decoder for F5-TTS and the text and speech tokenizers for Sesame. It reports completion with `{"type":"result","prepared":true}`. You can prepare a model without providing any recordings or running training.

| Engine | Weights | Training and playback |
| --- | --- | --- |
| VoxCPM2 2B | Apache-2.0 | Reference cloning and emotion instructions on Apple Silicon MPS, NVIDIA CUDA or CPU fallback. LoRA fine-tuning supports NVIDIA CUDA with at least 20 GB VRAM and experimental Apple Silicon with at least 64 GB of unified memory. |
| Qwen3-TTS 0.6B | Apache-2.0 | The SFT trainer selects the available Torch device. MaestroAI loads the exported speaker checkpoint on CPU for preview. The worker converts input to mono 24 kHz PCM for the codec and speaker encoder. An M5 Max smoke test provisioned from an empty cache and trained using mixed 48 kHz and 24 kHz recordings. |
| GPT-SoVITS v2Pro | MIT | The worker prepares audio features and English phonemes, then trains and exports the acoustic and speech token checkpoints. CPU preview selects a 3–10 second recording matching the requested delivery when one is available. An M5 Max smoke test exported both checkpoints and played a 32 kHz WAV offline. |
| F5-TTS v1 Base | CC BY-NC 4.0 | The worker prepares the recorded English dataset and fine-tunes against a pinned checkpoint. CPU preview uses a recording of the selected delivery when one is available. An M5 Max smoke test fine-tuned and played a 24 kHz WAV. |
| Sesame CSM 1B | Apache-2.0 | Apple Silicon only. The worker trains and loads a local MLX adapter. First setup downloads the Llama 3.2 text tokenizer and Mimi audio tokenizer listed below. An M5 Max smoke test trained a 26 MB adapter and played a 24 kHz WAV offline. |

VoxCPM2 saves local reference recordings in clone mode and adds a LoRA adapter when fine-tuned. Its 48 kHz synthesis accepts natural-language delivery instructions and detects the script's language. LoRA training uses 16 kHz audio and a mixture of reference-conditioned and unconditioned samples. VoxCPM2 is pinned to [weights](https://huggingface.co/openbmb/VoxCPM2/tree/7936080b41163874f38610f46f438e2c0757f9fd) and [source 2.0.3](https://github.com/OpenBMB/VoxCPM/tree/19b6bf7590025418821a86dcb817504e0ad7e5df). An M5 Max (128 GB) smoke test provisioned the runtime and weights from an empty cache, cloned a synthetic voice and generated two 48 kHz samples. The worker peaked at approximately 12.8 GB physical memory and took 247 and 122 seconds respectively to produce 4–5 seconds of speech. A one-step synthetic LoRA probe on the M5 Max completed in 583 seconds, exported a 69 MiB adapter with finite updated weights and peaked at 14.3 GB physical memory. Professional-length training and CUDA hardware validation remain outstanding.

Qwen preview uses the trained voice's learned delivery. GPT-SoVITS, F5 and Sesame use recorded delivery as reference. The training script and the shipped GPT-SoVITS, F5 and Sesame synthesis integrations target English. Qwen synthesis accepts Auto, Chinese, English, Japanese, Korean, German, French, Russian, Portuguese, Spanish and Italian using its upstream language controls. Synthesis defaults to English when no language is supplied. The language selection requests how to pronounce the supplied text. Providers vary in their handling of unusual names and homographs. Spell a pronunciation out in preview text when needed.

Qwen loads the speech tokenizer from the same [Qwen 0.6B Base revision](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base/tree/5d83992436eae1d760afd27aff78a71d676296fc) as its model. F5 uses the vocabulary in the [F5 v1 Base revision](https://huggingface.co/SWivid/F5-TTS/tree/84e5a410d9cead4de2f847e7c9369a6440bdfaca/F5TTS_v1_Base). Sesame's MLX implementation fetches its [Llama 3.2 tokenizer from Unsloth](https://huggingface.co/unsloth/Llama-3.2-1B) and the [Mimi tokenizer from Kyutai](https://huggingface.co/kyutai/moshiko-pytorch-bf16). Both tokenizer repositories have public downloads and their own license terms.

The smoke tests used short synthetic recordings and checked that each new checkpoint produced valid audio. Voice likeness, pronunciation accuracy, Windows runtime behavior and Linux serving memory remain separate validation tasks.

The runtime definitions are in `runtime.py` and the model revisions are in `engines.py`. For development against an existing environment set `MAESTRO_<ENGINE>_PYTHON`, `MAESTRO_<ENGINE>_SOURCE`, or `MAESTRO_<ENGINE>_BASE`. Engine keys are `VOXCPM2`, `QWEN`, `GPT_SOVITS`, `F5` and `CSM`.

Synthesis accepts scripts of up to 20,000 characters. The worker loads the selected voice once, generates bounded passages in order and reports the current part. It writes each passage into a single WAV with short pauses between parts. The desktop app can save the WAV directly or use its local FFmpeg runtime to export MP3, M4A, FLAC, Ogg Vorbis, Opus, AIFF, WebM or AAC. The conversion runtime downloads on first use. Text and audio stay local.

Composition accepts up to 200 ordered parts and 20,000 spoken characters. Each speech part uses the selected registered voice and can specify its provider's supported language or reference delivery. A pause contributes 400 ms of silence. An effect uses a recorded WAV snapshot from the composition job. The worker joins all parts in a mono 24 kHz PCM WAV and reports progress as each part completes. Script parsing and model eligibility are handled by the desktop app before the worker runs.


## Preload Kokoro narration

ForgeMaestro offers six built-in Kokoro 82M English voices through MCP. It prepares their isolated ONNX runtime and verifies both model files on the first request. The ONNX model and voice vectors total about 354 MB. After setup, synthesis works offline.

To prepare before the first request, run `uv run --no-project --python 3.12 python runners/runner.py prepare --request /absolute/path/to/request.json` from the repository. Use your ForgeMaestro Studio engine-data directory for `dataDir` and a private temporary directory for `workDir`.

```json
{"engine":"kokoro","dataDir":"/absolute/path/to/studio/engine-data","workDir":"/absolute/path/to/private/prepare"}
```

To build an installer with the weights included, run `python3 runners/kokoro_assets.py --archive build/runtime/kokoro.zip` before packaging. Add `--seed /path/to/verified/model/files` to copy existing weights after their size and checksum are verified. ForgeMaestro copies them to its application cache when needed. An installer still needs to provision the Python packages on the first use. [Kokoro model and voice release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1)
