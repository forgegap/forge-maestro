"""Local training and synthesis for each model in MaestroAI's shortlist."""

from __future__ import annotations

from contextlib import contextmanager
import csv
import json
from math import gcd
import os
from pathlib import Path
import re
import shutil
import sys
from tempfile import TemporaryDirectory

from intel_runtime import is_intel_mac
from kokoro_assets import stage_assets
from runtime import assets_complete, env_key, hf_snapshot, launch, progress, roots, safe_speaker, source_for
from speech import write_script


QWEN_REPO = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
QWEN_REV = "5d83992436eae1d760afd27aff78a71d676296fc"
GPT_REPO = "lj1995/GPT-SoVITS"
GPT_REV = "8f8857563c040d542de108a2c18b0425abd6c9c5"
F5_REPO = "SWivid/F5-TTS"
F5_REV = "84e5a410d9cead4de2f847e7c9369a6440bdfaca"
VOCOS_REV = "0feb3fdd929bcd6649e0e7c5a688cf7dd012ef21"
CSM_REPO = "senstella/csm-1b-mlx"
CSM_REV = "10c4a461aea3cc4445f4b12ad24eed4cbc1f1be7"
TORCH_JOB = Path(__file__).with_name("torch_job.py")


def use_cache(request):
    cache, _ = roots(request)
    for name, folder in (
        ("HF_HOME", "huggingface"), ("NLTK_DATA", "nltk"), ("MPLCONFIGDIR", "matplotlib"),
        ("TORCH_HOME", "torch"), ("XDG_CACHE_HOME", "cache"), ("HF_HUB_CACHE", "hub"),
    ):
        os.environ.setdefault(name, str(cache / folder))
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")
    os.environ.setdefault("WANDB_MODE", "disabled")
    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")


def pinned_files(request, label, repo, revision, patterns, required=None):
    required = patterns if required is None else required
    override = os.environ.get(f"MAESTRO_{env_key(request)}_BASE")
    if override:
        path = Path(override).resolve()
        if not assets_complete(path, required):
            raise FileNotFoundError(f"The {label} weights folder is missing required files: {path}")
        return path
    return hf_snapshot(request, label, repo, revision, patterns, required)


def epoch_reporter(stage, start, end, epochs, log_format):
    """Map each trainer's epoch and batch updates onto the app's progress range."""
    epoch = 1
    previous = start

    def report(line):
        nonlocal epoch, previous
        match = re.search(log_format, line)
        if not match:
            return
        update = match.groupdict()
        if update.get("epoch"):
            epoch = int(update["epoch"])
        fraction = ((epoch - 1) + int(update.get("percent") or 0) / 100) / epochs
        current = min(end, start + (end - start) * fraction)
        if current > previous:
            progress(stage, current)
            previous = current

    return report


def transcript(clip):
    return " ".join(clip["text"].split())


def choose_reference(clips, delivery=None):
    matching = [clip for clip in clips if str(clip.get("style", "")).lower() == str(delivery or "neutral").lower()]
    return max(matching or clips, key=lambda clip: clip.get("durationMs") or 0)


def retain_references(clips, work):
    # Keep a project-independent reference with the trained checkpoint after recording ends.
    centers = {}
    for clip in clips:
        style = str(clip.get("style") or "neutral").strip().lower()
        best = centers.get(style)
        if best is None or (clip.get("durationMs") or 0) > (best.get("durationMs") or 0):
            centers[style] = clip
    directory = work / "references"
    directory.mkdir(exist_ok=True)
    output = {}
    for index, (style, clip) in enumerate(centers.items()):
        src = Path(clip["path"])
        dest = directory / f"{index:02d}-{safe_speaker(style)}{src.suffix}"
        shutil.copyfile(src, dest)
        output[style] = {"path": str(dest), "text": transcript(clip)}
    return output


def model_reference(model, request):
    references = model.get("references", {})
    reference = references.get(str(request.get("style") or "neutral").lower())
    if not reference:
        reference = references.get("neutral") or next(iter(references.values()), None)
    if not reference or not Path(reference["path"]).is_file():
        raise FileNotFoundError("The trained voice's reference audio is missing.")
    return reference


