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
    training_device_env, voxcpm_train, voxcpm_synthesize, playback_device,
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

    def test_finetuning_exports_only_adapter_files(self):
        with TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            request = {
                "engine": "voxcpm2", "dataDir": str(root / "engine-data"), "workDir": str(root / "job"),
                "speakerName": "Speaker", "clips": [{"text": "Hello"}], "epochs": 3, "trainingMode": "finetune",
            }
            references = {"neutral": {"path": str(root / "reference.wav"), "text": "Hello"}}

            def trainer(args, **options):
                config = json.loads(Path(args[-1]).read_text())
                self.assertEqual(config["num_iters"], 3)
                self.assertEqual(options["env"]["CUDA_VISIBLE_DEVICES"], "1")
                final = Path(config["save_path"]) / "step_0000003"
                final.mkdir(parents=True)
                for name in (*LORA_FILES, "optimizer.pth"):
                    (final / name).write_bytes(b"checkpoint")

            with (
                patch.dict(sys.modules, {"torch": SimpleNamespace(), "yaml": SimpleNamespace(safe_dump=json.dumps)}),
                patch("voxcpm2.training_device_env", return_value={"CUDA_VISIBLE_DEVICES": "1"}),
                patch("voxcpm2.voxcpm_weights", return_value=root / "base"),
                patch("voxcpm2.source_for", return_value=root / "source"),
                patch("voxcpm2.save_reference_recordings", return_value=references),
                patch("voxcpm2.dataset_manifest", return_value=root / "dataset.jsonl"),
                patch("voxcpm2.launch", side_effect=trainer),
            ):
                model = voxcpm_train(request)
            self.assertEqual(model["trainingMode"], "finetune")
            self.assertEqual(sorted(file.name for file in Path(model["adapter"]).iterdir()), sorted(LORA_FILES))

    def test_finetuned_playback_loads_adapter_and_uses_native_instruction(self):
        with TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            adapter = root / "adapter"
            adapter.mkdir()
            (adapter / LORA_FILES[0]).write_bytes(b"weights")
            (adapter / LORA_FILES[1]).write_text(json.dumps({"lora_config": {"r": 32}}))
            reference = root / "reference.wav"
            reference.touch()
            model = {
                "trainingMode": "finetune", "adapter": str(adapter),
                "references": {"neutral": {"path": str(reference), "text": "Hello"}},
            }
            request = {
                "engine": "voxcpm2", "dataDir": str(root / "engine-data"), "workDir": str(root / "job"),
                "model": model, "text": "Welcome!", "instruction": "Excited",
            }
            voice = SimpleNamespace(
                tts_model=SimpleNamespace(sample_rate=48_000, load_lora_weights=Mock(return_value=(["lora_A"], []))),
                generate=Mock(return_value=[1]),
            )
            factory = Mock(return_value=voice)
            config = Mock(return_value={"r": 32})

            def write_script(work, text, render, **kwargs):
                self.assertEqual(render(text), ([1], 48_000))
                return str(work / "preview.wav")

            with (
                patch.dict(sys.modules, {
                    "soundfile": SimpleNamespace(write=Mock()),
                    "torch": SimpleNamespace(
                        cuda=SimpleNamespace(is_available=lambda: False),
                        backends=SimpleNamespace(mps=SimpleNamespace(is_available=lambda: True)),
                    ),
                    "voxcpm": SimpleNamespace(VoxCPM=SimpleNamespace(from_pretrained=factory)),
                    "voxcpm.model.voxcpm2": SimpleNamespace(LoRAConfig=config),
                }),
                patch("voxcpm2.source_for", return_value=root / "source"),
                patch("voxcpm2.voxcpm_weights", return_value=root / "base"),
                patch("voxcpm2.normalized_recording", return_value=[0]),
                patch("voxcpm2.write_script", side_effect=write_script),
                patch.object(sys, "path", list(sys.path)),
            ):
                self.assertEqual(voxcpm_synthesize(request), str(root / "job" / "preview.wav"))
            self.assertEqual(factory.call_args.kwargs["lora_config"], {"r": 32})
            self.assertEqual(factory.call_args.kwargs["device"], "mps")
            self.assertEqual(voice.tts_model.load_lora_weights.call_args.args[0], str(adapter / LORA_FILES[0]))
            self.assertEqual(voice.generate.call_args.kwargs["text"], "(Excited)Welcome!")
            self.assertIn("reference_wav_path", voice.generate.call_args.kwargs)

    def test_finetuning_chooses_largest_cuda_device_or_high_memory_mps(self):
        cuda = SimpleNamespace(is_available=lambda: False)
        mps = SimpleNamespace(is_available=lambda: False)
        torch = SimpleNamespace(cuda=cuda, backends=SimpleNamespace(mps=mps))
        with self.assertRaisesRegex(RuntimeError, "NVIDIA CUDA"):
            training_device_env(torch)
        mps.is_available = lambda: True
        with patch("voxcpm2.sys.platform", "darwin"), patch("voxcpm2.os.sysconf", side_effect=[32 * 1024**3 // 4096, 4096]):
            with self.assertRaisesRegex(RuntimeError, "64 GB"):
                training_device_env(torch)
        with patch("voxcpm2.sys.platform", "darwin"), patch("voxcpm2.os.sysconf", side_effect=[64 * 1024**3 // 4096, 4096]):
            self.assertEqual(training_device_env(torch), {})
        cuda.is_available = lambda: True
        cuda.device_count = lambda: 2
        cuda.get_device_properties = lambda index: SimpleNamespace(total_memory=[12 * 1024**3, MIN_CUDA_BYTES][index])
        self.assertEqual(playback_device(SimpleNamespace(cuda=cuda)), "cuda:1")
        with patch.dict("os.environ", {"CUDA_VISIBLE_DEVICES": "0,3"}):
            self.assertEqual(training_device_env(SimpleNamespace(cuda=cuda)), {"CUDA_VISIBLE_DEVICES": "3"})
        cuda.get_device_properties = lambda index: SimpleNamespace(total_memory=4 * 1024**3)
        self.assertEqual(playback_device(SimpleNamespace(cuda=cuda, backends=SimpleNamespace(mps=SimpleNamespace(is_available=lambda: False)))), "cpu")


if __name__ == "__main__":
    unittest.main()
