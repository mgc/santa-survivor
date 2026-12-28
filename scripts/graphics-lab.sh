#!/usr/bin/env bash
# Compare two ordinary production folders. Run one test group, or all of
# them in order. A partial repeat replaces only the named group's results.
set -eu
cd "$(dirname "$0")/.."
before=${1:?Provide the original build directory}
after=${2:-dist-game}
group=${3:-all}
home=${GRAPHICS_HOME:-.work}
export GPU_MODE=${GPU_MODE:-gpu}
export GRAPHICS_ROUTES=1
for build in "$before" "$after"; do
  test -s "$build/index.html" || { echo "Missing build at $build" >&2; exit 1; }
done

capture() {
  GRAPHICS_CAPTURE=all EVIDENCE_DIR="$home/gallery" bash scripts/browser.sh forest "$1" "$2"
}

adjacent() {
  GRAPHICS_PAIR="$before" GRAPHICS_SWAP="$3" EVIDENCE_DIR="$home/forest" \
    bash scripts/browser.sh forest "$1" "$2"
}

live() {
  local -x BROWSER_BUILD=$1 EVIDENCE_DIR="$home/$3/$2"
  if [[ $3 == live-4k ]]; then
    local -x GRAPHICS_HEIGHT=2160
    bash scripts/browser.sh regions
  fi
  bash scripts/browser.sh perf
  bash scripts/browser.sh siege
}

run_group() {
  case "$1" in
    stills)
      capture "$before" reference
      capture "$after" final
      GRAPHICS_HEIGHT=2160 GRAPHICS_CAPTURE=all EVIDENCE_DIR="$home/native" \
        bash scripts/browser.sh forest "$before" reference
      GRAPHICS_HEIGHT=2160 GRAPHICS_CAPTURE=all EVIDENCE_DIR="$home/native" \
        bash scripts/browser.sh forest "$after" final ;;
    details)
      # Keep close-ups and attack frames out of the 14-view gallery.
      for height in 1080 2160; do
        for side in before after; do
          GRAPHICS_HEIGHT=$height GRAPHICS_ONLY=duel,skate,lantern,cannon,frost GRAPHICS_CAPTURE=all \
            EVIDENCE_DIR="$home/details/$height" bash scripts/browser.sh forest "${!side}" "$side"
        done
      done ;;
    duel)
      GRAPHICS_ONLY=duel GRAPHICS_UNCAPPED=1 FOREST_PAIRS=6 EVIDENCE_DIR="$home/duel" \
        node tests/forest-compare.mjs "$before" "$after"
      for height in 1080 2160; do
        GRAPHICS_ONLY=duel GRAPHICS_HEIGHT=$height FOREST_PAIRS=4 EVIDENCE_DIR="$home/duel-$height" \
          node tests/forest-compare.mjs "$before" "$after"
      done ;;
    # Repeat the exact fight after a daylight yard walk. Keep this separate
    # from the fresh launch and include the early intervals in both.
    yard-duel)
      GRAPHICS_ONLY=yard,duel GRAPHICS_UNCAPPED=1 FOREST_PAIRS=6 EVIDENCE_DIR="$home/yard-duel" \
        node tests/forest-compare.mjs "$before" "$after" ;;
    textures)
      EVIDENCE_DIR="$home/codec" node tests/texture-study.mjs
      GRAPHICS_PNG="$home/codec" GRAPHICS_CAPTURE=all EVIDENCE_DIR="$home/gallery" \
        bash scripts/browser.sh forest "$after" decoded ;;
    movie)
      export EVIDENCE_DIR="$home/motion"
      GRAPHICS_PAIR="$before" GRAPHICS_MOVIE=1 bash scripts/browser.sh forest "$after" reel
      ffmpeg -hide_banner -loglevel error -y -framerate 30 -i "$home/motion/reel/%04d.png" \
        -frames:v 924 -vf format=yuv420p -an -c:v libx264 \
        -crf 20 -preset slow -movflags +faststart "$home/motion/winter.mp4" ;;
    paired)
      FOREST_PAIRS=6 EVIDENCE_DIR="$home/paired" node tests/forest-compare.mjs "$before" "$after" ;;
    matched)
      adjacent "$after" matched-a 0
      adjacent "$after" matched-b 1 ;;
    control)
      adjacent "$before" control 0
      adjacent "$before" control-b 1 ;;
    uncapped)
      GRAPHICS_UNCAPPED=1 FOREST_PAIRS=4 EVIDENCE_DIR="$home/uncapped" \
        node tests/forest-compare.mjs "$before" "$after" ;;
    pacing)
      for i in 1 2 3 4; do
        order=(before after)
        if ((i % 2 == 0)); then order=(after before); fi
        for side in "${order[@]}"; do
          GRAPHICS_FRAME_ONLY=1 GRAPHICS_HEIGHT=2160 EVIDENCE_DIR="$home/pacing" \
            bash scripts/browser.sh forest "${!side}" "$side-$i"
        done
      done ;;
    display)
      GRAPHICS_HEIGHT=2160 FOREST_PAIRS=4 EVIDENCE_DIR="$home/display" \
        node tests/forest-compare.mjs "$before" "$after" ;;
    scale)
      for height in 720 2160; do
        GRAPHICS_HEIGHT=$height GRAPHICS_UNCAPPED=1 FOREST_PAIRS=4 EVIDENCE_DIR="$home/${height}p" \
          node tests/forest-compare.mjs "$before" "$after"
      done ;;
    # Optional NVIDIA telemetry. Never poll while collecting the main timings.
    clocks)
      node tests/graphics-clocks.mjs "$home/clocks" "$before" "$after" ;;
    buffers)
      for side in before after; do
        GRAPHICS_CAPTURE=all GRAPHICS_WALK=1 GRAPHICS_BUFFERS=1 EVIDENCE_DIR="$home/buffers" \
          bash scripts/browser.sh forest "${!side}" "$side"
      done ;;
    visibility)
      EVIDENCE_DIR="$home/visibility" node tests/graphics-visibility.mjs "$after" ;;
    entry)
      EVIDENCE_DIR="$home/entry" bash scripts/browser.sh graphics-start "$before" "$after" ;;
    solo)
      GRAPHICS_HEIGHT=2160 EVIDENCE_DIR="$home/solo" \
        bash scripts/browser.sh graphics-solo "$before" "$after" ;;
    live|live-4k)
      for i in 1 2 3 4; do
        order=(before after)
        if ((i % 2 == 0)); then order=(after before); fi
        for side in "${order[@]}"; do
          live "${!side}" "$side-$i" "$1"
        done
      done ;;
    *) echo "Unknown graphics group $1" >&2; exit 1 ;;
  esac
}

if [[ $group == all ]]; then
  for step in stills details movie paired matched control uncapped duel scale display pacing live entry buffers visibility; do
    run_group "$step"
  done
else
  run_group "$group"
fi
