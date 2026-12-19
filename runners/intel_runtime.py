"""Provision an app-local CPU runtime for Intel Macs."""

import hashlib
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import urllib.request
import zipfile


PIXI_BUILD = "pixi-0.87.0-hb7e6228_0"
PIXI_URL = f"https://conda.anaconda.org/conda-forge/osx-64/{PIXI_BUILD}.conda"
PIXI_SHA256 = "3ea29b1d6a41652774c3c73bb436a3b7f097f65b17ff86559087d1f9732e9cc6"
PYTHON_ENV = "intel-python312-v1"
WORKSPACE = """[workspace]
name = "forge-maestro-intel-qwen"
channels = ["https://conda.anaconda.org/conda-forge"]
platforms = ["osx-64"]

[dependencies]
python = "3.12.*"
pytorch = { version = "==2.14.1", build = "cpu_generic*" }
torchaudio = "==2.11.1"
numba = "==0.68.1"
llvmlite = "==0.50.0"
"""
PIP_PACKAGES = (
    "qwen-tts==0.1.1", "torch==2.14.1", "torchaudio==2.11.1", "numba==0.68.1", "llvmlite==0.50.0",
)


def is_intel_mac():
    return sys.platform == "darwin" and platform.machine() == "x86_64"


def install_pixi(archive, executable):
    with archive.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != PIXI_SHA256:
            raise RuntimeError("The Intel Mac runtime download failed verification.")
    payload = archive.with_name("pixi.tar.zst")
    with zipfile.ZipFile(archive) as bundle:
        with bundle.open(f"pkg-{PIXI_BUILD}.tar.zst") as source, payload.open("xb") as destination:
            shutil.copyfileobj(source, destination)
    with executable.open("xb") as destination:
        subprocess.run(
            ["/usr/bin/tar", "-xOf", str(payload), "bin/pixi"],
            stdout=destination, check=True, timeout=60,
        )
    executable.chmod(0o700)


def pixi_for(cache, progress):
    executable = cache / PIXI_BUILD
    if executable.is_file() and os.access(executable, os.X_OK):
        return executable
    progress("Downloading the Intel Mac runtime installer")
    with TemporaryDirectory(dir=cache) as temp:
        archive = Path(temp) / "pixi.conda"
        with urllib.request.urlopen(PIXI_URL, timeout=90) as response, archive.open("wb") as file:
            shutil.copyfileobj(response, file)
        staged = Path(temp) / "pixi"
        install_pixi(archive, staged)
        staged.replace(executable)
    return executable


def qwen_runtime_for(cache, uv, launch, progress):
    workspace = cache / PYTHON_ENV
    python = workspace / ".pixi" / "envs" / "default" / "bin" / "python"
    marker = workspace / ".maestro-ready"
    if python.is_file() and marker.is_file():
        return python
    pixi = pixi_for(cache, progress)
    workspace.mkdir(mode=0o700, exist_ok=True)
    manifest = workspace / "pixi.toml"
    manifest.write_text(WORKSPACE, encoding="utf-8")
    progress("Preparing the Intel Mac CPU runtime")
    launch(
        [pixi, "install", "--no-config", "--no-progress", "--manifest-path", manifest],
        cwd=workspace,
        env={
            "PIXI_CACHE_DIR": str(cache / "pixi-cache"),
            "PIXI_HOME": str(cache / "pixi-home"),
            "PIXI_NO_TELEMETRY": "1",
        },
    )
    launch(
        [uv, "--no-config", "pip", "install", "--python", python, *PIP_PACKAGES],
        cwd=workspace,
        env={"UV_CACHE_DIR": str(cache / "uv-cache")},
    )
    progress("Checking the Intel Mac CPU runtime")
    launch([python, "-c", "import qwen_tts; from qwen_tts import Qwen3TTSModel"], cwd=workspace)
    marker.touch()
    return python
