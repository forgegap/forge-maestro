"""Verify and stage Kokoro 82M's fixed v1.0 ONNX and preset voice assets."""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import tempfile
from urllib.request import urlopen


RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
WEIGHTS = {
    "kokoro-v1.0.onnx": (325_505_369, "beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a"),
    "voices-v1.0.bin": (28_214_398, "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"),
}
PRESET_VOICES = frozenset(("af_sarah", "af_heart", "am_michael", "am_adam", "bf_emma", "bm_george"))
BUFFER_BYTES = 1024 * 1024


def matches(path, size, digest):
    if path.is_symlink() or not path.is_file() or path.stat().st_size != size:
        return False
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == digest


def copy_verified(source, destination, size, digest):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as file:
            temporary = Path(file.name)
            checksum = hashlib.sha256()
            remaining = size
            while chunk := source.read(min(BUFFER_BYTES, remaining + 1)):
                remaining -= len(chunk)
                if remaining < 0:
                    break
                checksum.update(chunk)
                file.write(chunk)
        if remaining or checksum.hexdigest() != digest:
            raise ValueError(f"Kokoro's {destination.name} did not match the pinned size and checksum.")
        temporary.replace(destination)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def stage_assets(directory, *, seed=None):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    for name, (size, digest) in WEIGHTS.items():
        destination = directory / name
        if matches(destination, size, digest):
            continue
        if seed is not None:
            asset = Path(seed) / name
            if asset.is_symlink() or not asset.is_file():
                raise FileNotFoundError(f"The Kokoro preload folder is missing {name}.")
            with asset.open("rb") as source:
                copy_verified(source, destination, size, digest)
        else:
            with urlopen(f"{RELEASE}/{name}", timeout=90) as source:
                copy_verified(source, destination, size, digest)
    return directory / "kokoro-v1.0.onnx", directory / "voices-v1.0.bin"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=Path)
    options = parser.parse_args()
    stage_assets(options.output, seed=options.seed)
    print(f"Kokoro assets verified in {options.output}")
