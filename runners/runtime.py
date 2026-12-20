"""Provision pinned training environments and public model assets in app storage."""

from __future__ import annotations

import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any
import urllib.request
import zipfile

from intel_runtime import is_intel_mac, qwen_runtime_for
from kokoro_assets import PRESET_VOICES
from narration import narration_settings


MAX_SCRIPT_LENGTH = 20_000
QWEN_LANGUAGES = (
    "Auto", "Chinese", "English", "Japanese", "Korean", "German",
    "French", "Russian", "Portuguese", "Spanish", "Italian",
)


PLANS = {
    "voxcpm2": {
        "source": ("OpenBMB", "VoxCPM", "19b6bf7590025418821a86dcb817504e0ad7e5df"),
        "packages": [
            "torch==2.8.0", "torchaudio==2.8.0", "transformers==4.57.1",
            "datasets==3.6.0", "librosa==0.11.0", "soundfile==0.13.1",
            "einops", "pydantic", "tqdm", "huggingface-hub", "safetensors",
            "sentencepiece", "argbind", "tensorboardX", "matplotlib", "PyYAML",
        ],
    },
    "kokoro": {"packages": ["kokoro-onnx==0.6.1", "soundfile==0.13.1"]},
    "qwen": {
        "source": ("shisaq", "qwen3-tts-console", "8ff0d62ab6fd3be3228c6f389b447316db3073c8"),
        "packages": ["qwen-tts==0.1.1", "torch==2.16.0", "torchaudio==2.11.1"],
    },
    "gpt-sovits": {
        "source": ("bilibili", "GPT-SoVITS", "6d51ffceafbf240145619af4c92408a6e54b7924"),
        "packages": [
            "torch==2.8.0", "torchaudio==2.8.0", "transformers==4.57.1", "numpy<2",
            "scipy", "librosa==0.10.2", "pytorch-lightning>=2.4", "torchmetrics<=1.5",
            "ffmpeg-python", "tqdm", "cn2an", "pypinyin", "pyopenjtalk", "g2p_en",
            "sentencepiece", "peft<0.18", "PyYAML", "chardet", "psutil", "jieba_fast", "jieba",
            "split-lang", "fast_langdetect>=0.3.1", "wordsegment", "rotary_embedding_torch",
            "ToJyutping", "g2pk2", "ko_pron", "opencc-python-reimplemented", "python_mecab_ko; sys_platform != 'win32'",
            "x_transformers", "resampy", "onnxruntime", "soundfile", "matplotlib", "tensorboard",
            "pandas", "gradio<5", "imageio-ffmpeg",
        ],
    },
    "f5": {
        "source": ("SWivid", "F5-TTS", "51d0a029e9d36bdc5a06433a5a0f9cf64e734870"),
        "packages": ["torch==2.8.0", "torchaudio==2.8.0", "imageio-ffmpeg"],
        "editable": True,
    },
    "csm": {
        "source": ("senstella", "csm-mlx", "4e469001b2f881e588d267e27ad8a5fafd815b67"),
        "packages": [
            "mlx==0.24.2", "mlx-lm==0.22.3", "moshi-mlx==0.2.6",
            "transformers==4.49.0", "typer==0.15.4", "click==8.1.8", "soundfile",
        ],
        "editable": True,
    },
}


def output(kind: str, **values: Any) -> None:
    print(json.dumps({"type": kind, **values}, ensure_ascii=True), flush=True)


def progress(stage: str, value: float | None = None) -> None:
    output("progress", stage=stage, progress=value)


def validate_directories(request: dict) -> None:
    for name in ("dataDir", "workDir"):
        if not isinstance(request.get(name), str) or not Path(request[name]).is_absolute():
            raise ValueError(f"{name} must be an absolute path.")
        request[name] = str(Path(request[name]).resolve())


def validate_voxcpm_model(model, storage):
    def local_file(value, directory=False):
        if not isinstance(value, str) or not Path(value).is_absolute():
            raise ValueError("The VoxCPM2 voice has an invalid local path.")
        path = Path(value).resolve()
        if path == storage or not path.is_relative_to(storage) or not (path.is_dir() if directory else path.is_file()):
            raise ValueError("The VoxCPM2 voice has a missing file or a path outside its storage.")
        return path

    mode = model.get("trainingMode")
    if mode not in ("clone", "finetune"):
        raise ValueError("Choose a valid VoxCPM2 voice.")
    references = model.get("references")
    if not isinstance(references, dict) or not references:
        raise ValueError("Choose a VoxCPM2 voice with saved references.")
    for reference in references.values():
        if not isinstance(reference, dict) or not isinstance(reference.get("text"), str):
            raise ValueError("The VoxCPM2 voice has an invalid reference recording.")
        local_file(reference.get("path"))
    if mode == "finetune":
        adapter = local_file(model.get("adapter"), directory=True)
        for name in ("lora_weights.safetensors", "lora_config.json"):
            file = local_file(str(adapter / name))
            if file.parent != adapter or not file.stat().st_size:
                raise ValueError("The VoxCPM2 voice has an invalid adapter file.")
    elif "adapter" in model:
        raise ValueError("A reference-only VoxCPM2 voice has no adapter.")


