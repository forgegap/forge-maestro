import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from runtime import validate
from voxcpm2 import (
    LORA_FILES, MIN_CUDA_BYTES, dataset_manifest, instructed_text, training_config,
    training_device_env, voxcpm_train,
)


class VoxCPM2Test(unittest.TestCase):
    def test_instruction_has_one_control_prefix(self):
        self.assertEqual(instructed_text("Welcome!", "Excited (smile), warm"), "(Excited smile , warm)Welcome!")
        self.assertEqual(instructed_text("Welcome!", "  "), "Welcome!")

    def test_clone_needs_references_but_no_epochs_or_adapter(self):
        with TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            reference = root / "clip.wav"
            reference.touch()
            request = {
                "engine": "voxcpm2", "dataDir": str(root / "engine-data"), "workDir": str(root / "job"),
                "speakerName": "Speaker", "clips": [{"text": "Hello", "path": str(reference)}],
            }
            self.assertEqual(validate(request, "train"), request)
            with patch("voxcpm2.voxcpm_weights"), patch("voxcpm2.save_reference_recordings", return_value={"neutral": {"path": str(reference), "text": "Hello"}}):
                model = voxcpm_train(request)
            self.assertEqual(model["trainingMode"], "clone")
            self.assertNotIn("adapter", model)
            synthesis = {**request, "model": model, "text": "Welcome", "language": "Auto", "instruction": "Cheerful"}
            self.assertEqual(validate(synthesis, "synthesize"), synthesis)
            with self.assertRaisesRegex(ValueError, "500 characters"):
                validate({**synthesis, "instruction": "x" * 501}, "synthesize")
            with self.assertRaisesRegex(ValueError, "epochs"):
                validate({**request, "trainingMode": "finetune"}, "train")

    def test_finetuned_voice_requires_complete_adapter_inside_storage(self):
        with TemporaryDirectory() as folder, TemporaryDirectory() as external:
            root = Path(folder).resolve()
            reference = root / "clip.wav"
            reference.touch()
            adapter = root / "adapter"
            adapter.mkdir()
            model = {
                "trainingMode": "finetune", "adapter": str(adapter),
                "references": {"neutral": {"path": str(reference), "text": "Hello"}},
            }
            request = {
                "engine": "voxcpm2", "dataDir": str(root / "engine-data"), "workDir": str(root / "job"),
                "model": model, "text": "Hello",
            }
            with self.assertRaisesRegex(ValueError, "missing file"):
                validate(request, "synthesize")
            for filename in LORA_FILES:
                (adapter / filename).write_bytes(b"adapter")
            self.assertEqual(validate(request, "synthesize"), request)
            file = Path(external) / "other.wav"
            file.touch()
            model["references"]["neutral"]["path"] = str(file)
            with self.assertRaisesRegex(ValueError, "outside its storage"):
                validate(request, "synthesize")

    def test_dataset_uses_other_reference_for_40_percent_of_examples(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            clips = [{"path": str(root / f"{i}.wav"), "text": f"Example {i}"} for i in range(5)]
            with patch("voxcpm2.normalized_recording", return_value=range(32_000)), patch.dict(sys.modules, {"soundfile": SimpleNamespace(write=Mock())}):
                manifest = dataset_manifest(clips, root / "dataset")
            rows = [json.loads(line) for line in manifest.read_text().splitlines()]
            self.assertEqual(len(rows), 5)
            conditioned = [row for row in rows if row["ref_audio"]]
            self.assertEqual(len(conditioned), 2)
            self.assertTrue(all(row["ref_audio"] != row["audio"] and row["ref_duration"] == 2 for row in conditioned))
            self.assertEqual([row["text"] for row in rows], [clip["text"] for clip in clips])
            config = training_config(root / "base", manifest, root / "checkpoints", len(rows), 3)
            self.assertEqual(config["num_iters"], 15)
            self.assertEqual(config["max_steps"], 15)
            self.assertEqual(config["batch_size"], 1)
            self.assertEqual(config["sample_rate"], 16_000)
            self.assertTrue(config["lora"]["enable_dit"])

    def test_finetuning_requires_cuda_and_chooses_largest_device(self):
        cuda = SimpleNamespace(is_available=lambda: False)
        with self.assertRaisesRegex(RuntimeError, "NVIDIA CUDA"):
            training_device_env(SimpleNamespace(cuda=cuda))
        cuda.is_available = lambda: True
        cuda.device_count = lambda: 2
        cuda.get_device_properties = lambda index: SimpleNamespace(total_memory=[12 * 1024**3, MIN_CUDA_BYTES][index])
        with patch.dict("os.environ", {"CUDA_VISIBLE_DEVICES": "0,3"}):
            self.assertEqual(training_device_env(SimpleNamespace(cuda=cuda)), {"CUDA_VISIBLE_DEVICES": "3"})


if __name__ == "__main__":
    unittest.main()
