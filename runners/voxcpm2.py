"""Pinned VoxCPM2 reference cloning, LoRA training and expressive synthesis."""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import sys
from tempfile import TemporaryDirectory

from runtime import launch, progress, roots, safe_speaker, source_for
from speech import write_script


VOXCPM_REPO = "openbmb/VoxCPM2"
VOXCPM_REV = "7936080b41163874f38610f46f438e2c0757f9fd"
VOXCPM_FILES = [
    "config.json", "model.safetensors", "audiovae.pth", "tokenizer.json",
    "tokenizer_config.json", "special_tokens_map.json", "tokenization_voxcpm2.py",
]
LORA_FILES = ("lora_weights.safetensors", "lora_config.json")
MIN_CUDA_BYTES = 20_000_000_000
MIN_PLAYBACK_CUDA_BYTES = 8_000_000_000
MIN_MPS_TRAIN_MEMORY = 64 * 1024**3
REFERENCE_SECONDS = 10
SAMPLE_RATE = 16_000


def voxcpm_weights(request):
    from engines import pinned_files

    return pinned_files(request, "VoxCPM2", VOXCPM_REPO, VOXCPM_REV, VOXCPM_FILES)


def normalized_recording(path, *, limit_seconds=None, require_reference_length=True):
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly
    from math import gcd

    samples, rate = sf.read(path, dtype="float32", always_2d=True)
    if not samples.size or not np.all(np.isfinite(samples)):
        raise ValueError("A VoxCPM2 recording contains invalid audio.")
    audio = samples.mean(axis=1)
    if require_reference_length and len(audio) < rate:
        raise ValueError("VoxCPM2 needs recordings at least one second long.")
    if limit_seconds is not None:
        audio = audio[:rate * limit_seconds]
    if rate != SAMPLE_RATE:
        factor = gcd(rate, SAMPLE_RATE)
        audio = resample_poly(audio, SAMPLE_RATE // factor, rate // factor)
    return audio


def save_reference_recordings(clips, work):
    import soundfile as sf

    by_style = {}
    for clip in clips:
        duration = sf.info(clip["path"]).duration
        if duration < 1:
            continue
        style = str(clip.get("style") or "neutral").strip().lower()
        # Prefer complete references of 3-10s, then longer takes, then short takes.
        score = (3 <= duration <= REFERENCE_SECONDS, duration >= 3, min(duration, REFERENCE_SECONDS), -duration)
        if style not in by_style or score > by_style[style][0]:
            by_style[style] = (score, clip)
    if not by_style:
        raise ValueError("Record a clean VoxCPM2 reference at least one second long.")

    directory = work / "references"
    directory.mkdir(exist_ok=True)
    output = {}
    for index, (style, (_, clip)) in enumerate(by_style.items()):
        dest = directory / f"{index:02d}-{safe_speaker(style)}.wav"
        # Preserve the full audio and transcript in the library. Playback clips a
        # long reference to 10 seconds because the model needs timbre, not continuation.
        audio = normalized_recording(clip["path"])
        sf.write(dest, audio, SAMPLE_RATE, subtype="PCM_16")
        output[style] = {"path": str(dest), "text": " ".join(clip["text"].split())}
    return output


def dataset_manifest(clips, directory):
    import soundfile as sf

    directory.mkdir()
    rows = []
    for index, clip in enumerate(clips):
        audio = normalized_recording(clip["path"], require_reference_length=False)
        path = directory / f"{index:04d}.wav"
        sf.write(path, audio, SAMPLE_RATE, subtype="PCM_16")
        rows.append({
            "audio": str(path),
            "text": " ".join(clip["text"].split()),
            "duration": len(audio) / SAMPLE_RATE,
        })
    # Keep roughly 40% of samples reference-conditioned (same speaker, a
    # different take), and the remainder unconditioned per upstream guidance.
    if len(rows) >= 2:
        for index, row in enumerate(rows):
            other = next(
                (rows[(index + offset) % len(rows)] for offset in range(1, len(rows))
                 if rows[(index + offset) % len(rows)]["duration"] >= 1),
                None,
            )
            if index % 5 in (0, 3) and other:
                row["ref_audio"] = other["audio"]
                row["ref_duration"] = other["duration"]
            else:
                row["ref_audio"] = None
                row["ref_duration"] = 0
    manifest = directory / "train.jsonl"
    manifest.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8")
    return manifest


def largest_cuda_device(torch):
    return max(range(torch.cuda.device_count()), key=lambda n: torch.cuda.get_device_properties(n).total_memory)


def playback_device(torch):
    if torch.cuda.is_available():
        index = largest_cuda_device(torch)
        if torch.cuda.get_device_properties(index).total_memory >= MIN_PLAYBACK_CUDA_BYTES:
            return f"cuda:{index}"
    if torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def training_device_env(torch):
    if torch.cuda.is_available():
        index = largest_cuda_device(torch)
        if torch.cuda.get_device_properties(index).total_memory < MIN_CUDA_BYTES:
            raise RuntimeError("VoxCPM2 fine-tuning requires an NVIDIA CUDA GPU with at least 20 GB VRAM. Choose reference cloning instead.")
        visible = os.environ.get("CUDA_VISIBLE_DEVICES")
        device = visible.split(",")[index].strip() if visible else str(index)
        return {"CUDA_VISIBLE_DEVICES": device}
    if sys.platform == "darwin" and torch.backends.mps.is_available():
        memory = os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE")
        if memory < MIN_MPS_TRAIN_MEMORY:
            raise RuntimeError("Experimental VoxCPM2 fine-tuning on Apple Silicon needs at least 64 GB of unified memory.")
        return {}
    raise RuntimeError("VoxCPM2 fine-tuning requires an NVIDIA CUDA GPU with at least 20 GB VRAM or Apple Silicon with at least 64 GB of unified memory. Choose reference cloning instead.")


def training_config(base, manifest, staging, count, epochs):
    steps = count * epochs
    return {
        "pretrained_path": str(base),
        "train_manifest": str(manifest),
        "sample_rate": SAMPLE_RATE,
        "out_sample_rate": 48_000,
        "batch_size": 1,
        "grad_accum_steps": 1,
        "num_workers": 0,
        "num_iters": steps,
        "max_steps": steps,
        "log_interval": 1,
        "save_interval": steps,
        "save_path": str(staging),
        "learning_rate": 1e-4,
        "warmup_steps": min(100, max(0, steps // 10)),
        "max_grad_norm": 1.0,
        "lora": {"enable_lm": True, "enable_dit": True, "enable_proj": False, "r": 32, "alpha": 32, "dropout": 0.0},
    }


def voxcpm_train(request):
    _, work = roots(request)
    mode = request.get("trainingMode", "clone")
    training_env = None
    if mode == "finetune":
        import torch
        training_env = training_device_env(torch)
    base = voxcpm_weights(request)
    progress("Saving your voice references", 0.05)
    references = save_reference_recordings(request["clips"], work)
    result = {"trainingMode": mode, "references": references, "name": request["speakerName"]}
    if mode == "clone":
        progress("Saved your VoxCPM2 voice", 1.0)
        return result

    import yaml

    source = source_for(request)
    progress("Preparing VoxCPM2 training recordings", 0.1)
    with TemporaryDirectory(prefix="voxcpm-training-", dir=work) as temporary:
        staging = Path(temporary)
        manifest = dataset_manifest(request["clips"], staging / "dataset")
        checkpoints = staging / "checkpoints"
        config = training_config(base, manifest, checkpoints, len(request["clips"]), request["epochs"])
        config_path = staging / "train.yaml"
        config_path.write_text(yaml.safe_dump(config), encoding="utf-8")
        steps = config["num_iters"]

        def report(line):
            match = re.search(r"\[train\] step (\d+):", line, re.IGNORECASE)
            if match:
                progress("Training your VoxCPM2 voice", min(0.94, 0.2 + 0.74 * (int(match[1]) + 1) / steps))

        progress("Training your VoxCPM2 voice", 0.2)
        launch(
            [sys.executable, source / "scripts" / "train_voxcpm_finetune.py", "--config_path", config_path],
            cwd=source,
            env={**training_env, "PYTHONPATH": str(source / "src")},
            log_progress=report,
        )
        # The pinned trainer publishes a final step after the last optimizer update.
        final = checkpoints / f"step_{steps:07d}"
        if not all((final / name).is_file() and (final / name).stat().st_size for name in LORA_FILES):
            raise RuntimeError("VoxCPM2 did not export a complete LoRA adapter.")
        adapter = work / "adapter"
        adapter.mkdir()
        for filename in LORA_FILES:
            shutil.copyfile(final / filename, adapter / filename)
        result["adapter"] = str(adapter)
    progress("Saved your VoxCPM2 voice", 1.0)
    return result


def instructed_text(text, instruction):
    if not instruction or not instruction.strip():
        return text
    # VoxCPM2 uses one parenthetical prefix as natural-language style guidance.
    # Prevent nested delimiters from terminating the instruction unexpectedly.
    instruction = " ".join(instruction.replace("(", " ").replace(")", " ").split())
    return f"({instruction}){text}" if instruction else text


def voxcpm_synthesize(request):
    import soundfile as sf
    import torch
    from engines import model_reference

    _, work = roots(request)
    base = voxcpm_weights(request)
    source = source_for(request)
    sys.path.insert(0, str(source / "src"))
    from voxcpm import VoxCPM
    from voxcpm.model.voxcpm2 import LoRAConfig

    model = request["model"]
    config = None
    adapter = None
    if model.get("trainingMode") == "finetune":
        adapter = Path(model["adapter"])
        if not adapter.is_dir() or not all((adapter / name).is_file() for name in LORA_FILES):
            raise FileNotFoundError("The saved VoxCPM2 adapter is missing.")
        metadata = json.loads((adapter / "lora_config.json").read_text(encoding="utf-8"))
        config = LoRAConfig(**metadata["lora_config"])

    progress("Loading your VoxCPM2 voice")
    voice = VoxCPM.from_pretrained(
        str(base), load_denoiser=False, optimize=False, local_files_only=True, lora_config=config,
        device=playback_device(torch),
    )
    if adapter is not None:
        # Safetensors loads on CPU, then upstream copies directly into live device
        # parameters. This also avoids requiring a special MPS loader.
        loaded, skipped = voice.tts_model.load_lora_weights(str(adapter / LORA_FILES[0]), device="cpu")
        if not loaded or skipped:
            raise RuntimeError("The saved VoxCPM2 adapter is incompatible with this model.")

    reference = model_reference(model, request)
    with TemporaryDirectory(prefix="voxcpm-reference-", dir=work) as directory:
        path = Path(directory) / "reference.wav"
        audio = normalized_recording(reference["path"], limit_seconds=REFERENCE_SECONDS)
        sf.write(path, audio, SAMPLE_RATE, subtype="PCM_16")

        def render(text):
            wav = voice.generate(
                text=instructed_text(text, request.get("instruction")),
                reference_wav_path=str(path),
                cfg_value=2.0,
                inference_timesteps=10,
                retry_badcase_max_times=2,
            )
            return wav, voice.tts_model.sample_rate

        return write_script(work, request["text"], render, narration=request.get("narration"), data_dir=request["dataDir"])
