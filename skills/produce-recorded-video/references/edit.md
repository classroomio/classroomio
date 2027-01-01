# The edit

## Finding the takes

- Transcribe the source with word timings (whisper large-v3-turbo). For each line of the story, list every attempt with its start and end times.
- **Keep the last complete take** unless an earlier one is clearly better. The founder restarts a line until he's happy with it, so the last attempt is usually the keeper.
- **Cut on word boundaries.** Start a clip 0.05–0.15 s before the first word and end it after the last word's decay, never inside a breath that leads into a retake.
- **Reordering sections is allowed** when it tells the story better. In the launch film, "we're not replacing Notion or Confluence" and the Notion sync moved up, ahead of the article-to-lesson feature. Record each clip's original position in `section`, and tell him what moved and what was dropped.
- **Jump cuts** between takes of the same framing are acceptable in this style. Note where they fall, because graphics can hide them: a full-width headline or a hand-launched graphic that lands on the cut.

## build.py

- Each clip is encoded once with a frame-accurate seek, then the clips are joined with a stream copy.
- **Video:** HEVC Main10 CRF 14, with the source's HLG/BT.2020 tags and the Dolby Vision 8.4 RPU kept (`-dolbyvision 1`). The edit plays as HDR on Apple devices, like the source.
- **Audio:** ALAC, with a 10 ms fade at each cut edge so the cuts don't click. There is no other processing.
- **Verify:**
  - the duration equals the sum of the clips;
  - the integrated loudness over the kept ranges matches the source (the launch film measured −24.5 LUFS on both);
  - a contact sheet with one frame per clip.

## Background blur

`personmask.swift` runs `VNGeneratePersonSegmentationRequest` (accurate) on a 1080p decode of each clip. `blur-graph.txt` then:
1. Smooths the mask over time (`tmix=frames=3`), firms its edge with a `lut` and softens it with `gblur` 1.5.
2. Forces everything above `head_guard` (a fraction of the height) to count as person, so hair and the top of the head never blur or halo.
3. Blurs the background with normalised convolution: the frame times the inverted mask, blurred, divided by the blurred inverted mask. This stops the speaker bleeding into the blur as a dark halo.
4. Composites the sharp 4K speaker over the upscaled blur.

`sigma` 8 is the "10% blur" he approved: people behind him stay visible, but their faces can't be read. On a source tagged −180°, the mask is decoded rotated, so `rotate180` flips it back.

## Other voices

`clean-voices.sh` runs DeepFilterNet (`-a 12`, at most 12 dB of attenuation) over the whole track. It then mixes the filtered audio in only inside the ranges he named, using sample-accurate `volume` expressions. Outside the ranges, the output is bit-exact with the input. Check that with `cmp` on extracted PCM of a range outside the cleanup.

Export a before/after WAV for each range (`voice-cleanup-before-after/ab-<time>-{before,after}.wav`) and ask him to listen. You can't judge it by ear yourself, so say so.

Get DeepFilterNet from its GitHub releases (`deep-filter` binary for macOS arm64) and point `DEEP_FILTER` at it. Don't commit the binary.
