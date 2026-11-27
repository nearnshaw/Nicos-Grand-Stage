"""Prepend the sync chirp to backing tracks, so the scene knows exactly when a song starts.

The chirp is a few soft tone bursts on two pitches that sit in different bands of the scene's
8-band audio analysis. It is the same for every song: the admin arms the song in the scene, and the
chirp marks the start. It travels inside the stream's audio, so every player hears it with their
own stream delay and starts the song's timeline in step with what they hear.

Layout of the new file (seconds):
  0.00  silence (CHIRP_AT)
  0.30  chirp: low, high, low, high, SYMBOL seconds each
  0.90  silence
  1.50  the original file, untouched (LEAD_IN)

src/show/chirp.ts must use the same PATTERN, SYMBOL, CHIRP_AT and LEAD_IN.

Usage:
  uv run --with numpy python -I tools/make-sync-chirp.py [--previews | --variants] <out folder> <track> [<track> ...]
Writes <out folder>/<track name>.mp3 (chirp + whole track, 320 kbps) for each track. The originals
are not changed. With --previews it also writes, for the first track, <out folder>/previews/ with
every chirp variant over the track's first seconds, for listening. With --variants it writes, for
the first track, <out folder>/variants/ with the whole track once per variant, for testing each one
on the real stream (all variants share the timing, so the scene needs no change).
Needs ffmpeg on PATH. See design/sync-chirp.md.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
SYMBOL = 0.15  # seconds per burst slot
TONE = 0.12  # seconds of tone inside a slot; the rest is a gap
CHIRP_AT = 0.30  # seconds of silence before the chirp
LEAD_IN = 1.50  # seconds before the original file starts
PATTERN = [0, 1, 0, 1]
PREVIEW_SECONDS = 9.0

# name: (low tone Hz, high tone Hz, low tone dBFS peak, high tone dBFS peak, fade seconds at each
# end of a burst). Each tone sits inside one analysis band (edges 20, 47, 112, 267, 632, 1500, 3557,
# 8434 Hz). MAIN goes on the full tracks.
VARIANTS = {
    "soft": (415.3, 2349.3, -28.0, -28.0, 0.03),  # G#4 and D7: the chirp in use
    "softer": (415.3, 2349.3, -34.0, -34.0, 0.03),
    "low": (174.6, 987.8, -26.0, -26.0, 0.03),  # F3 and B5
    # Below what laptop speakers play (owner, 2026-11-27: less intrusive, as recognisable?). Louder in
    # dBFS, because the ear is far less sensitive down there; longer fades, because a 30 ms fade is
    # about one cycle of these tones and would click. 75 Hz stays clear of 50/60 Hz mains hum and its
    # 100/120 Hz overtone.
    "sub": (35.0, 75.0, -18.0, -20.0, 0.05),  # bands 0 and 1: almost nothing on laptops
    "deep": (75.0, 180.0, -20.0, -26.0, 0.05),  # bands 1 and 2: 180 Hz faint on laptops
    "deep-high": (75.0, 2349.3, -20.0, -34.0, 0.04),  # band 1 and the current high tone, 6 dB quieter
}
MAIN = "soft"


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)


def encode(x: np.ndarray, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(SR), "-i", "-",
         "-c:a", "libmp3lame", "-b:a", "320k", str(path)],
        check=True, input=x.astype(np.float32).tobytes(),
    )


def lead_in(variant: str) -> np.ndarray:
    freq_low, freq_high, low_db, high_db, fade_seconds = VARIANTS[variant]
    out = np.zeros(int(round(LEAD_IN * SR)), dtype=np.float32)
    n = int(round(TONE * SR))
    t = np.arange(n) / SR
    fade = int(round(fade_seconds * SR))
    env = np.ones(n)
    ramp = 0.5 - 0.5 * np.cos(np.pi * np.arange(fade) / fade)
    env[:fade] = ramp
    env[-fade:] = ramp[::-1]
    for i, s in enumerate(PATTERN):
        start = int(round((CHIRP_AT + i * SYMBOL) * SR))
        gain = 10 ** ((high_db if s else low_db) / 20)
        out[start:start + n] = gain * env * np.sin(2 * np.pi * (freq_high if s else freq_low) * t)
    return np.repeat(out[:, None], 2, axis=1)


def main(out_dir: Path, tracks: list[Path], previews: bool, variants: bool) -> None:
    for k, track in enumerate(tracks):
        music = decode(track)
        if variants:
            if k > 0:
                break
            for name in VARIANTS:
                if name in ("softer", "low"):
                    continue  # earlier trials, already heard
                p = out_dir / "variants" / f"{track.stem} - chirp {name}.mp3"
                encode(np.concatenate([lead_in(name), music]), p)
                print("wrote", p)
            continue
        out = out_dir / (track.stem + ".mp3")
        encode(np.concatenate([lead_in(MAIN), music]), out)
        print("wrote", out)
        if k > 0 or not previews:
            continue
        head = music[: int(PREVIEW_SECONDS * SR)]
        for name in VARIANTS:
            p = out_dir / "previews" / f"{track.stem} - chirp {name}.mp3"
            encode(np.concatenate([lead_in(name), head]), p)
            print("wrote", p)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a not in ("--previews", "--variants")]
    main(Path(args[0]), [Path(a) for a in args[1:]], "--previews" in sys.argv, "--variants" in sys.argv)
