"""Validate narration settings and adjust the rendered speech locally."""

from dataclasses import dataclass
import os
from pathlib import Path
import shutil
import subprocess


ENCODER_FLAGS = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0


@dataclass(frozen=True)
class Narration:
    speed: float = 1.0
    energy: int = 0
    pause_ms: int = 0

    @property
    def needs_audio_filter(self):
        return self.speed != 1 or self.energy != 0


def narration_settings(value):
    if not isinstance(value, dict):
        raise ValueError("Choose valid narration settings.")
    speed = value.get("speed", 1.0)
    energy = value.get("energy", 0)
    pause_ms = value.get("pauseMs", 0)
    if type(speed) not in (int, float) or not 0.75 <= speed <= 1.5:
        raise ValueError("Choose a narration speed between 0.75× and 1.5×.")
    if type(energy) is not int or not -2 <= energy <= 2:
        raise ValueError("Choose a narration energy between −2 and +2.")
    if type(pause_ms) is not int or not 0 <= pause_ms <= 1000:
        raise ValueError("Choose a sentence pause between 0 and 1,000 ms.")
    return Narration(speed, energy, pause_ms)


def find_ffmpeg(data_dir):
    if executable := shutil.which("ffmpeg"):
        return executable
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        pass

    # Use the same pinned encoder and cache as the desktop audio export.
    cache = Path(data_dir) / "runtimes" / "audio-export" / "uv-cache"
    cache.mkdir(parents=True, exist_ok=True, mode=0o700)
    uv = os.environ.get("MAESTRO_UV") or shutil.which("uv")
    if not uv:
        raise RuntimeError("ForgeMaestro could not prepare the local audio encoder.")
    args = [
        "--no-project", "--python", "3.12", "--with", "imageio-ffmpeg==0.6.0", "--",
        "python", "-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())",
    ]
    for options in (["--offline"], []):
        result = subprocess.run(
            [uv, "run", *options, *args], capture_output=True, text=True,
            env={**os.environ, "UV_CACHE_DIR": str(cache)},
            creationflags=ENCODER_FLAGS,
        )
        executable = Path(result.stdout.strip())
        if result.returncode == 0 and executable.is_absolute() and executable.is_file():
            return str(executable)
    raise RuntimeError("ForgeMaestro could not prepare the local audio encoder.")


def adjust_delivery(audio, sample_rate, settings, ffmpeg):
    import numpy as np

    channels = audio.shape[1]
    # asetrate changes pitch and pace together. Compensate its pace in atempo
    # so Energy does not change the delivery speed chosen by the listener.
    filters = []
    pitch_rate = sample_rate
    if settings.energy:
        pitch_rate = round(sample_rate * 2 ** (settings.energy * 0.45 / 12))
        filters.extend([
            f"asetrate={pitch_rate}", f"aresample={sample_rate}",
            f"equalizer=f=2600:t=q:w=0.9:g={settings.energy * 0.8:.3f}",
        ])
    tempo = settings.speed * sample_rate / pitch_rate
    if abs(tempo - 1.0) > 0.000001:
        filters.append(f"atempo={tempo:.8f}")

    source = audio.astype("<f4")
    if np.issubdtype(audio.dtype, np.signedinteger):
        source /= -np.iinfo(audio.dtype).min
    result = subprocess.run([
        ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin",
        "-f", "f32le", "-ar", str(sample_rate), "-ac", str(channels), "-i", "pipe:0",
        "-af", ",".join(filters), "-f", "f32le", "pipe:1",
    ], input=source.tobytes(), capture_output=True, creationflags=ENCODER_FLAGS)
    if result.returncode or not result.stdout or len(result.stdout) % (4 * channels):
        raise RuntimeError("ForgeMaestro could not apply the narration settings to this audio.")
    adjusted = np.frombuffer(result.stdout, dtype="<f4").reshape(-1, channels)
    if not np.all(np.isfinite(adjusted)):
        raise ValueError("The narration settings returned invalid audio.")
    peak = np.max(np.abs(adjusted))
    return adjusted * (0.999 / peak) if peak > 0.999 else adjusted
