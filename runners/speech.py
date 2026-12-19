"""Split script text for speech and stream the rendered parts into one WAV."""

from contextlib import ExitStack
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from narration import adjust_delivery, find_ffmpeg, narration_settings
from runtime import progress


CHUNK_LIMIT = 280
MAX_WAV_BYTES = 192 * 1024 * 1024
PARAGRAPH_END = re.compile(r"\n[ \t\r]*\n")
SENTENCE_END = re.compile(r"""[.!?…]['"”’）)\]]*(?=\s)|[。！？]""")
FULL_SENTENCE_END = re.compile(r"""[.!?…]+['"”’）)\]]*(?=\s|$)|[。！？]+['"”’）)\]]*""")
SHORT_FORM = re.compile(r"\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|[a-z])\.$", re.IGNORECASE)
CLAUSE_END = re.compile(r"[,;:—](?=\s)")
WORD_END = re.compile(r"\s")


def split_script(script):
    remaining = script.strip()
    parts = []
    while len(remaining) > CHUNK_LIMIT:
        # Include the character after the limit so punctuation at the limit can see its following space.
        window = remaining[:CHUNK_LIMIT + 1]
        limit = CHUNK_LIMIT
        for pattern in (PARAGRAPH_END, SENTENCE_END, CLAUSE_END, WORD_END):
            ends = [m.end() for m in pattern.finditer(window) if CHUNK_LIMIT // 2 <= m.end() <= CHUNK_LIMIT]
            if ends:
                limit = ends[-1]
                break
        parts.append(remaining[:limit].rstrip())
        remaining = remaining[limit:].lstrip()
    if remaining:
        parts.append(remaining)
    return parts


def split_sentences(script):
    start = 0
    for boundary in FULL_SENTENCE_END.finditer(script):
        end = boundary.end()
        if SHORT_FORM.search(script[max(start, end - 12):end]):
            continue
        sentence = script[start:end].strip()
        if sentence:
            yield sentence
        start = end
    if remainder := script[start:].strip():
        yield remainder


def speech_parts(script, pause_ms):
    if not pause_ms:
        return [(text, False) for text in split_script(script)]
    return [
        (text, index == 0)
        for sentence in split_sentences(script)
        for index, text in enumerate(split_script(sentence))
    ]


def quiet_edges(audio):
    import numpy as np

    threshold = 0.003
    if np.issubdtype(audio.dtype, np.signedinteger):
        threshold *= -np.iinfo(audio.dtype).min
    active = np.flatnonzero(np.any(np.abs(audio.astype(np.float32, copy=False)) > threshold, axis=1))
    if not active.size:
        return len(audio), len(audio)
    return int(active[0]), len(audio) - int(active[-1]) - 1


def write_script(work, script, render, *, narration=None, data_dir=None):
    import numpy as np
    import soundfile as sf

    settings = narration_settings({} if narration is None else narration)
    parts = speech_parts(script, settings.pause_ms)
    if not parts:
        raise ValueError("Enter text to synthesize.")
    ffmpeg = find_ffmpeg(data_dir) if settings.needs_audio_filter else None
    destination = work / "preview.wav"
    with TemporaryDirectory(dir=work) as temporary:
        staged = Path(temporary) / destination.name
        with ExitStack() as stack:
            output = None
            trailing = 0
            for index, (text, sentence_start) in enumerate(parts):
                stage = "Speaking" if len(parts) == 1 else f"Speaking part {index + 1} of {len(parts)}"
                progress(stage, 0.98 * index / len(parts))
                audio, sample_rate = render(text)
                audio = np.asarray(audio)
                if audio.ndim == 1:
                    audio = audio[:, None]
                if audio.ndim != 2 or not audio.size or not np.all(np.isfinite(audio)):
                    raise ValueError(f"The model returned invalid audio for part {index + 1}.")
                channels = audio.shape[1]
                if ffmpeg:
                    audio = adjust_delivery(audio, sample_rate, settings, ffmpeg)
                if output is None:
                    output = stack.enter_context(sf.SoundFile(
                        staged, mode="w", samplerate=sample_rate, channels=channels, subtype="PCM_16",
                    ))
                elif output.samplerate != sample_rate or output.channels != channels:
                    raise ValueError(f"Audio format changed in part {index + 1}.")
                leading, next_trailing = quiet_edges(audio) if settings.pause_ms else (0, 0)
                if index and sentence_start:
                    pause = max(0, round(sample_rate * settings.pause_ms / 1000) - trailing - leading)
                else:
                    pause = round(sample_rate * 0.15) if index else 0
                if (output.tell() + pause + len(audio)) * channels * 2 + 44 > MAX_WAV_BYTES:
                    raise ValueError("The rendered audio is too long. Split the script into shorter sections.")
                if pause:
                    output.write(np.zeros((pause, channels), dtype=np.int16))
                output.write(audio)
                trailing = next_trailing
        staged.replace(destination)
    return str(destination)
