"""Bundle backing tracks into the scene so the admin panel's test player works in the published scene.

songs/ is in .dclignore, so the published scene has none of the backing tracks. This tool puts what
the test player needs under assets/Audio/test-songs/, which IS published:

  <slug>.json   the track's pre-computed analysis (as tools/export-test-data.py makes it), for every
                track in the folder, so the effects react to the music even when only the visuals play
  <slug>.mp3    the track itself, only for the files named with --audio (or every file with
                --all-audio): trimmed just past its last sound and encoded at the highest MP3 bitrate
                (160 kbps at most) that keeps the file under MAX_BYTES

and writes src/show/sceneSongFiles.ts, which maps each original file name to those paths. Songs
without a bundled .mp3 still run their timeline in the test player, muted.

--as SOURCE=NAME publishes a file under the name the code knows it by (src/show/songs.ts), for a track
whose source file was replaced, e.g. a .wav re-saved as .mp3. --skip SOURCE=SECONDS drops that much from
the start of a file (clip and analysis), for a replacement with extra lead-in: the song's timeline
in songs.ts is timed to the original. The .mp3 that replaced the 5 años .wav starts 1.5 s later
(measured by cross-correlating against the clip made from the .wav, 2026-11-28).

Usage (the current set list, every song with audio):
  uv run --with numpy python -I tools/export-scene-test-songs.py songs/backing-tracks --all-audio \\
      --as "3 - 5 años despues - backing.mp3=3 - 5 años despues - backing.wav" \\
      --skip "3 - 5 años despues - backing.mp3=1.5"
Needs ffmpeg on PATH. Re-run when the set list or the bundled songs change.
"""
import argparse
import importlib.util
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets/Audio/test-songs"
TAIL = 1.0  # seconds kept after the last sound
SILENT = 0.002  # amplitude (0..1.5 scale) below which a feature frame counts as silence
BITRATES = [160, 128, 112, 96, 80, 64, 56, 48]  # kbps, tried in order until the file fits
MAX_BYTES = 4_900_000  # under 5 MB per clip, with some margin

# The analysis is the one the local test player uses: same code, same numbers.
sys.dont_write_bytecode = True  # no tools/__pycache__ left behind
spec = importlib.util.spec_from_file_location("export_test_data", ROOT / "tools/export-test-data.py")
etd = importlib.util.module_from_spec(spec)
spec.loader.exec_module(etd)


def nfc(name: str) -> str:
    return unicodedata.normalize("NFC", name)


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", Path(name).stem).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", type=Path)
    ap.add_argument("--audio", nargs="*", default=[], help="file names whose audio is bundled too")
    ap.add_argument("--all-audio", action="store_true", help="bundle the audio of every file")
    ap.add_argument("--as", dest="aliases", nargs="*", default=[], help="SOURCE=NAME: publish SOURCE as NAME")
    ap.add_argument("--skip", nargs="*", default=[], help="SOURCE=SECONDS: drop that much from the start")
    args = ap.parse_args()
    with_audio = {nfc(a) for a in args.audio}
    aliases = {nfc(a.split("=", 1)[0]): nfc(a.split("=", 1)[1]) for a in args.aliases}
    skips = {nfc(a.rsplit("=", 1)[0]): float(a.rsplit("=", 1)[1]) for a in args.skip}

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.iterdir():
        if old.suffix in {".json", ".mp3"}:
            old.unlink()

    entries = []
    found = set()
    for f in sorted(args.folder.iterdir()):
        if f.suffix.lower() not in {".mp3", ".wav"}:
            continue
        name = nfc(f.name)
        found.add(name)
        bundle_audio = args.all_audio or name in with_audio
        skip = skips.get(name, 0.0)
        name = aliases.get(name, name)
        feat = etd.features(etd.decode(f)[int(round(skip * etd.SR)):])
        loud = [i for i, v in enumerate(feat["amp"]) if v > SILENT]
        end = ((loud[-1] + 1) * feat["step"] if loud else 0) + TAIL
        keep = int(round(end / feat["step"]))
        feat["amp"] = feat["amp"][:keep]
        feat["bands"] = [b[:keep] for b in feat["bands"]]
        base = slug(name)
        (OUT / f"{base}.json").write_text(json.dumps(feat, separators=(",", ":")), encoding="utf-8")
        audio = None
        kbps = None
        if bundle_audio:
            mp3 = OUT / f"{base}.mp3"
            for kbps in BITRATES:
                subprocess.run(
                    ["ffmpeg", "-v", "error", "-y", "-ss", f"{skip:.3f}", "-i", str(f), "-t", f"{end:.2f}", "-ac", "2", "-ar", "44100",
                     "-map_metadata", "-1", "-b:a", f"{kbps}k", str(mp3)],
                    check=True,
                )
                if mp3.stat().st_size <= MAX_BYTES:
                    break
            else:
                raise SystemExit(f"{name}: still over {MAX_BYTES} bytes at {kbps} kbps")
            audio = f"assets/Audio/test-songs/{base}.mp3"
        entries.append((name, audio, f"assets/Audio/test-songs/{base}.json"))
        size = sum(p.stat().st_size for p in OUT.glob(f"{base}.*")) / 1e6
        print(f"{name}: {end:.1f} s{f' + audio at {kbps} kbps' if audio else ''}, {size:.2f} MB")

    missing = (with_audio | set(aliases) | set(skips)) - found
    if missing:
        raise SystemExit(f"--audio/--as/--skip names not in {args.folder}: {sorted(missing)}")

    lines = [
        "// GENERATED by tools/export-scene-test-songs.py — do not edit by hand, re-run the tool.",
        "// Files published with the scene for the admin test player: every song's analysis, and the",
        "// audio of the songs bundled for testing (the others play their timeline muted).",
        "",
        "export const SCENE_SONG_FILES: Record<string, { audio?: string; features: string }> = {",
    ]
    for name, audio, feat in entries:
        audio_part = f"audio: {json.dumps(audio)}, " if audio else ""
        lines.append(f"  {json.dumps(name, ensure_ascii=False)}: {{ {audio_part}features: {json.dumps(feat)} }},")
    lines.append("}")
    (ROOT / "src/show/sceneSongFiles.ts").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
