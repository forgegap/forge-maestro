from contextlib import redirect_stdout
import io
from pathlib import Path
import shutil
import tempfile
import unittest
import wave

from narration import adjust_delivery, narration_settings
from speech import CHUNK_LIMIT, split_script, split_sentences, write_script


class SpeechTests(unittest.TestCase):
    def test_script_prefers_sentence_end_and_preserves_text(self):
        script = " ".join(f'The speaker read sentence {index} out loud.' for index in range(20))
        chunks = split_script(script)
        self.assertGreater(len(chunks), 1)
        self.assertTrue(all(len(chunk) <= CHUNK_LIMIT and chunk.endswith(".") for chunk in chunks))
        self.assertEqual(" ".join(chunks), script)

    def test_long_word_has_bounded_parts(self):
        script = "x" * (CHUNK_LIMIT * 2 + 1)
        chunks = split_script(script)
        self.assertEqual([len(chunk) for chunk in chunks], [CHUNK_LIMIT, CHUNK_LIMIT, 1])
        self.assertEqual("".join(chunks), script)

    def test_render_joins_parts_and_reports_actual_progress(self):
        import numpy as np

        script = ("One part of the spoken script. " * 19).strip()
        chunks = split_script(script)
        rendered = []

        def render(text):
            rendered.append(text)
            return np.full(100, len(rendered), dtype=np.int16), 24000

        with tempfile.TemporaryDirectory() as work, redirect_stdout(io.StringIO()) as logs:
            filename = write_script(Path(work), script, render)
            with wave.open(filename) as audio:
                self.assertEqual(audio.getframerate(), 24000)
                self.assertEqual(audio.getnchannels(), 1)
                self.assertEqual(audio.getnframes(), 100 * len(chunks) + 3600 * (len(chunks) - 1))
                self.assertEqual(np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2")[-1], len(chunks))
            self.assertIn(f"Speaking part {len(chunks)} of {len(chunks)}", logs.getvalue())
        self.assertEqual(rendered, chunks)

    def test_render_failure_does_not_replace_saved_output(self):
        def render(_):
            raise ValueError("Failed generation")

        with tempfile.TemporaryDirectory() as work, redirect_stdout(io.StringIO()):
            target = Path(work) / "preview.wav"
            target.write_bytes(b"existing")
            with self.assertRaises(ValueError):
                write_script(Path(work), "This script will fail.", render)
            self.assertEqual(target.read_bytes(), b"existing")
            self.assertEqual(list(Path(work).iterdir()), [target])

    def test_sentence_pauses_skip_titles_and_decimals(self):
        self.assertEqual(
            list(split_sentences('Dr. Rivera read 3.5 pages. “Next!” 一句话。再见！')),
            ['Dr. Rivera read 3.5 pages.', '“Next!”', '一句话。', '再见！'],
        )

    def test_requested_sentence_pause_counts_the_model_silence(self):
        import numpy as np

        rate = 24000
        speech = np.full(1200, 1000, dtype=np.int16)
        chunks = iter([
            np.concatenate((speech, np.zeros(1200, dtype=np.int16))),
            np.concatenate((np.zeros(600, dtype=np.int16), speech)),
        ])
        rendered = []

        def render(text):
            rendered.append(text)
            return next(chunks), rate

        with tempfile.TemporaryDirectory() as work, redirect_stdout(io.StringIO()):
            filename = write_script(
                Path(work), "Let’s begin. Keep going!", render, narration={"pauseMs": 300},
            )
            with wave.open(filename) as audio:
                self.assertEqual(audio.getnframes(), 1200 + 7200 + 1200)
                result = np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2")
                self.assertTrue(np.all(result[1200:8400] == 0))
                self.assertTrue(np.all(result[8400:] == 1000))
        self.assertEqual(rendered, ["Let’s begin.", "Keep going!"])

    def test_narration_validation_preserves_defaults_and_rejects_invalid_numbers(self):
        default = narration_settings({})
        self.assertFalse(default.needs_audio_filter)
        self.assertEqual(default.pause_ms, 0)
        for request in (
            None, [], {"speed": False}, {"speed": 1.51}, {"speed": float("nan")},
            {"energy": 1.2}, {"energy": True}, {"pauseMs": -1}, {"pauseMs": 1001},
        ):
            with self.subTest(request=request), self.assertRaises(ValueError):
                narration_settings(request)

    @unittest.skipUnless(shutil.which("ffmpeg"), "requires the local FFmpeg executable")
    def test_speed_and_energy_are_independent_in_the_rendered_audio(self):
        import numpy as np

        rate = 24000
        tone = (4000 * np.sin(2 * np.pi * 440 * np.arange(rate) / rate)).astype(np.int16)[:, None]
        ffmpeg = shutil.which("ffmpeg")
        faster = adjust_delivery(tone, rate, narration_settings({"speed": 1.25}), ffmpeg)
        brighter = adjust_delivery(tone, rate, narration_settings({"energy": 2}), ffmpeg)

        def frequency(audio):
            samples = audio[:, 0]
            return rate * np.argmax(np.abs(np.fft.rfft(samples))) / len(samples)

        self.assertAlmostEqual(len(faster) / rate, 0.8, delta=0.04)
        self.assertAlmostEqual(frequency(faster), 440, delta=3)
        self.assertAlmostEqual(len(brighter) / rate, 1.0, delta=0.04)
        self.assertAlmostEqual(frequency(brighter), 440 * 2 ** (0.9 / 12), delta=4)
        self.assertLess(np.max(np.abs(brighter)), 0.3)


if __name__ == "__main__":
    unittest.main()
