# Render and verify

## SDR base

The founder's iPhone files are HLG HDR, often with Dolby Vision. For the graphics base:

```bash
swiftc -O scripts/sdrread.swift -o ~/.cache/produce-recorded-video/sdrread
~/.cache/produce-recorded-video/sdrread "<edit>.mp4" | ffmpeg -f rawvideo -pix_fmt bgra -s 3840x2160 -r 60 -i - \
  -vf hflip,vflip -c:v libx264 -crf 14 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 base-sdr-4k.mp4
ffmpeg -i base-sdr-4k.mp4 -i "<edit>.mp4" -map 0:v -map 1:a -c copy source-sdr.mov
```

- Drop `hflip,vflip` when the source has no 180° rotation tag.
- The audio is a stream copy, so the motion preview's voice is the edit's voice.
- The final ships as SDR BT.709 at 1080p (`mg preview --sfx`). An HDR master is a separate job, and only when he asks.

## Mattes for the whole film

The graphics use behind layers almost everywhere, so build mattes for every frame once:

```bash
ffmpeg -i source-sdr.mov -vf scale=1920:1080 -fps_mode passthrough -q:v 2 -start_number 0 mattes/src/f_%05d.jpg
~/.cache/motion-graphics/person-matte mattes/src mattes/person
python behind-matte.py mattes --no-captions
python scripts/mattes-css.py mattes/behind mattes/css
```

Split the extraction into ranges (about 2,500 frames each) on a laptop. Then link `mattes` into each project.

## Rendering on a laptop that drops

The founder's MacBook disconnected about 70 times a day during the launch film. Long `mg render` runs died with `page.screenshot: Timeout 30000ms exceeded` in every worker. The blur and encode steps still "succeeded", so the B film came out with no graphics after 0:38, and a contact sheet was the only thing that caught it.

- Render through `scripts/render-chunks.sh <proj> <from> <to>`, which uses 6 s chunks with up to three retries per chunk, under `caffeinate -dims`.
- After every render, check `renders/frames-1080p/log_*.txt` for `TimeoutError`, and check that a frame inside each scene is a real PNG, not a link to `blank.png`.
- A background operation can hit its timeout while the Mac sleeps. Check the logs before restarting, and re-render only the missing ranges.

## Cutting and verifying

```bash
cut() { ffmpeg -y -ss $2 -to $3 -i $1 -c:v libx264 -crf 17 -preset medium -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 256k -movflags +faststart "$4"; }
```

Before sending any file:
1. **Frame count:** use `ffprobe -count_packets`. It must equal the edit's.
2. **Contact sheet:** take 12–14 frames across the whole film and look at it. Every moment must be there.
3. **Voice:** check integrated loudness (`ebur128`) over a 2–3 s stretch with no effects in the final and in the edit. The two must match.
4. **A still from the final file** goes in the message, not only from `mg check`.

## Speed

At 1080p with 4 sub-frames, a 93 s film with graphics nearly everywhere took 25–40 min per version with 5 jobs on an Apple-silicon laptop. A preview encode takes about 80 s.
