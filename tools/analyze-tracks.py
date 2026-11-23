"""Fingerprint the backing tracks so the scene can recognise when each song kicks off.

For every track this finds:
  music_start  first musical sound in the file (count-in clicks and pre-roll noise excluded)
  anchor       the first loud entrance after music_start, in seconds after it (0 for most songs);
               the scene detects this moment, so it must stand out from quiet intros and fade-ins
  duration     music_start -> last sound
  template     loudness shape (dB, 0.1 s steps) of the WINDOW seconds after the anchor

It then checks the detector offline: every other position of every track (other songs and
the rest of the same song stand in for live guitar playing before a song) must NOT match,
and the true anchor must still match with another track mixed in as guitar noise.

Usage:
  uv run --with numpy python -I tools/analyze-tracks.py songs/backing-tracks src/show/trackFingerprints.ts
Needs ffmpeg on PATH.
"""
import json
import subprocess
import sys
import unicodedata
from pathlib import Path

import numpy as np

SR = 22050
STEP = 0.1  # seconds per envelope step (the scene averages its amplitude over the same step)
FINE = 0.02  # seconds per fine step, for finding the start
WINDOW = 3.0  # seconds of shape compared after the anchor
PRE = 1.0  # seconds before the anchor used for the "it got louder" check
R_MIN = 0.75  # shape correlation needed to accept a match
JUMP_MIN = 6.0  # dB the first 0.5 s after the anchor must exceed the second before it
NOISE_DB = -8.0  # guitar-noise stand-in level relative to the song, for the robustness check


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32)


# Coarse groups of the scene's 8 log-spaced analysis bands (~1.25 octaves each from 20 Hz):
# low = bands 0-1 (kick/bass), mid = bands 2-4 (guitar, keys, voice), high = bands 5-7.
GROUPS = {"low": (20, 112), "mid": (112, 1500), "high": (1500, 9000)}
FEATURES = ["amp", "low", "mid", "high"]


def envelope(x: np.ndarray, step: float) -> np.ndarray:
    hop = int(SR * step)
    n = len(x) // hop
    rms = np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1))
    return 20 * np.log10(rms + 1e-5)  # floor at -100 dB


def band_envelopes(x: np.ndarray, step: float) -> dict:
    """amp plus low/mid/high band levels in dB per step."""
    hop = int(SR * step)
    n = len(x) // hop
    frames = x[: n * hop].reshape(n, hop) * np.hanning(hop)
    spec = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    freqs = np.fft.rfftfreq(hop, 1 / SR)
    out = {"amp": envelope(x, step)}
    for name, (lo, hi) in GROUPS.items():
        p = spec[:, (freqs >= lo) & (freqs < hi)].sum(axis=1) / hop
        out[name] = 10 * np.log10(p + 1e-10)
    return out


def guitar_like(x: np.ndarray) -> np.ndarray:
    """Stand-in for live guitar: another track with its bass and treble filtered out (120 Hz - 5 kHz)."""
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    spec[(freqs < 120) | (freqs > 5000)] = 0
    return np.fft.irfft(spec, n=len(x)).astype(np.float32)


def find_points(fine: np.ndarray) -> tuple[float, float, float, float]:
    peak = np.percentile(fine, 99)
    loud = float(np.median(fine[fine > peak - 30]))
    n = len(fine)
    win = int(1.0 / FINE)
    # Music start: first sound that keeps going for a second (clicks die out within ~0.3 s).
    start = next(
        i for i in range(n - win)
        if fine[i] > -60 and np.mean(fine[i: i + win] > -60) >= 0.9
    )
    # Anchor: first point after the start that is loud and clearly louder than the half second before.
    half = int(0.5 / FINE)
    anchor = start
    for i in range(start, n - half):
        before = fine[max(start, i - half): i]
        if fine[i] > loud - 12 and (len(before) == 0 or fine[i: i + half].mean() - before.mean() >= 8):
            anchor = i
            break
    end = int(np.nonzero(fine > -50)[0][-1])
    return start * FINE, (anchor - start) * FINE, (end - start) * FINE, loud


def corr(a: np.ndarray, b: np.ndarray) -> float:
    a = a - a.mean()
    b = b - b.mean()
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d > 0 else 0.0


def matches(env: dict, i: int, template: dict) -> tuple[float, float]:
    """Score = mean shape correlation over the four features; jump = amp rise vs the second before."""
    w = len(template["amp"])
    p = int(PRE / STEP)
    amp = env["amp"]
    pre = amp[max(0, i - p): i]
    pre_mean = pre.mean() if len(pre) else -100.0
    jump = float(amp[i: i + 5].mean() - pre_mean)
    score = float(np.mean([corr(env[f][i: i + w], template[f]) for f in FEATURES]))
    return score, jump


