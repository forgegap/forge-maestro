"""Render an ordered studio composition to one PCM WAV."""

import audioop
import json
import math
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import wave

from runtime import MAX_SCRIPT_LENGTH, launch, progress, validate, validate_directories


MAX_PARTS = 200
SAMPLE_RATE = 24_000
SAMPLE_WIDTH = 2
PAUSE_FRAMES = SAMPLE_RATE * 400 // 1000
MAX_PCM_BYTES = 192 * 1024 * 1024 - 44

MODEL_ARTIFACTS = {
    "voxcpm2": {},
    "qwen": {"checkpoint": "directory"},
    "gpt-sovits": {"acoustic": "file", "semantic": "file"},
    "f5": {"checkpoint": "file", "vocabulary": "file"},
    "csm": {"base": "file", "adapter": "directory"},
}


def local_path(value, root, kind="file"):
    if not isinstance(value, str) or not Path(value).is_absolute():
        raise ValueError("The composition received an invalid local path.")
    path = Path(value).resolve()
    exists = path.is_dir() if kind == "directory" else path.is_file()
    if path == root or not path.is_relative_to(root) or not exists:
        raise ValueError("The composition received a missing file or a path outside its storage.")
    return path


def validate_model(part, root):
    model = part["model"]
    for name, kind in MODEL_ARTIFACTS[part["engine"]].items():
        local_path(model.get(name), root, kind)
    if part["engine"] == "qwen" and (
        not isinstance(model.get("speaker"), str) or not model["speaker"].strip()
    ):
        raise ValueError("Choose a Qwen checkpoint with a saved voice.")
    references = model.get("references", {})
    if not isinstance(references, dict):
        raise ValueError("The voice has invalid reference recordings.")
    for reference in references.values():
        if not isinstance(reference, dict) or not isinstance(reference.get("text"), str):
            raise ValueError("The voice has an invalid reference recording.")
        local_path(reference.get("path"), root)


def validate_composition(request):
    if not isinstance(request, dict):
        raise ValueError("Enter a valid composition.")
    validate_directories(request)
    parts = request.get("parts")
    if not isinstance(parts, list) or not 1 <= len(parts) <= MAX_PARTS:
        raise ValueError(f"Choose between 1 and {MAX_PARTS} composition parts.")

    work = Path(request["workDir"])
    storage = Path(request["dataDir"]).parent
    prepared = []
    spoken_length = 0
    for part in parts:
        kind = part.get("kind") if isinstance(part, dict) else None
        if kind == "speech":
            speech = validate({**part, "dataDir": request["dataDir"], "workDir": str(work)}, "synthesize")
            validate_model(speech, storage)
            spoken_length += len(speech["text"])
            if spoken_length > MAX_SCRIPT_LENGTH:
                raise ValueError(f"Enter up to {MAX_SCRIPT_LENGTH:,} spoken characters in the composition.")
            prepared.append(speech)
        elif kind == "effect":
            path = local_path(part.get("audioPath"), work)
            if path.suffix.lower() != ".wav":
                raise ValueError("Composition effects must be local WAV recordings.")
            prepared.append({"kind": kind, "audioPath": path})
        elif kind == "pause":
            prepared.append({"kind": kind})
        else:
            raise ValueError("Choose a speech, pause or effect part.")
    return prepared


def render_speech(part, subdir, runner, index, total):
    subdir.mkdir()
    request_file = subdir / "request.json"
    request_file.write_text(json.dumps({**part, "workDir": str(subdir)}), encoding="utf-8")
    result = None
    failure = None
    part_label = f"Part {index + 1} of {total}"

    def consume(line):
        nonlocal result, failure
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            return False
        if not isinstance(message, dict):
            return False
        if message.get("type") == "progress":
            stage = message.get("stage")
            if isinstance(stage, str):
                value = message.get("progress")
                fraction = min(1, max(0, value)) if isinstance(value, (int, float)) and math.isfinite(value) else 0
                progress(f"{part_label}: {stage}", (index + fraction) / total)
        elif message.get("type") == "result":
            result = message.get("audioPath")
        elif message.get("type") == "error":
            failure = message.get("message")
        else:
            return False
        return True

    try:
        launch([sys.executable, "-u", runner, "synthesize", "--request", request_file], consume=consume)
    except RuntimeError as error:
        raise RuntimeError(f"{part_label} could not be rendered. {failure or error}") from error
    return local_path(result, subdir)


def mono_frames(path):
    with wave.open(str(path), "rb") as source:
        channels = source.getnchannels()
        width = source.getsampwidth()
        rate = source.getframerate()
        remaining = source.getnframes()
        if channels not in (1, 2) or width not in (1, 2, 3, 4) or not 8_000 <= rate <= 96_000 or not remaining:
            raise ValueError("A composition part must be a nonempty mono or stereo PCM WAV.")

        rate_state = None
        while remaining:
            count = min(remaining, 8192)
            frames = source.readframes(count)
            if len(frames) != count * channels * width:
                raise ValueError("A composition part contains incomplete WAV data.")
            remaining -= count
            if width == 1:
                frames = audioop.bias(frames, width, -128)
            if channels == 2:
                frames = audioop.tomono(frames, width, 0.5, 0.5)
            if width != SAMPLE_WIDTH:
                frames = audioop.lin2lin(frames, width, SAMPLE_WIDTH)
            if rate != SAMPLE_RATE:
                frames, rate_state = audioop.ratecv(frames, SAMPLE_WIDTH, 1, rate, SAMPLE_RATE, rate_state)
            yield frames


def compose(request, runner):
    parts = validate_composition(request)
    work = Path(request["workDir"])
    work.mkdir(parents=True, exist_ok=True)
    destination = work / "preview.wav"
    pause = bytes(PAUSE_FRAMES * SAMPLE_WIDTH)

    with TemporaryDirectory(prefix="composition-", dir=work) as directory:
        staging = Path(directory)
        staged = staging / destination.name
        written = 0
        with wave.open(str(staged), "wb") as output:
            output.setparams((1, SAMPLE_WIDTH, SAMPLE_RATE, 0, "NONE", "not compressed"))
            for index, part in enumerate(parts):
                progress(f"Rendering part {index + 1} of {len(parts)}", index / len(parts))
                if part["kind"] == "pause":
                    frames = (pause,)
                else:
                    source = part.get("audioPath")
                    if part["kind"] == "speech":
                        source = render_speech(part, staging / f"part-{index:03d}", runner, index, len(parts))
                    frames = mono_frames(source)
                for buffer in frames:
                    written += len(buffer)
                    if written > MAX_PCM_BYTES:
                        raise ValueError("The rendered audio is too long. Split this composition into shorter scripts.")
                    output.writeframesraw(buffer)
        staged.replace(destination)
    progress("Audio ready", 1.0)
    return str(destination)