def normalize_qwen_recordings(clips, work):
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly

    target_rate = 24000
    directory = work / "wav24k"
    directory.mkdir(exist_ok=True)
    normalized = []
    for index, clip in enumerate(clips):
        samples, source_rate = sf.read(clip["path"], dtype="float32", always_2d=True)
        if samples.size == 0 or not np.all(np.isfinite(samples)):
            raise ValueError(f"Recording {index + 1} contains invalid audio.")
        mono = samples.mean(axis=1)
        if source_rate != target_rate:
            factor = gcd(source_rate, target_rate)
            mono = resample_poly(mono, target_rate // factor, source_rate // factor)
        path = directory / f"{index + 1:04d}.wav"
        sf.write(path, mono, target_rate, subtype="PCM_16")
        normalized.append({**clip, "path": str(path)})
    return normalized


def qwen_weights(request):
    return pinned_files(
        request, "Qwen3-TTS 0.6B", QWEN_REPO, QWEN_REV,
        ["*.json", "*.txt", "*.safetensors", "speech_tokenizer/*"],
        ["config.json", "model.safetensors", "vocab.json", "merges.txt", "tokenizer_config.json",
         "speech_tokenizer/config.json", "speech_tokenizer/model.safetensors", "speech_tokenizer/preprocessor_config.json"],
    )


def qwen_train(request):
    from qwen_tts import Qwen3TTSTokenizer

    _, work = roots(request)
    base = qwen_weights(request)
    trainer = source_for(request) / "finetune" / "sft.py"
    progress("Preparing 24 kHz recordings", 0.02)
    clips = normalize_qwen_recordings(request["clips"], work)
    speaker = safe_speaker(request["speakerName"])
    reference = choose_reference(clips)
    prepared = work / "dataset.jsonl"
    progress("Encoding recordings", 0.05)
    tokenizer = Qwen3TTSTokenizer.from_pretrained(str(base / "speech_tokenizer"), device_map="cpu")
    with prepared.open("w", encoding="utf-8") as file:
        for index in range(0, len(clips), 8):
            batch = clips[index:index + 8]
            encoded = tokenizer.encode([str(Path(clip["path"]).resolve()) for clip in batch])
            if len(encoded.audio_codes) != len(batch):
                raise RuntimeError("The codec returned fewer recordings than it was given.")
            for clip, codes in zip(batch, encoded.audio_codes):
                row = {
                    "audio": str(Path(clip["path"]).resolve()),
                    "text": transcript(clip),
                    "ref_audio": str(Path(reference["path"]).resolve()),
                    "audio_codes": codes.cpu().tolist(),
                }
                file.write(json.dumps(row, ensure_ascii=False) + "\n")
            progress("Encoding recordings", 0.05 + 0.20 * min(index + len(batch), len(clips)) / len(clips))
    del tokenizer
    import gc
    gc.collect()
    output = work / "checkpoints"
    progress("Training your Qwen voice", 0.25)
    def report(line):
        step = re.search(r"epoch \d+ step (\d+)/(\d+)", line)
        if step and int(step[2]):
            progress("Training your Qwen voice", min(0.94, 0.25 + 0.69 * int(step[1]) / int(step[2])))
    command = [sys.executable, TORCH_JOB, "--cpu", trainer] if is_intel_mac() else [sys.executable, trainer]
    # Keep the strongest known configuration portable across the supported Torch devices.
    launch([
        *command, "--init_model_path", base, "--train_jsonl", prepared,
        "--output_dir", output, "--speaker_name", speaker, "--epochs", request["epochs"],
        "--save_epochs", request["epochs"], "--batch_size", 1, "--grad_accum", 1, "--freeze_layers", 20,
    ], cwd=trainer.parent, log_progress=report)
    checkpoint = output / f"epoch-{request['epochs']}"
    if not (checkpoint / "model.safetensors").is_file():
        raise RuntimeError("Qwen finished without exporting a speaker checkpoint.")
    progress("Saved your voice", 1.0)
    return {"checkpoint": str(checkpoint), "speaker": speaker, "name": request["speakerName"]}


def qwen_synthesize(request):
    import torch
    from qwen_tts import Qwen3TTSModel

    _, work = roots(request)
    model = request["model"]
    progress("Loading your Qwen voice")
    try:
        torch.set_num_threads(min(4, torch.get_num_threads()))
    except RuntimeError:
        pass
    tts = Qwen3TTSModel.from_pretrained(
        model["checkpoint"], device_map="cpu", dtype=torch.float32, attn_implementation="sdpa",
    )
    language = request.get("language", "English")

    def render(text):
        wavs, rate = tts.generate_custom_voice(text=text, language=language, speaker=model["speaker"])
        return wavs[0], rate

    return write_script(work, request["text"], render, narration=request.get("narration"), data_dir=request["dataDir"])


def gpt_weights(request):
    weights = [
        "s1v3.ckpt", "v2Pro/s2Gv2Pro.pth", "v2Pro/s2Dv2Pro.pth",
        "sv/pretrained_eres2netv2w24s4ep4.ckpt",
    ]
    return pinned_files(
        request, "GPT-SoVITS v2Pro", GPT_REPO, GPT_REV,
        [*weights, "chinese-hubert-base/*", "chinese-roberta-wwm-ext-large/*"],
        [*weights, "chinese-hubert-base/config.json", "chinese-hubert-base/pytorch_model.bin",
         "chinese-roberta-wwm-ext-large/config.json", "chinese-roberta-wwm-ext-large/pytorch_model.bin",
         "chinese-roberta-wwm-ext-large/tokenizer.json"],
    )


def stage_cache_file(source, target):
    if target.is_file() and target.stat().st_size == source.stat().st_size:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as folder:
        staged = Path(folder) / target.name
        shutil.copy2(source, staged)
        staged.replace(target)


def ffmpeg_path(cache):
    old_path = os.environ.get("PATH", "")
    if shutil.which("ffmpeg"):
        return old_path
    import imageio_ffmpeg

    bin_dir = cache / "bin"
    executable = bin_dir / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
    stage_cache_file(Path(imageio_ffmpeg.get_ffmpeg_exe()), executable)
    return f"{bin_dir}{os.pathsep}{old_path}"


def gpt_environment(source, weights):
    import nltk
    import torch

    # Upstream fixes the default relative verifier path in inference.
    target = source / "GPT_SoVITS" / "pretrained_models" / "sv" / "pretrained_eres2netv2w24s4ep4.ckpt"
    stage_cache_file(weights / "sv/pretrained_eres2netv2w24s4ep4.ckpt", target)
    for path, package in (
        ("corpora/cmudict", "cmudict"),
        ("taggers/averaged_perceptron_tagger", "averaged_perceptron_tagger"),
        ("taggers/averaged_perceptron_tagger_eng", "averaged_perceptron_tagger_eng"),
    ):
        try:
            nltk.data.find(path)
        except LookupError:
            progress("Downloading English pronunciation data")
            if not nltk.download(package, download_dir=os.environ["NLTK_DATA"], quiet=True):
                raise RuntimeError(f"Download failed for English language data: {package}")
    old_python = os.environ.get("PYTHONPATH")
    python_path = os.pathsep.join(filter(None, [str(source), str(source / "GPT_SoVITS"), old_python]))
    return {
        "PYTHONPATH": python_path,
        "PATH": ffmpeg_path(source.parent),
        "is_half": "False",
        "_CUDA_VISIBLE_DEVICES": "0" if torch.cuda.is_available() else "",
        "CUDA_VISIBLE_DEVICES": "0" if torch.cuda.is_available() else "",
        "hz": "25hz",
        "version": "v2Pro",
    }


def merge_gpt_part(data, part, output, header=""):
    body = (data / part).read_text(encoding="utf-8").strip()
    if not body:
        raise ValueError(f"GPT-SoVITS did not prepare any data in {part}.")
    path = data / output
    path.write_text(header + body + "\n", encoding="utf-8")
    return path


def run_gpt_stages(request, source, weights, env, work):
    clips = request["clips"]
    speaker = safe_speaker(request["speakerName"])
    dataset = work / "dataset"
    dataset.mkdir(exist_ok=True)
    manifest = work / "recordings.list"
    with manifest.open("w", encoding="utf-8") as file:
        for clip in clips:
            text = transcript(clip).replace("|", ",")
            file.write(f"{Path(clip['path']).resolve()}|{speaker}|en|{text}\n")
    primary_config = source / "GPT_SoVITS/configs/s2v2Pro.json"
    pretrained_vits = weights / "v2Pro/s2Gv2Pro.pth"
    prep_env = {
        **env, "inp_text": str(manifest), "inp_wav_dir": "", "exp_name": speaker, "opt_dir": str(dataset),
        "bert_pretrained_dir": str(weights / "chinese-roberta-wwm-ext-large"),
        "cnhubert_base_dir": str(weights / "chinese-hubert-base"),
        "sv_path": str(weights / "sv/pretrained_eres2netv2w24s4ep4.ckpt"),
        "pretrained_s2G": str(pretrained_vits), "s2config_path": str(primary_config), "i_part": "0", "all_parts": "1",
    }
    scripts = source / "GPT_SoVITS/prepare_datasets"
    for script, label, value in (
        ("1-get-text.py", "Preparing English pronunciation", 0.06),
        ("2-get-hubert-wav32k.py", "Extracting audio features", 0.12),
        ("2-get-sv.py", "Encoding your speaker profile", 0.20),
        ("3-get-semantic.py", "Encoding speech tokens", 0.28),
    ):
        progress(label, value)
        launch([sys.executable, scripts / script], cwd=source, env=prep_env)
    features = dataset / "4-cnhubert"
    if not any(features.glob("*.pt")):
        raise RuntimeError("GPT-SoVITS did not extract any audio features.")
    phonemes = merge_gpt_part(dataset, "2-name2text-0.txt", "2-name2text.txt")
    semantics = merge_gpt_part(dataset, "6-name2semantic-0.tsv", "6-name2semantic.tsv", "item_name\tsemantic_audio\n")
    if len(semantics.read_text(encoding="utf-8").splitlines()) < 3:
        raise RuntimeError("GPT-SoVITS found fewer than two usable recordings.")
    return dataset, phonemes, semantics, pretrained_vits, primary_config


def gpt_train(request):
    import soundfile
    import yaml

    _, work = roots(request)
    reference_clips = [
        clip for clip in request["clips"] if 3 <= soundfile.info(clip["path"]).duration <= 10
    ]
    if not reference_clips:
        raise ValueError("Record one clip between 3 and 10 seconds for GPT-SoVITS playback.")
    source = source_for(request)
    weights = gpt_weights(request)
    env = gpt_environment(source, weights)
    epochs = request["epochs"]
    speaker = safe_speaker(request["speakerName"])
    dataset, phonemes, semantics, pretrained_vits, primary_config = run_gpt_stages(request, source, weights, env, work)
    (dataset / "logs_s2_v2Pro").mkdir(exist_ok=True)
    acoustic = work / "acoustic"
    acoustic.mkdir(exist_ok=True)
    semantic = work / "semantic"
    semantic.mkdir(exist_ok=True)
    s2 = json.loads(primary_config.read_text(encoding="utf-8"))
    s2["train"].update({
        "batch_size": 1, "epochs": epochs, "fp16_run": False, "text_low_lr_rate": 0.4,
        "pretrained_s2G": str(pretrained_vits), "pretrained_s2D": str(weights / "v2Pro/s2Dv2Pro.pth"),
        "if_save_latest": True, "if_save_every_weights": True, "save_every_epoch": epochs,
        "gpu_numbers": "0", "grad_ckpt": False, "lora_rank": 32,
    })
    s2["model"]["version"] = "v2Pro"
    s2["data"]["exp_dir"] = str(dataset)
    s2.update({"s2_ckpt_dir": str(dataset), "save_weight_dir": str(acoustic), "name": speaker, "version": "v2Pro"})
    s2_config = work / "acoustic.json"
    s2_config.write_text(json.dumps(s2), encoding="utf-8")
    progress("Training acoustic model", 0.34)
    launch(
        [sys.executable, TORCH_JOB, "GPT_SoVITS/s2_train.py", "--config", s2_config],
        cwd=source, env=env, log_progress=epoch_reporter(
            "Training acoustic model", 0.34, 0.66, epochs,
            r"Train Epoch: (?P<epoch>\d+)|^\s*(?P<percent>\d+)%\|",
        ),
    )
    s1 = yaml.safe_load((source / "GPT_SoVITS/configs/s1longer-v2.yaml").read_text(encoding="utf-8"))
    s1["train"].update({
        "precision": "32", "batch_size": 1, "epochs": epochs, "save_every_n_epoch": epochs,
        "if_save_every_weights": True, "if_save_latest": True, "if_dpo": False,
        "half_weights_save_dir": str(semantic), "exp_name": speaker,
    })
    s1["data"]["num_workers"] = 0
    s1.update({
        "pretrained_s1": str(weights / "s1v3.ckpt"), "train_semantic_path": str(semantics),
        "train_phoneme_path": str(phonemes), "output_dir": str(dataset / "logs_s1_v2Pro"),
    })
    s1_config = work / "semantic.yaml"
    s1_config.write_text(yaml.safe_dump(s1), encoding="utf-8")
    progress("Training speech token model", 0.67)
    launch([sys.executable, TORCH_JOB, "GPT_SoVITS/s1_train.py", "--config_file", s1_config], cwd=source, env=env)
    acoustic_files = list(acoustic.glob("*.pth"))
    semantic_files = list(semantic.glob("*.ckpt"))
    if not acoustic_files or not semantic_files:
        raise RuntimeError("GPT-SoVITS finished without exporting both model files.")
    references = retain_references(reference_clips, work)
    shutil.rmtree(dataset)
    progress("Saved your voice", 1.0)
    return {
        "acoustic": str(max(acoustic_files, key=lambda path: path.stat().st_mtime)),
        "semantic": str(max(semantic_files, key=lambda path: path.stat().st_mtime)),
        "references": references, "name": request["speakerName"],
    }


@contextmanager
def in_source(source, env):
    current = Path.cwd()
    old = {key: os.environ.get(key) for key in env}
    os.chdir(source)
    os.environ.update(env)
    sys.path[:0] = [str(source), str(source / "GPT_SoVITS")]
    try:
        yield
    finally:
        os.chdir(current)
        del sys.path[:2]
        for key, value in old.items():
            if value is None:
                del os.environ[key]
            else:
                os.environ[key] = value


def gpt_synthesize(request):
    import torch
    import yaml

    _, work = roots(request)
    source = source_for(request)
    weights = gpt_weights(request)
    model = request["model"]
    ref = model_reference(model, request)
    torch.set_num_threads(min(4, torch.get_num_threads()))
    with in_source(source, gpt_environment(source, weights)):
        from TTS_infer_pack.TTS import TTS, TTS_Config

        progress("Loading your GPT-SoVITS voice")
        config_path = work / "inference.yaml"
        config_path.write_text(yaml.safe_dump({"custom": {
            "version": "v2Pro", "device": "cpu", "is_half": False,
            "bert_base_path": str(weights / "chinese-roberta-wwm-ext-large"),
            "cnhuhbert_base_path": str(weights / "chinese-hubert-base"),
            "t2s_weights_path": model["semantic"], "vits_weights_path": model["acoustic"],
        }}), encoding="utf-8")
        voice = TTS(TTS_Config(str(config_path)))

        def render(text):
            rate, audio = next(voice.run({
                "text": text, "text_lang": "en", "ref_audio_path": ref["path"],
                "prompt_text": ref["text"], "prompt_lang": "en", "text_split_method": "cut5",
                "batch_size": 1, "streaming_mode": False, "parallel_infer": True, "use_flash_attention": False,
            }))
            return audio, rate

        return write_script(work, request["text"], render, narration=request.get("narration"), data_dir=request["dataDir"])


def f5_weights(request):
    return pinned_files(
        request, "F5-TTS v1 Base", F5_REPO, F5_REV, ["F5TTS_v1_Base/*"],
        ["F5TTS_v1_Base/model_1250000.safetensors", "F5TTS_v1_Base/vocab.txt"],
    ) / "F5TTS_v1_Base"


def f5_vocoder(request):
    files = ["config.yaml", "pytorch_model.bin"]
    return hf_snapshot(request, "Vocos", "charactr/vocos-mel-24khz", VOCOS_REV, files, files)


def f5_train(request):
    import torch

    cache, work = roots(request)
    os.environ["PATH"] = ffmpeg_path(cache)
    source = source_for(request)
    base = f5_weights(request)
    manifest = work / "metadata.csv"
    with manifest.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file, delimiter="|")
        writer.writerow(["audio_file", "text"])
        writer.writerows((str(Path(clip["path"]).resolve()), transcript(clip)) for clip in request["clips"])
    name = f"maestro_{safe_speaker(work.name)}"
    data = source / "data" / f"{name}_pinyin"
    progress("Preparing your F5-TTS recordings", 0.1)
    launch([
        sys.executable, source / "src/f5_tts/train/datasets/prepare_csv_wavs.py", manifest, data, "--workers", 4,
    ], cwd=source)
    shutil.copyfile(base / "vocab.txt", data / "vocab.txt")
    progress("Training your F5-TTS voice", 0.2)
    launch([
        sys.executable, TORCH_JOB, "-m", "f5_tts.train.finetune_cli",
        "--exp_name", "F5TTS_v1_Base", "--dataset_name", name,
        "--pretrain", base / "model_1250000.safetensors", "--finetune",
        "--epochs", request["epochs"], "--batch_size_type", "sample",
        "--batch_size_per_gpu", 1, "--num_warmup_updates", min(10, max(0, len(request["clips"]) - 1)),
        "--keep_last_n_checkpoints", 0,
    ], cwd=source, env={"ACCELERATE_USE_CPU": "true", "TOKENIZERS_PARALLELISM": "false"},
        log_progress=epoch_reporter(
            "Training your F5-TTS voice", 0.2, 0.94, request["epochs"],
            r"Epoch (?P<epoch>\d+)/\d+:\s*(?P<percent>\d+)%",
        ),
    )
    produced = source / "ckpts" / name / "model_last.pt"
    if not produced.is_file():
        raise RuntimeError("F5-TTS did not export model_last.pt.")
    checkpoint = work / "voice.pt"
    state = torch.load(produced, map_location="cpu", weights_only=True, mmap=True)
    torch.save({"model_state_dict": state["model_state_dict"]}, checkpoint)
    del state
    vocabulary = work / "vocab.txt"
    shutil.copyfile(data / "vocab.txt", vocabulary)
    shutil.rmtree(produced.parent)
    shutil.rmtree(data)
    references = retain_references(request["clips"], work)
    progress("Saved your voice", 1.0)
    return {"checkpoint": str(checkpoint), "vocabulary": str(vocabulary), "references": references, "name": request["speakerName"]}