def mix_db(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return 10 * np.log10(10 ** (a / 10) + 10 ** (b / 10))


def main(folder: Path, out_ts: Path) -> None:
    w = int(WINDOW / STEP)
    tracks = []
    for f in sorted(folder.iterdir()):
        if f.suffix.lower() not in {".mp3", ".wav"}:
            continue
        x = decode(f)
        start, anchor, duration, loud = find_points(envelope(x, FINE))
        env = band_envelopes(x, STEP)
        a = int(round((start + anchor) / STEP))
        template = {k: env[k][a: a + w] - env[k][a: a + w].mean() for k in FEATURES}
        guitar = band_envelopes(guitar_like(x), STEP)
        tracks.append(dict(file=unicodedata.normalize("NFC", f.name),  # macOS stores names decomposed
                            start=start, anchor=anchor, duration=duration, loud=loud, env=env, a=a, template=template, guitar=guitar))

    report = []
    for t in tracks:
        true_r, true_jump = matches(t["env"], t["a"], t["template"])
        # False matches: every position in every track except within 0.5 s of this track's own anchor
        # (full mixes: a harsh stand-in), and every position of the guitar-like versions of the others.
        false_hits, positions, worst = 0, 0, -1.0
        guitar_hits, guitar_positions, guitar_worst = 0, 0, -1.0
        for o in tracks:
            for key in ("env", "guitar"):
                if key == "guitar" and o is t:
                    continue
                e = o[key]
                for i in range(1, len(e["amp"]) - w):
                    if key == "env" and o is t and abs(i - t["a"]) <= 5:
                        continue
                    if e["amp"][i: i + w].max() < -60:
                        continue
                    r, jump = matches(e, i, t["template"])
                    if key == "env":
                        positions += 1
                    else:
                        guitar_positions += 1
                    if jump < JUMP_MIN:
                        continue
                    if key == "env":
                        worst = max(worst, r)
                        false_hits += r >= R_MIN
                    else:
                        guitar_worst = max(guitar_worst, r)
                        guitar_hits += r >= R_MIN
        # True anchor with guitar playing over it (guitar-like stand-ins at NOISE_DB, from a busy section).
        noisy = []
        for o in tracks:
            if o is t:
                continue
            seg_len = len(t["env"]["amp"])
            mixed = {}
            for k in FEATURES:
                src = o["guitar"][k][int(60 / STEP):]
                noise = np.resize(src, seg_len) + (t["loud"] - o["loud"]) + NOISE_DB
                mixed[k] = mix_db(t["env"][k], noise)
            noisy.append(matches(mixed, t["a"], t["template"])[0])
        report.append(dict(
            file=t["file"],
            music_start=round(t["start"], 2),
            anchor=round(t["anchor"], 2),
            duration=round(t["duration"], 2),
            true_score=round(true_r, 2),
            true_jump=round(true_jump, 1),
            false_matches_full_mix=false_hits,
            positions=positions,
            best_false_score=round(worst, 2),
            false_matches_guitar_like=guitar_hits,
            guitar_positions=guitar_positions,
            best_guitar_score=round(guitar_worst, 2),
            with_guitar_min=round(min(noisy), 2),
            with_guitar_median=round(float(np.median(noisy)), 2),
        ))

    for r in report:
        print(json.dumps(r, ensure_ascii=False))

    lines = [
        "// GENERATED by tools/analyze-tracks.py from songs/backing-tracks — do not edit by hand, re-run the tool.",
        "// music_start: seconds into the file where the music begins (count-ins excluded).",
        "// anchor: seconds after music start of the loud entrance the scene listens for.",
        "// duration: seconds from music start to the last sound.",
        f"// template: shape in dB (mean removed), {STEP} s steps, {WINDOW} s after the anchor, for the overall",
        "//   amplitude and the low (bands 0-1), mid (bands 2-4) and high (bands 5-7) groups.",
        "",
        "export type TrackFingerprint = {",
        "  file: string",
        "  musicStart: number",
        "  anchor: number",
        "  duration: number",
        "  template: { amp: number[]; low: number[]; mid: number[]; high: number[] }",
        "}",
        "",
        f"export const FINGERPRINT_STEP = {STEP}",
        f"export const FINGERPRINT_PRE = {PRE}",
        f"export const FINGERPRINT_R_MIN = {R_MIN}",
        f"export const FINGERPRINT_JUMP_MIN = {JUMP_MIN}",
        "",
        "export const TRACK_FINGERPRINTS: Record<string, TrackFingerprint> = {",
    ]
    for t in tracks:
        lines.append(f"  {json.dumps(t['file'], ensure_ascii=False)}: {{")
        lines.append(f"    file: {json.dumps(t['file'], ensure_ascii=False)},")
        lines.append(f"    musicStart: {t['start']:.2f},")
        lines.append(f"    anchor: {t['anchor']:.2f},")
        lines.append(f"    duration: {t['duration']:.2f},")
        lines.append("    template: {")
        for k in FEATURES:
            lines.append(f"      {k}: [{', '.join(f'{v:.1f}' for v in t['template'][k])}],")
        lines.append("    }")
        lines.append("  },")
    lines.append("}")
    out_ts.write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
