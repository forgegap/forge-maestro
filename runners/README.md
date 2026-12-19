# Local training workers

MaestroAI starts `runner.py train|synthesize --request request.json` using uv. The runner provisions an isolated Python 3.12 environment and downloads the selected upstream source and model weights on first use. The app's data folder holds these caches and each job's voice files. The app can use an already populated cache offline. Recordings, training manifests and synthesized audio remain local.

The runner writes JSON Lines progress and terminal results to standard output alongside upstream logs. A training result includes a provider-specific model descriptor with absolute paths. Keep the descriptor and its files together in the model registry. A synthesis result points to a WAV in that synthesis job's folder.

| Engine | Weights | Training and playback |
| --- | --- | --- |
| Qwen3-TTS 0.6B | Apache-2.0 | The SFT trainer selects the available Torch device. MaestroAI loads the exported speaker checkpoint on CPU for preview. A one-step M5 Max smoke test exported a voice and played a 24 kHz WAV from its checkpoint. |
| GPT-SoVITS v2Pro | MIT | The worker prepares audio features and English phonemes, then trains and exports the acoustic and speech token checkpoints. CPU preview selects a 3–10 second recording matching the requested delivery when one is available. An M5 Max smoke test exported both checkpoints and played a 32 kHz WAV offline. |
| F5-TTS v1 Base | CC BY-NC 4.0 | The worker prepares the recorded English dataset and fine-tunes against a pinned checkpoint. CPU preview uses a recording of the selected delivery when one is available. An M5 Max smoke test fine-tuned and played a 24 kHz WAV. |
| Sesame CSM 1B | Apache-2.0 | Apple Silicon only. The worker trains and loads a local MLX adapter. First setup downloads the upstream Llama 3.2 text tokenizer and Mimi audio tokenizer. An M5 Max smoke test trained a 26 MB adapter and played a 24 kHz WAV offline. |

Qwen preview uses the trained voice's learned delivery. GPT-SoVITS, F5 and Sesame use recorded delivery as reference. The workers currently target the English recording script. Providers vary in their handling of uncommon names and homographs. Spell a pronunciation out in preview text when needed.

The smoke tests used short synthetic recordings and checked that each new checkpoint produced valid audio. Voice likeness, pronunciation accuracy, Windows runtime behavior and Linux serving memory remain separate validation tasks.

The runtime definitions are in `runtime.py` and the model revisions are in `engines.py`. For development against an existing environment set `MAESTRO_<ENGINE>_PYTHON`, `MAESTRO_<ENGINE>_SOURCE`, or `MAESTRO_<ENGINE>_BASE`. Engine keys are `QWEN`, `GPT_SOVITS`, `F5` and `CSM`.