def f5_synthesize(request):
    cache, work = roots(request)
    os.environ["PATH"] = ffmpeg_path(cache)
    from f5_tts.api import F5TTS
    model = request["model"]
    ref = model_reference(model, request)
    vocos = f5_vocoder(request)
    progress("Loading your F5-TTS voice")
    tts = F5TTS(
        model="F5TTS_v1_Base", ckpt_file=model["checkpoint"], vocab_file=model["vocabulary"],
        device="cpu", vocoder_local_path=str(vocos), use_ema=False,
    )
    def render(text):
        audio, rate, _ = tts.infer(ref_file=ref["path"], ref_text=ref["text"], gen_text=text)
        return audio, rate

    return write_script(work, request["text"], render, narration=request.get("narration"), data_dir=request["dataDir"])


def csm_weights(request):
    return pinned_files(request, "Sesame CSM 1B", CSM_REPO, CSM_REV, ["ckpt.safetensors"])


def csm_train(request):
    _, work = roots(request)
    base = csm_weights(request)
    manifest = work / "recordings.json"
    manifest.write_text(json.dumps([
        [{"text": transcript(clip), "audio_path": str(Path(clip["path"]).resolve()), "speaker": 0}]
        for clip in request["clips"]
    ], ensure_ascii=False), encoding="utf-8")
    staging = work / "training-adapter"
    progress("Training your Sesame voice", 0.15)
    launch([
        sys.executable, "-c", "from csm_mlx.cli.application import app; app()",
        "finetune", "lora", "sft", "--data-path", manifest, "--output-dir", staging,
        "--pretrained-path", base / "ckpt.safetensors", "--batch-size", 1, "--epochs", request["epochs"],
        "--only-save-adapter",
    ], log_progress=epoch_reporter(
        "Training your Sesame voice", 0.15, 0.94, request["epochs"],
        r"Epoch (?P<epoch>\d+)/\d+:\s*(?P<percent>\d+)%",
    ))
    files = ["adapters.safetensors", "adapter_config.json"]
    if not all((staging / name).is_file() for name in files):
        raise RuntimeError("Sesame did not export its speaker adapter.")
    directory = work / "adapter"
    directory.mkdir(exist_ok=True)
    for name in files:
        shutil.move(staging / name, directory / name)
    shutil.rmtree(staging)
    references = retain_references(request["clips"], work)
    progress("Saved your voice", 1.0)
    return {
        "base": str(base / "ckpt.safetensors"), "adapter": str(directory),
        "references": references, "name": request["speakerName"],
    }


