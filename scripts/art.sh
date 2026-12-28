#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
source scripts/graphics.sh
mkdir -p .work public/models
node art/paint.mjs
node art/horizon.mjs
export PYTHONDONTWRITEBYTECODE=1
export BLENDER_USER_CONFIG="$PWD/.work/blender"
if [ $# -eq 0 ]; then set -- mill grove cast outpost landmarks kit beasts shore cabin horse; fi
for piece in "$@"; do
  if [ "$piece" = grove ]; then node art/bulbs.mjs; fi
  if [ "$piece" = cabin ]; then node art/sleepers.mjs; fi
  blender -b --factory-startup --python-exit-code 1 -P "art/$piece.py"
  node art/pack.mjs "$piece"
done
node art/validate.mjs
