#!/bin/zsh
# Renders a motion-graphics project in short chunks and retries any chunk whose headless Chromium timed out.
# A laptop that sleeps or drops its connection kills long `mg render` runs silently: the frames stay blank
# and the encode still succeeds. Chunks with retries survive that.
# Usage: render-chunks.sh <project> <from> <to> [chunkSeconds=6] [jobs=3]
# Run it under `caffeinate -dims` and check the frames (mg check, or a contact sheet of the preview) before cutting.
set -u
MG=${MG:-${0:A:h:h:h}/motion-graphics/scripts/mg}
project=$1 from=$2 to=$3 chunk=${4:-6} jobs=${5:-3}
frames=$project/renders/frames-1080p
start=$from
while (( start < to )); do
  end=$(( start + chunk < to ? start + chunk : to ))
  for attempt in 1 2 3; do
    $MG render $project --from $start --to $end --jobs $jobs > /dev/null 2>&1
    if ! grep -q TimeoutError $frames/log_*.txt 2>/dev/null; then print "ok $start-$end"; break; fi
    print "retry $start-$end ($attempt)"; sleep 5
  done
  start=$end
done