def validate(request: Any, action: str) -> dict:
    if not isinstance(request, dict) or not isinstance(request.get("engine"), str) or request["engine"] not in PLANS:
        raise ValueError("Select a supported model.")
    validate_directories(request)
    if action == "train":
        if request["engine"] == "kokoro":
            raise ValueError("Kokoro presets are ready-made voices and do not support training.")
        if not isinstance(request.get("speakerName"), str) or not request["speakerName"].strip():
            raise ValueError("Enter a speaker name.")
        mode = request.get("trainingMode", "clone" if request["engine"] == "voxcpm2" else "finetune")
        if mode not in ("clone", "finetune") or (mode == "clone" and request["engine"] != "voxcpm2"):
            raise ValueError("Choose a supported training mode.")
        epochs = request.get("epochs")
        if mode == "finetune" and (not isinstance(epochs, int) or isinstance(epochs, bool) or not 1 <= epochs <= 100):
            raise ValueError("Choose between 1 and 100 training epochs.")
        if not isinstance(request.get("clips"), list) or not request["clips"]:
            raise ValueError("Record at least one clip before training.")
        if request["engine"] == "gpt-sovits" and len(request["clips"]) < 2:
            raise ValueError("GPT-SoVITS needs at least two usable recordings.")
        for clip in request["clips"]:
            if not isinstance(clip, dict) or not isinstance(clip.get("text"), str) or not clip["text"].strip():
                raise ValueError("Every clip needs a transcript.")
            if not isinstance(clip.get("path"), str) or not Path(clip["path"]).is_file():
                raise ValueError("A recording file is missing.")
    elif action == "synthesize":
        if not isinstance(request.get("text"), str) or not request["text"].strip():
            raise ValueError("Enter text to synthesize.")
        if len(request["text"]) > MAX_SCRIPT_LENGTH or "\0" in request["text"]:
            raise ValueError(f"Enter a script of up to {MAX_SCRIPT_LENGTH:,} characters.")
        if not isinstance(request.get("model"), dict):
            raise ValueError("Choose a voice.")
        if request["engine"] == "kokoro":
            voice = request["model"].get("voice")
            if not isinstance(voice, str) or voice not in PRESET_VOICES:
                raise ValueError("Choose a supported Kokoro voice.")
        if request["engine"] == "voxcpm2":
            validate_voxcpm_model(request["model"], Path(request["dataDir"]).parent)
        narration_settings(request.get("narration", {}))
        style = request.get("style")
        if style is not None and (not isinstance(style, str) or len(style) > 120 or "\0" in style):
            raise ValueError("Choose a valid reference style.")
        instruction = request.get("instruction")
        if instruction is not None and (
            request["engine"] != "voxcpm2" or not isinstance(instruction, str)
            or len(instruction) > 500 or "\0" in instruction
        ):
            raise ValueError("Enter a valid VoxCPM2 delivery instruction (up to 500 characters).")
        language = request.get("language", "English")
        if request["engine"] == "qwen":
            if language not in QWEN_LANGUAGES:
                raise ValueError("Choose a supported Qwen synthesis language.")
        elif request["engine"] == "voxcpm2":
            if language not in ("Auto", "English"):
                raise ValueError("VoxCPM2 automatically detects the synthesis language.")
        elif language != "English":
            raise ValueError("Select English for this voice provider.")
    return request


def roots(request: dict) -> tuple[Path, Path]:
    cache = Path(request["dataDir"]) / "runtimes" / request["engine"]
    work = Path(request["workDir"])
    cache.mkdir(parents=True, exist_ok=True)
    work.mkdir(parents=True, exist_ok=True)
    return cache, work


def source_for(request: dict) -> Path:
    cache, _ = roots(request)
    owner, repo, commit = PLANS[request["engine"]]["source"]
    override = os.environ.get(f"MAESTRO_{env_key(request)}_SOURCE")
    if override:
        source = Path(override).resolve()
        if not source.is_dir():
            raise FileNotFoundError(f"Model source folder is missing: {source}")
        return source
    source = cache / f"source-{commit[:10]}"
    if source.is_dir():
        return source
    progress("Downloading model training code")
    url = f"https://codeload.github.com/{owner}/{repo}/zip/{commit}"
    with tempfile.TemporaryDirectory(dir=cache) as temp:
        archive = Path(temp) / "source.zip"
        with urllib.request.urlopen(url, timeout=90) as response, archive.open("wb") as file:
            shutil.copyfileobj(response, file)
        with zipfile.ZipFile(archive) as bundle:
            top = repo + "-" + commit
            for member in bundle.infolist():
                path = Path(member.filename)
                if path.is_absolute() or ".." in path.parts or path.parts[0] != top:
                    raise ValueError("The training code archive contains an unexpected path.")
            bundle.extractall(temp)
        if not source.exists():
            try:
                (Path(temp) / top).replace(source)
            except OSError:
                if not source.is_dir():
                    raise
    return source


