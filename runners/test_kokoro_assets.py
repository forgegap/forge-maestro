"""Kokoro staging and closed preset validation without model downloads."""

import hashlib
import io
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import kokoro_assets
from runtime import validate


class KokoroAssetsTests(unittest.TestCase):
    def setUp(self):
        self.temporary = TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.payloads = {"kokoro-v1.0.onnx": b"test model", "voices-v1.0.bin": b"test voices"}
        sizes = {name: (len(body), hashlib.sha256(body).hexdigest()) for name, body in self.payloads.items()}
        self.enterContext(patch.object(kokoro_assets, "WEIGHTS", sizes))

    def test_valid_seed_populates_cache_and_cached_weights_work_offline(self):
        seed = self.root / "seed"
        seed.mkdir()
        for name, body in self.payloads.items():
            (seed / name).write_bytes(body)
        with patch.object(kokoro_assets, "urlopen", side_effect=AssertionError("network must stay unused")):
            destination = self.root / "weights"
            model, voices = kokoro_assets.stage_assets(destination, seed=seed)
            self.assertEqual(model.read_bytes(), self.payloads[model.name])
            self.assertEqual(voices.read_bytes(), self.payloads[voices.name])
            self.assertEqual(kokoro_assets.stage_assets(destination), (model, voices))

    def test_packaged_model_archive_populates_an_empty_cache(self):
        seed = self.root / "seed"
        seed.mkdir()
        for name, body in self.payloads.items():
            (seed / name).write_bytes(body)
        archive = self.root / "package" / "kokoro.zip"
        with patch.object(kokoro_assets, "urlopen", side_effect=AssertionError("network must stay unused")):
            kokoro_assets.package_assets(archive, seed=seed)
            paths = kokoro_assets.stage_assets(self.root / "empty-install", seed=archive)
        self.assertEqual({path.name: path.read_bytes() for path in paths}, self.payloads)

    def test_bad_download_cannot_replace_files_or_leave_partial_assets(self):
        destination = self.root / "weights"
        destination.mkdir()
        existing = destination / "kokoro-v1.0.onnx"
        existing.write_bytes(b"old model!")
        for bad_data in (b"bad!", b"b" * 10, b"b" * 50):
            with self.subTest(bad_data=bad_data):
                with patch.object(kokoro_assets, "urlopen", return_value=io.BytesIO(bad_data)):
                    with self.assertRaisesRegex(ValueError, "pinned size and checksum"):
                        kokoro_assets.stage_assets(destination)
                self.assertEqual(existing.read_bytes(), b"old model!")
                self.assertEqual(list(destination.iterdir()), [existing])

    def test_preset_engine_rejects_non_preset_identifiers_and_training(self):
        request = {
            "engine": "kokoro", "dataDir": str(self.root), "workDir": str(self.root / "jobs"),
            "text": "A local preview", "language": "English", "model": {"voice": "af_sarah"},
        }
        self.assertEqual(validate(request, "synthesize")["model"], {"voice": "af_sarah"})
        for voice in (["af_sarah"], "../custom", "unsupported"):
            with self.subTest(voice=voice), self.assertRaisesRegex(ValueError, "supported Kokoro voice"):
                validate({**request, "model": {"voice": voice}}, "synthesize")
        with self.assertRaisesRegex(ValueError, "do not support training"):
            validate(request, "train")


if __name__ == "__main__":
    unittest.main()
