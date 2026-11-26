"""Offline check of the scene's chirp detector (src/show/chirp.ts).

Models the scene's 8-band analysis for a chirped track at an uneven frame rate, optionally with
another track mixed in as live guitar, and writes the frames as JSON for tools/test-chirp.mjs,
which runs the real detector over them. The band model is the same guess as export-test-data.py,
so this checks the decoding and timing logic, not how the real stream's analysis behaves.

Usage:
  uv run --with numpy python -I tools/test-chirp.py <chirped track> <out.json> [noise track or -] [noise dB] [seconds]
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 22050
WINDOW = 0.046  # seconds of audio behind each reading
SECONDS = 40.0  # of the chirped track; pass a 5th argument to change
NOISE_SKIP = 60.0
EDGES = [20 * 1000 ** (k / 8) for k in range(9)]


def decode(path: Path, skip: float = 0.0, seconds: float = SECONDS) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", str(skip), "-t", str(seconds), "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32)


def main() -> None:
    seconds = float(sys.argv[5]) if len(sys.argv) > 5 else SECONDS
    x = decode(Path(sys.argv[1]), 0.0, seconds).copy()
    if len(sys.argv) > 3 and sys.argv[3] != '-':
        noise = decode(Path(sys.argv[3]), NOISE_SKIP)  # skip its quiet intro
        # Guitar-like: no bass, no top end. Level relative to the chirped track's own loudness.
        spec = np.fft.rfft(noise)
        freqs = np.fft.rfftfreq(len(noise), 1 / SR)
        spec[(freqs < 120) | (freqs > 5000)] = 0
        noise = np.fft.irfft(spec, n=len(noise))
        n = min(len(x), len(noise))
        gain = 10 ** (float(sys.argv[4]) / 20) * np.sqrt(np.mean(x[SR * 5:n] ** 2)) / np.sqrt(np.mean(noise[:n] ** 2))
        x[:n] += (gain * noise[:n]).astype(np.float32)

    rng = np.random.default_rng(7)
    win = int(SR * WINDOW)
    freqs = np.fft.rfftfreq(win, 1 / SR)
    masks = [(freqs >= lo) & (freqs < hi) for lo, hi in zip(EDGES[:-1], EDGES[1:])]
    frames = []
    t = WINDOW + rng.uniform(0, 0.03)
    while t < len(x) / SR:
        i = int(t * SR)
        spec = np.abs(np.fft.rfft(x[i - win:i] * np.hanning(win))) / win
        frames.append({"t": round(t, 4), "bands": [round(float(spec[m].mean()), 6) for m in masks]})
        t += rng.uniform(0.022, 0.045)  # 22-45 fps
    Path(sys.argv[2]).write_text(json.dumps(frames))
    print(len(frames), "frames")


if __name__ == "__main__":
    main()
