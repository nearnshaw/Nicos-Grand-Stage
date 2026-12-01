#!/bin/bash
# build.sh <name> <high.glb> <out_dir> [depth]   ->  <out_dir>/<name>.glb / .blend / _tex.png   (needs cfg_<name>.py and wear_<name>.py)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; B=/Applications/Blender.app/Contents/MacOS/Blender
A="$HOME/Library/Application Support/Blender/5.1/extensions/user_default/decentraland_tools/assets"
n=$1; out=$3; mkdir -p "$out"
"$B" -b -P "$HERE/build_low.py" -- "$HERE/cfg_$n.py" "$2" "$out/${n}_low.blend" 2>&1 | grep -E "^(BODY|NECK|HW|HARDWARE|HEAD|BRIDGE|TUNER|KEY|LOW|CLEAN|DROP|WARN|Error|Traceback|  File|\w+Error)" || true
"$B" -b "$out/${n}_low.blend" -P "$HERE/bake.py" -- "$out/${n}_baked.blend" "$out/${n}_bake.png" 1024 "$HERE/cfg_$n.py" 2>&1 | grep -E "^(BAKE|FRETBOARD|Error|Traceback|  File|\w+Error)" || true
"$B" -b "$A/AvatarShape_B.blend" -P "$HERE/assemble.py" -- "$HERE/wear_$n.py" "$out/${n}_baked.blend" "$out/${n}_bake.png" "$A/AvatarShape_A.blend" "$out/$n" ${4:--0.242} 2>&1 | grep -E "^(FIT|NUT|WHAMMY|STRAP|GROUPS|TRIS|EXPORTED|Error|Traceback|  File|\w+Error)" || true
"$B" -b "$out/$n.blend" -P "$HERE/preview.py" -- "$out/${n}_pv" >/dev/null 2>&1
