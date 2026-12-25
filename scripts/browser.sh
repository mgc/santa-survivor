#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
source scripts/graphics.sh
mkdir -p evidence .work
xvfb-run -a -s "-screen 0 1920x1200x24" node tests/browser.mjs "$@"