def csm_synthesize(request):
    from csm_mlx import CSM, Segment, csm_1b, generate, load_adapters
    from mlx_lm.sample_utils import make_sampler

    _, work = roots(request)
    model = request["model"]
    progress("Loading your Sesame voice")
    voice = CSM(csm_1b())
    voice.load_weights(model["base"])
    load_adapters(voice, model["adapter"])
    context = []
    if model.get("references"):
        reference = model_reference(model, request)
        context.append(Segment(speaker=0, text=reference["text"], audio_path=Path(reference["path"])))

    def render(text):
        audio = generate(
            voice, text=text, speaker=0, context=context, max_audio_length_ms=45_000,
            sampler=make_sampler(temp=0.8, top_k=50),
        )
        return audio, 24000

    return write_script(work, request["text"], render, narration=request.get("narration"), data_dir=request["dataDir"])


def prepare_assets(request):
    cache, _ = roots(request)
    engine = request["engine"]
    source = source_for(request)
    if engine == "voxcpm2":
        from voxcpm2 import voxcpm_weights
        voxcpm_weights(request)
    elif engine == "qwen":
        qwen_weights(request)
    elif engine == "gpt-sovits":
        gpt_environment(source, gpt_weights(request))
    elif engine == "f5":
        f5_weights(request)
        f5_vocoder(request)
        ffmpeg_path(cache)
    elif engine == "csm":
        from csm_mlx.config import TOKENIZERS
        from csm_mlx.tokenizers import get_text_tokenizer
        from huggingface_hub import hf_hub_download

        csm_weights(request)
        progress("Preparing Sesame's text and speech tokenizers")
        get_text_tokenizer()
        hf_hub_download(**TOKENIZERS["audio"])
    progress("Model files are ready", 1.0)


