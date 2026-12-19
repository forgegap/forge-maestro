import hashlib
import io
import os
from contextlib import redirect_stdout
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
import zipfile

from intel_runtime import install_pixi, PIXI_BUILD, qwen_runtime_for
from runtime import hf_snapshot, runtime_for, validate


class PreparationTest(unittest.TestCase):
    def test_intel_mac_routes_qwen_to_its_cpu_runtime(self):
        with TemporaryDirectory() as folder, patch("runtime.is_intel_mac", return_value=True):
            work = Path(folder).resolve()
            request = {"engine": "qwen", "dataDir": str(work), "workDir": str(work)}
            interpreter = work / "python"
            with (patch.dict(os.environ, {"MAESTRO_UV": "/app/uv", "MAESTRO_QWEN_PYTHON": ""}),
                  patch("runtime.source_for"),
                  patch("runtime.qwen_runtime_for", return_value=interpreter) as provision):
                self.assertEqual(runtime_for(request), interpreter)
                self.assertEqual(provision.call_args.args[:2], (work / "runtimes" / "qwen", "/app/uv"))
                with self.assertRaisesRegex(RuntimeError, "Choose Qwen3-TTS"):
                    runtime_for({**request, "engine": "f5"})

    def test_installs_and_checks_intel_qwen_before_marking_runtime_ready(self):
        with TemporaryDirectory() as folder:
            cache = Path(folder).resolve()
            workspace = cache / "intel-python312-v1"
            python = workspace / ".pixi" / "envs" / "default" / "bin" / "python"
            marker = workspace / ".maestro-ready"
            pixi = cache / PIXI_BUILD

            def launch(argv, **_options):
                self.assertFalse(marker.exists())
                if argv[0] == pixi:
                    python.parent.mkdir(parents=True)
                    python.touch()

            command = Mock(side_effect=launch)
            with patch("intel_runtime.pixi_for", return_value=pixi):
                self.assertEqual(qwen_runtime_for(cache, "/app/uv", command, Mock()), python)
                self.assertEqual(qwen_runtime_for(cache, "/app/uv", command, Mock()), python)
            self.assertTrue(marker.exists())
            self.assertEqual(command.call_count, 3)
            self.assertEqual(command.call_args_list[0].args[0][:4], [pixi, "install", "--no-config", "--no-progress"])
            self.assertIn("torch==2.14.1", command.call_args_list[1].args[0])
            self.assertIn("Qwen3TTSModel", command.call_args_list[2].args[0][-1])

    def test_intel_runtime_installer_rejects_bad_archive_checksum(self):
        with TemporaryDirectory() as folder:
            cache = Path(folder).resolve()
            archive = cache / "payload.conda"
            executable = cache / "pixi"
            archive.write_bytes(b"unexpected download")
            with self.assertRaisesRegex(RuntimeError, "failed verification"):
                install_pixi(archive, executable)
            self.assertFalse(executable.exists())

    def test_intel_runtime_installer_rejects_archive_missing_payload(self):
        with TemporaryDirectory() as folder:
            cache = Path(folder).resolve()
            archive = cache / "payload.conda"
            executable = cache / "pixi"
            with zipfile.ZipFile(archive, "w") as package:
                package.writestr("other-file", "data")
            checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
            with patch("intel_runtime.PIXI_SHA256", checksum):
                with self.assertRaises(KeyError):
                    install_pixi(archive, executable)
            self.assertFalse(executable.exists())

    def test_prepare_does_not_require_training_or_synthesis_input(self):
        with TemporaryDirectory() as folder:
            work = str(Path(folder).resolve())
            request = {"engine": "qwen", "dataDir": work, "workDir": work}
            self.assertEqual(validate(request, "prepare"), request)

    def test_preparation_repairs_missing_weights_and_reuses_them_next_time(self):
        def download(**options):
            destination = options["local_dir"]
            destination.mkdir(parents=True, exist_ok=True)
            (destination / "asset.bin").write_bytes(b"weight")

        with TemporaryDirectory() as folder, redirect_stdout(io.StringIO()):
            work = Path(folder).resolve()
            request = {"engine": "qwen", "dataDir": str(work), "workDir": str(work)}
            cache = work / "runtimes" / "qwen" / "weights" / "test"
            cache.mkdir(parents=True)
            (cache / ".maestro-revision").touch()
            downloader = Mock(side_effect=download)
            with patch.dict(sys.modules, {"huggingface_hub": SimpleNamespace(snapshot_download=downloader)}):
                for _ in range(2):
                    self.assertEqual(hf_snapshot(request, "test", "owner/model", "revision", ["asset.bin"], ["asset.bin"]), cache)
                downloader.assert_called_once()
