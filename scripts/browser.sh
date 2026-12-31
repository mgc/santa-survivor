#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
source scripts/graphics.sh

suite=${1:-yard}
runner=tests/browser.mjs
case "$suite" in
  playthrough) runner=tests/playthrough/run.mjs; shift ;;
  first|full) suite=yard ;;
  perf|siege|panel|regions) suite=performance ;;
  playground) runner=tests/graphics-playground.mjs; shift ;;
  graphics-start|graphics-solo|results-profile|startup|deferred-views) runner=tests/$suite.mjs; shift ;;
  forest) runner=tests/forest-benchmark.mjs; EVIDENCE_DIR=${EVIDENCE_DIR:-.work/forest}; shift ;;
  advanced) suite=trails ;;
  hollowNorth|hollowSouth) runner=tests/fen.mjs ;;
  tuning|calendar|kitchen|lobby|elf-editor|mouse|numpad|day-one|details|mill-sound|workshop|folding|aftermath|results|hud|dream|sky|wolves|practice|crows|woodcutters|nightfall|felling|trees|relocate|feedback|yard-items|stains|powder|ice|fen|invite|rooms|krampus) runner=tests/$suite.mjs ;;
  latency) runner=tests/latency.mjs ;;
  big-present|carcasses|footwear|cannon|fountain|saw|redwoods|fen-sightlines) runner=tests/$suite.mjs ;;
  voice|recorder|hrtf) runner=tests/$suite.mjs ;;
  horse|tow|quality|cabin|clearing|winter|winter-trail) runner=tests/$suite.mjs ;;
  gamepad|map-room|atlas) runner=tests/$suite.mjs ;;
esac
export EVIDENCE_DIR="${EVIDENCE_DIR:-.work/evidence/$suite}"
mkdir -p "$EVIDENCE_DIR" .work
screen=1920x1200x24
if [[ ${GRAPHICS_HEIGHT:-} == 2160 ]]; then screen=4096x2400x24; fi
server="-screen 0 $screen"
# Each cold start launches a new browser. Avoid racing Xvfb's server
# reset when the previous browser closes its last display connection.
if [[ $suite == startup ]]; then server+=" -noreset"; fi
exec xvfb-run -a -s "$server" node "$runner" "$@"
