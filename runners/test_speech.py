from contextlib import redirect_stdout
import io
from pathlib import Path
import tempfile
import unittest
import wave

from speech import CHUNK_LIMIT, split_script, write_script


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


if __name__ == "__main__":
    unittest.main()
