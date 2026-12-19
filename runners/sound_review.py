"""Recognize likely environmental sounds in saved PCM takes using local YAMNet."""
import json
import sys
import wave
from pathlib import Path

import numpy as np
from ai_edge_litert.interpreter import Interpreter


SAMPLE_RATE = 16_000
WINDOW = 15_600
HOP = 8_000

# A small AudioSet allowlist. Spoken and expressive vocal sounds are omitted.
SOUND_GROUPS = (
    ("Vehicle horn", (302, 312), 0.48),
    ("Cat sound", (76, 78, 80), 0.48),
    ("Dog bark", (69, 70), 0.52),
    ("Typing or clicks", (378, 380, 485), 0.52),
    ("Microphone wind", (279,), 0.58),
    ("Traffic", (321,), 0.62),
    ("Electrical hum", (510,), 0.68),
    ("Steady noise", (508, 514, 515), 0.64),
    ("Music", (132,), 0.72),
)


def read_audio(file):
    with wave.open(file, "rb") as recording:
        width = recording.getsampwidth()
        channels = recording.getnchannels()
        rate = recording.getframerate()
        frames = recording.getnframes()
        if width not in (2, 3, 4) or channels not in (1, 2) or not frames or not 8000 <= rate <= 96000:
            raise ValueError("Expected a saved PCM take")
        if frames > rate * 90:
            raise ValueError("Take is too long to scan")
        raw = recording.readframes(frames)

    if width == 3:
        triplets = np.frombuffer(raw, np.uint8).reshape(-1, 3).astype(np.int32)
        unsigned = triplets[:, 0] | (triplets[:, 1] << 8) | (triplets[:, 2] << 16)
        integer = (unsigned ^ 0x800000) - 0x800000
    else:
        integer = np.frombuffer(raw, "<i2" if width == 2 else "<i4")
    mono = integer.astype(np.float32).reshape(-1, channels).mean(axis=1)
    mono /= 1 << (width * 8 - 1)
    if rate == SAMPLE_RATE:
        return mono
    if rate > SAMPLE_RATE:
        order = round(rate / SAMPLE_RATE)
        if order > 1:
            mono = np.convolve(mono, np.full(order, 1 / order, dtype=np.float32), "same")
    positions = np.arange(round(len(mono) * SAMPLE_RATE / rate)) * (rate / SAMPLE_RATE)
    return np.interp(positions, np.arange(len(mono)), mono).astype(np.float32)


class SoundClassifier:
    def __init__(self, weights):
        self.model = Interpreter(model_path=str(weights), num_threads=2)
        self.model.allocate_tensors()
        self.input_index = self.model.get_input_details()[0]["index"]
        self.output_index = self.model.get_output_details()[0]["index"]

    def scan(self, waveform):
        found = {}
        for start in range(0, max(1, len(waveform) - WINDOW + HOP), HOP):
            samples = waveform[start:start + WINDOW]
            frame = np.zeros(WINDOW, dtype=np.float32)
            frame[:len(samples)] = samples
            self.model.set_tensor(self.input_index, frame)
            self.model.invoke()
            scores = self.model.get_tensor(self.output_index)[0]
            at_ms = round((start + min(len(samples), WINDOW) / 2) * 1000 / SAMPLE_RATE)
            for label, indexes, threshold in SOUND_GROUPS:
                confidence = max(float(scores[index]) for index in indexes)
                if confidence >= threshold and (label not in found or confidence > found[label][0]):
                    found[label] = (confidence, at_ms)

        strongest = sorted(found.items(), key=lambda event: event[1][0], reverse=True)[:3]
        return [{"label": label, "atMs": at_ms} for label, (_, at_ms) in strongest]


def main(weights, request):
    classifier = SoundClassifier(weights)
    result = {}
    for take in json.loads(Path(request).read_text(encoding="utf-8")):
        try:
            waveform = read_audio(take["file"])
        except (OSError, EOFError, ValueError, wave.Error):
            continue
        result[take["id"]] = classifier.scan(waveform)
    print(json.dumps(result))


if __name__ == "__main__":
    main(*sys.argv[1:])
