"""Split script text for speech and stream the rendered parts into one WAV."""

from contextlib import ExitStack
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from runtime import progress


CHUNK_LIMIT = 280
PARAGRAPH_END = re.compile(r"\n[ \t\r]*\n")
SENTENCE_END = re.compile(r"""[.!?…]['"”’）)\]]*(?=\s)|[。！？]""")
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


def write_script(work, script, render):
    import numpy as np
    import soundfile as sf

    parts = split_script(script)
    if not parts:
        raise ValueError("Enter text to synthesize.")
    destination = work / "preview.wav"
    with TemporaryDirectory(dir=work) as temporary:
        staged = Path(temporary) / destination.name
        with ExitStack() as stack:
            output = None
            for index, text in enumerate(parts):
                stage = "Speaking" if len(parts) == 1 else f"Speaking part {index + 1} of {len(parts)}"
                progress(stage, 0.98 * index / len(parts))
                audio, sample_rate = render(text)
                audio = np.asarray(audio)
                if audio.ndim == 1:
                    audio = audio[:, None]
                if audio.ndim != 2 or not audio.size or not np.all(np.isfinite(audio)):
                    raise ValueError(f"The model returned invalid audio for part {index + 1}.")
                channels = audio.shape[1]
                if output is None:
                    output = stack.enter_context(sf.SoundFile(
                        staged, mode="w", samplerate=sample_rate, channels=channels, subtype="PCM_16",
                    ))
                elif output.samplerate != sample_rate or output.channels != channels:
                    raise ValueError(f"Audio format changed in part {index + 1}.")
                if index:
                    output.write(np.zeros((round(sample_rate * 0.15), channels), dtype=np.int16))
                output.write(audio)
        staged.replace(destination)
    return str(destination)
