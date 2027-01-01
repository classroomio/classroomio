#!/bin/bash
# Lowers background voices with DeepFilterNet (max 12 dB) only inside the given edit-timeline ranges.
# Every sample outside the ranges stays bit-exact. The speaker's voice is never compressed, EQ'd or normalised.
# Usage: clean-voices.sh <edit.mp4> <output.mp4> "12.95-25.65,45.133-51.067"
# Needs the DeepFilterNet CLI as `deep-filter` on PATH or in $DEEP_FILTER (github.com/Rikorose/DeepFilterNet releases).
set -euo pipefail
DF="${DEEP_FILTER:-deep-filter}"
RANGES=$(echo "$3" | tr ',' '\n' | awk -F- '{printf "%sbetween(t,%s,%s)", (NR>1?"+":""), $1, $2}')
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
ffmpeg -loglevel error -y -i "$1" -map 0:a -c:a pcm_f32le "$WORK/orig.wav"
"$DF" -D -a 12 -o "$WORK/df" "$WORK/orig.wav" >/dev/null 2>&1
ffmpeg -loglevel error -y -i "$WORK/orig.wav" -i "$WORK/df/orig.wav" -filter_complex \
  "[1:a]aresample=48000,aformat=sample_fmts=flt[t];[0:a]aformat=sample_fmts=flt[o];[o]volume='1-($RANGES)':eval=frame:precision=float[a];[t]volume='$RANGES':eval=frame:precision=float[b];[a][b]amix=inputs=2:normalize=0:duration=first" \
  -c:a pcm_f32le "$WORK/clean.wav"
ffmpeg -loglevel error -y -i "$1" -i "$WORK/clean.wav" -map 0:v -map 1:a -c:v copy -c:a alac -sample_fmt s32p -bits_per_raw_sample 24 -strict unofficial -movflags +faststart "$2"
