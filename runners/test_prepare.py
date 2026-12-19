import io
from contextlib import redirect_stdout
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from runtime import hf_snapshot, validate


class PreparationTest(unittest.TestCase):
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
