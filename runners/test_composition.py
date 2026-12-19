from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest
import wave

from composition import PAUSE_FRAMES, compose, validate_composition
from runtime import QWEN_LANGUAGES, validate


WORKER = """\
import json
from pathlib import Path
import struct
import sys
import wave

assert sys.argv[1:3] == ["synthesize", "--request"]
request = json.loads(Path(sys.argv[3]).read_text())
destination = Path(request["workDir"]) / "voice.wav"
if request["engine"] == "qwen":
    assert request["language"] == "Spanish"
    rate, channels, frame, count = 24000, 1, (1200,), 240
else:
    assert request["engine"] == "gpt-sovits"
    assert request["style"] == "neutral"
    rate, channels, frame, count = 32000, 2, (2400, 1200), 320
with wave.open(str(destination), "wb") as output:
    output.setparams((channels, 2, rate, 0, "NONE", "not compressed"))
    output.writeframes(struct.pack("<" + "h" * channels, *frame) * count)
print(json.dumps({"type": "progress", "stage": "Speaking sample", "progress": 0.5}))
print(json.dumps({"type": "result", "audioPath": str(destination)}))
"""


class CompositionTest(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name).resolve()
        self.work = self.root / "job"
        self.work.mkdir()
        self.runner = self.root / "runner.py"
        self.runner.write_text(WORKER)
        self.checkpoint = self.root / "checkpoint"
        self.checkpoint.mkdir()

    def request(self, *parts):
        return {"dataDir": str(self.root / "engine-data"), "workDir": str(self.work), "parts": list(parts)}

    def qwen(self):
        return {
            "kind": "speech", "engine": "qwen", "text": "Buenos días.",
            "model": {"checkpoint": str(self.checkpoint), "speaker": "voice"}, "language": "Spanish",
        }

    def effect(self):
        destination = self.work / "laugh.wav"
        with wave.open(str(destination), "wb") as output:
            output.setparams((2, 2, 48000, 0, "NONE", "not compressed"))
            output.writeframes(struct.pack("<hh", 4800, 2400) * 480)
        return {"kind": "effect", "audioPath": str(destination)}

    def test_mixed_parts_preserve_order_rate_channels_and_pause(self):
        acoustic = self.root / "acoustic.pth"
        semantic = self.root / "semantic.ckpt"
        for path in (acoustic, semantic):
            path.touch()
        second = {
            "kind": "speech", "engine": "gpt-sovits", "style": "neutral", "text": "Good morning.",
            "model": {"acoustic": str(acoustic), "semantic": str(semantic)},
        }
        request = self.request(self.qwen(), {"kind": "pause"}, self.effect(), second)
        with redirect_stdout(io.StringIO()) as log:
            result = compose(request, self.runner)
        with wave.open(result, "rb") as audio:
            self.assertEqual((audio.getnchannels(), audio.getsampwidth(), audio.getframerate()), (1, 2, 24000))
            count = audio.getnframes()
            self.assertEqual(count, 3 * 240 + PAUSE_FRAMES)
            values = struct.unpack(f"<{count}h", audio.readframes(count))
        self.assertEqual(values, (1200,) * 240 + (0,) * PAUSE_FRAMES + (3600,) * 240 + (1800,) * 240)
        events = [json.loads(line) for line in log.getvalue().splitlines()]
        self.assertTrue(all(event["type"] == "progress" for event in events))
        self.assertIn({"type": "progress", "stage": "Part 4 of 4: Speaking sample", "progress": 0.875}, events)

    def test_effect_path_must_stay_in_job(self):
        other = self.root / "outside.wav"
        other.touch()
        with self.assertRaisesRegex(ValueError, "outside its storage"):
            validate_composition(self.request({"kind": "effect", "audioPath": str(other)}))

    def test_partial_composition_does_not_replace_audio(self):
        bad = self.work / "invalid.wav"
        bad.write_bytes(b"")
        destination = self.work / "preview.wav"
        destination.write_bytes(b"existing audio")
        with redirect_stdout(io.StringIO()), self.assertRaises((EOFError, wave.Error)):
            compose(self.request({"kind": "pause"}, {"kind": "effect", "audioPath": str(bad)}), self.runner)
        self.assertEqual(destination.read_bytes(), b"existing audio")
        self.assertEqual(set(self.work.iterdir()), {destination, bad})

    def test_language_and_script_limits(self):
        request = {**self.qwen(), "dataDir": str(self.root), "workDir": str(self.work)}
        for language in QWEN_LANGUAGES:
            self.assertEqual(validate({**request, "language": language}, "synthesize")["language"], language)
        with self.assertRaisesRegex(ValueError, "Qwen synthesis language"):
            validate({**request, "language": "Swahili"}, "synthesize")
        with self.assertRaisesRegex(ValueError, "English"):
            validate({**request, "engine": "f5"}, "synthesize")
        long_part = {**self.qwen(), "text": "a" * 11000}
        with self.assertRaisesRegex(ValueError, "spoken characters"):
            validate_composition(self.request(long_part, long_part))
        with self.assertRaisesRegex(ValueError, "200"):
            validate_composition(self.request(*([{"kind": "pause"}] * 201)))