def kokoro_execute(action, request):
    cache, work = roots(request)
    progress("Checking Kokoro 82M files")
    model, voices = stage_assets(cache / "weights", seed=os.environ.get("MAESTRO_KOKORO_SEED"))
    if action == "prepare":
        progress("Kokoro 82M is ready", 1.0)
        return {"prepared": True}
    if action != "synthesize":
        raise ValueError("Kokoro supports preparation and synthesis.")

    from kokoro_onnx import Kokoro

    narration = dict(request.get("narration") or {})
    speed = narration.pop("speed", 1.0)
    voice = request["model"]["voice"]
    language = "en-gb" if voice.startswith("b") else "en-us"
    progress("Loading Kokoro 82M")
    synthesizer = Kokoro(str(model), str(voices))

    def render(text):
        return synthesizer.create(text, voice=voice, speed=speed, lang=language)

    audio = write_script(work, request["text"], render, narration=narration, data_dir=request["dataDir"])
    progress("Audio ready", 1.0)
    return {"audioPath": audio}


def execute(action, request):
    if request["engine"] == "kokoro":
        return kokoro_execute(action, request)
    use_cache(request)
    if action == "prepare":
        prepare_assets(request)
        return {"prepared": True}
    from voxcpm2 import voxcpm_train, voxcpm_synthesize

    handlers = {
        "voxcpm2": (voxcpm_train, voxcpm_synthesize),
        "qwen": (qwen_train, qwen_synthesize),
        "gpt-sovits": (gpt_train, gpt_synthesize),
        "f5": (f5_train, f5_synthesize),
        "csm": (csm_train, csm_synthesize),
    }
    train, synthesize = handlers[request["engine"]]
    if action == "train":
        return {"model": train(request)}
    audio = synthesize(request)
    progress("Audio ready", 1.0)
    return {"audioPath": audio}
