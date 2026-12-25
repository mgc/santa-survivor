#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
source scripts/graphics.sh
mkdir -p .work public/models
node art/paint.mjs
export PYTHONDONTWRITEBYTECODE=1
export BLENDER_USER_CONFIG="$PWD/.work/blender"
if [ $# -eq 0 ]; then set -- mill grove cast outpost landmarks kit beasts shore; fi
for piece in "$@"; do
  blender -b --factory-startup --python-exit-code 1 -P "art/$piece.py"
  node art/pack.mjs "$piece"
done
node art/validate.mjs
