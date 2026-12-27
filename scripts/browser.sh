#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
source scripts/graphics.sh

suite=${1:-yard}
runner=tests/browser.mjs
case "$suite" in
  first|full) suite=yard ;;
  perf|siege|panel|regions) suite=performance ;;
  forest) runner=tests/forest-benchmark.mjs; EVIDENCE_DIR=${EVIDENCE_DIR:-.work/forest}; shift ;;
  advanced) suite=trails ;;
  lobby|mouse|numpad|day-one|details|mill-sound|workshop|folding|aftermath|hud|dream|sky|wolves|practice|crows|woodcutters|nightfall|trees|relocate|feedback|stains|powder|invite|krampus) runner=tests/$suite.mjs ;;
  latency) runner=tests/latency.mjs ;;
esac
export EVIDENCE_DIR="${EVIDENCE_DIR:-.work/evidence/$suite}"
mkdir -p "$EVIDENCE_DIR" .work
exec xvfb-run -a -s "-screen 0 1920x1200x24" node "$runner" "$@"