def env_key(request: dict) -> str:
    return request["engine"].replace("-", "_").upper()


def runtime_for(request: dict) -> Path:
    engine = request["engine"]
    if engine == "csm" and (sys.platform != "darwin" or platform.machine() != "arm64"):
        raise RuntimeError("Sesame CSM training and playback require an Apple Silicon Mac.")
    intel_mac = is_intel_mac()
    if intel_mac and engine not in {"qwen", "kokoro"}:
        raise RuntimeError("Choose Qwen3-TTS for voice training and playback on Intel Macs.")
    cache, _ = roots(request)
    override = os.environ.get(f"MAESTRO_{env_key(request)}_PYTHON")
    if override:
        return Path(override)
    source = source_for(request) if engine != "kokoro" else None
    if intel_mac and engine == "qwen":
        uv = os.environ.get("MAESTRO_UV") or shutil.which("uv")
        if not uv:
            raise RuntimeError("Install uv or reopen ForgeMaestro with its bundled runtime enabled.")
        return qwen_runtime_for(cache, uv, launch, progress)
    # VoxCPM's upstream training guide recommends Python 3.10 or 3.11.
    python_version = "3.11" if engine == "voxcpm2" else "3.12"
    env = cache / ("python311-v1" if engine == "voxcpm2" else "python312-v1")
    python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    marker = env / ".maestro-ready"
    if python.is_file() and marker.is_file():
        return python
    uv = os.environ.get("MAESTRO_UV") or shutil.which("uv")
    if not uv:
        raise RuntimeError("Install uv or reopen ForgeMaestro with its bundled runtime enabled.")
    progress("Preparing the local Python runtime")
    launch([uv, "venv", "--allow-existing", "--python", python_version, str(env)], env={"UV_CACHE_DIR": str(cache / "uv-cache")})
    packages = list(PLANS[engine]["packages"])
    if engine == "voxcpm2" and sys.platform in ("win32", "linux"):
        # Official CUDA wheels retain a CPU fallback on machines without an NVIDIA GPU.
        # Install them separately so other packages resolve against PyPI, as usual.
        launch(
            [uv, "pip", "install", "--python", str(python), "--index-url",
             "https://download.pytorch.org/whl/cu128", *packages[:2]],
            env={"UV_CACHE_DIR": str(cache / "uv-cache")},
        )
        packages = packages[2:]
    if PLANS[engine].get("editable"):
        packages += ["-e", str(source) + ("[cli]" if engine == "csm" else "")]
    launch(
        [uv, "pip", "install", "--python", str(python), *packages],
        env={"UV_CACHE_DIR": str(cache / "uv-cache")},
    )
    marker.touch()
    return python


def launch(args, *, cwd=None, env=None, log_progress=None, report_worker=False, consume=None):
    """Stream stdout and preserve useful failures while leaving termination to the desktop job group."""
    code_lines = []
    child = subprocess.Popen(
        [str(arg) for arg in args],
        cwd=cwd,
        env={**os.environ, "PYTHONUNBUFFERED": "1", **(env or {})},
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
    )
    worker_error = False
    assert child.stdout is not None
    with child.stdout:
        for line in child.stdout:
            line = line.rstrip("\r\n")
            if consume is None or not consume(line):
                print(line, flush=True)
            code_lines.append(line.strip())
            code_lines = code_lines[-16:]
            if report_worker and line.startswith('{"type": "error"'):
                worker_error = True
            if log_progress:
                log_progress(line)
    if child.wait():
        if worker_error:
            raise SystemExit(child.returncode)
        last = next((line for line in reversed(code_lines) if line), "")
        raise RuntimeError(f"Local command exited with status {child.returncode}. {last}".strip())


def assets_complete(directory, required):
    return all((directory / file).is_file() and (directory / file).stat().st_size > 0 for file in required)


def hf_snapshot(request, label, repo, revision, patterns, required) -> Path:
    from huggingface_hub import snapshot_download

    cache, _ = roots(request)
    dest = cache / "weights" / label
    marker = dest / f".maestro-{revision}"
    if marker.is_file() and assets_complete(dest, required):
        return dest
    progress(f"Downloading {label} weights")
    snapshot_download(
        repo_id=repo,
        revision=revision,
        local_dir=dest,
        allow_patterns=patterns,
    )
    if not assets_complete(dest, required):
        raise RuntimeError(f"The {label} download is missing required files.")
    marker.touch()
    return dest


def safe_speaker(name: str) -> str:
    return re.sub(r"[^a-z0-9_]+", "_", name.lower()).strip("_")[:64] or "maestro_voice"
