#!/usr/bin/env bash
# An isolated digital stage. Only the gameplay rectangle inside this new,
# private X server is recorded. X11's mouse pointer is excluded.
set -eu
cd "$(dirname "$0")/.."
source scripts/graphics.sh
if [[ "$GALLIUM_DRIVER" != d3d12 ]]; then
  echo "The 1080p capture needs GPU-PV. Use the standard browser suites for software rendering." >&2
  exit 1
fi
takes=.work/trailer
if [[ ${1:-} == --extended ]]; then takes=.work/extended/takes; fi
export EVIDENCE_DIR="${TAKE_DIR:-$takes}"
mkdir -p "$EVIDENCE_DIR"
exec xvfb-run -a -s "-screen 0 3008x1440x24 -nolisten tcp" \
  bash -c 'export PRIVATE_STAGE="$DISPLAY"; exec node tests/trailer/record.mjs "$@"' -- "$@"
