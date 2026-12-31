---
name: produce-recorded-video
description: Turn a video the founder recorded himself (a launch announcement, feature walkthrough or message to camera, usually a raw iPhone take with retakes) into a finished, full-production film. The skill covers the cut (retakes, fillers, reordering), a subtle background blur, cleanup of other voices, and graphics designed on his own footage. Animations are driven by his hand gestures, product UI is real, the help center's real themes appear, real sound effects are used, A and B options are built for every moment so he can pick, and the final file goes in ~/Videos/marketing. Use whenever the user hands over a recording of himself and asks to edit it, "make it a launch video", add graphics or animations to it, or make it feel produced. Use edit-video for short social clips and captions, and motion-graphics for its rendering engine and graphics on footage that is already finished.
user-invocable: true
---

# Produce a recorded video

The founder records himself talking to camera. This skill turns that take into a film that feels produced: a clean cut, a calmer background, graphics that live in his footage and react to his hands, real product material, and sound design. It was written from the Knowledge Base launch film (December 2026), and every rule below comes from his feedback on it.

The rendering engine is the `motion-graphics` skill's `mg` tool (HTML scenes rendered frame by frame, mattes, motion blur, previews). This skill adds the editing and the footage-first style on top, plus these tools in `scripts/`:

| Tool | What it does |
|---|---|
| `build.py` + `blur-graph.txt` + `personmask.swift` | Cut list → HDR edit, with an optional Vision-masked background blur |
| `clean-voices.sh` | DeepFilterNet on given ranges only; every other sample stays bit-exact |
| `sdrread.swift` | Apple's own HDR→SDR tone map, for the graphics base |
| `hands.py` | Vision hand poses → `img/hands.js`, plus a list of raised-hand moments |
| `mattes-css.py` | Behind mattes → per-layer CSS masks |
| `runtime/footage-kit.js` | Scene helpers: hands, behind layers, the title and name styles, real ClassroomIO cards |
| `mixkit.py` + `kit.py` | Free Mixkit sound effects, placed on frames in `sfx.py` |
| `render-chunks.sh` | Chunked `mg render` with retries, for a laptop that drops |

Working code for the whole film is in `examples/kb-launch/`.

## What the founder wants

These are his calls. Treat them as the brief.

**The edit**
- **Cut first, graphics later.** The first pass is a plain edit. Cut empty words, false starts and earlier takes, keep the best take, and make it flow like a launch. Reordering sections is allowed when it tells the story better (the sync section moved up). Say what you reordered and what you dropped.
- **Don't change the colour, the volume or the audio** unless asked. The raw edit keeps the source's HDR and the voice bit for bit.
- **Background blur only on request, and subtle:** about "10%" blur (a Gaussian sigma of 8 on a 1080 mask). People behind him stay visible as shapes and their faces can't be read. No halo or artefacts on his head: `head_guard` keeps the top of the frame sharp.
- **Other voices only at the times he names,** "without really altering my voice". DeepFilterNet with a 12 dB cap, applied only in those ranges. Save before/after WAVs of each range so he can listen.

**The graphics**
- **On his footage, never on a shaded panel.** He rejected full-frame cuts to a darkened, blue-washed photo: "what's the point of this shaded dark blue background". Everything sits on his own shot: in the sky behind his head, beside him, or in his hands. `motion-graphics`' rule against plain backgrounds still applies, and his footage is the background.
- **The title style he kept:** Geist 500, white, very large (230 px on the 1920 canvas), words sliding up one at a time out of a mask, on a thin dotted line across the full width, behind his head, under a soft dark fade at the top of the frame. Every headline uses the same style (`fkWords`, `fkGuides`). Don't restyle it with heavy weights, serif italics or glow: "why did you change the text Knowledge Base style? the original was what i liked."
- **The name card is plain type on a dotted line,** with no dark card behind it (`fkLowerThird`). His title is "Founder, ClassroomIO", not co-founder.
- **Animate with his hands.** Track his hands and launch, hold and merge graphics where they are. One thing appears in each hand ("docs on one hand, Academy on one hand"), and when he brings his hands together the two things merge and the payoff appears. A raised hand throws a flag; open hands hold price tags; hands meeting release a badge.
- **Real product, not drawings of it.** Use the real KB article card, the real academy course card and the real help-center home pages in their themes and hero appearances. Drawn diagrams are only for ideas with no UI (the Notion sync).
- **Show every appearance, in light mode by default.** He asked why the help-center pages were all dark. Use the light variant unless the moment is about dark mode, and show the range: all four hero appearances at the merge, and about ten home-page configurations at the end.
- **Hold long enough to read.** About one second was too short; he asked for two more. A graphic the viewer should read stays at least 3 s.
- **Give the ending a moment.** The URL is typed in, a "Get started" button is clicked, and the product shows along the bottom of the frame. He picked a 3D carousel of home-page cards, and asked twice for bigger cards (the front card about 640 px wide).

**Sound**
- **Real sound effects, not synthesised ones.** "Get free sounds" that flow with the graphics. Use Mixkit (free for commercial use, no credit) and keep a licence note next to the video. One sound per visual event, under the voice at unity gain.
- **No music** unless he asks.

**The process**
- **A and B for every moment.** Build both versions of the whole film, not only the first few moments ("is it intentional that you aren't editing the full video?"). Name the clips by moment and letter. Show a frame-check still with every update.
- **Ask, don't assume, on taste.** When he picks, change only what he named, re-render that range and replace the final.
- **Ship 1080p only.** No 4K, captions, 9:16 or 1:1 versions, and no music, unless he asks.
- **Cleanup comes last, and only with his yes.** List every file with its size and ask before deleting (see step 9).

## Steps

### 1. Look and transcribe

- Probe the source: duration, resolution, HDR (HLG, Dolby Vision), rotation tag, frame rate.
- Transcribe with word timings: `whisper-cli -m ~/.cache/cio-video/whisper/ggml-large-v3-turbo.bin -ojf …`.
- Find every take of every line. Read the script if there is one, as a story guide only; what he said on camera wins.

### 2. The raw edit

Write `cutlist.json` (see `examples/kb-launch/cutlist.json`): `source`, `fps`, and `clips` with `section`, `in`, `out` and the spoken `text`. Cut on word boundaries and keep breaths short. Then:

```bash
P=skills/produce-recorded-video/scripts
python3 $P/build.py --cutlist cutlist.json --out "~/Videos/marketing/<slug>/<Name> - raw edit v1.mp4" --work ~/.capy/work/<slug>/segs
```

Add `"background_blur": {"sigma": 8, "head_guard": 0.38, "rotate180": true}` only when he asks for blur (`rotate180` is for iPhone files tagged −180°). Voice cleanup on his ranges: `$P/clean-voices.sh in.mp4 out.mp4 "12.95-25.65,45.133-51.067"`. Verify against the source: duration, loudness (`ebur128`) and a contact sheet. `references/edit.md` has the details.

### 3. Prepare the graphics base

- **SDR base:** run `sdrread` on the edit, piped into ffmpeg (h264, 4K, `hflip,vflip` if rotated), then mux it with the edit's audio stream copied. Graphics are designed and judged in SDR. Don't let ffmpeg tone-map HLG itself.
- **mg project:** `mg init <work>/proj <base.mov>`, then `mg transcribe`.
- **Mattes for the whole film:** extract every frame, run `person-matte`, then `behind-matte.py --no-captions`, then `mattes-css.py` into `mattes/css/`. Link `mattes` into the project.
- **Hands:** extract frames at 960×540 and 30 fps, run `pose.swift` (in `motion-graphics/references/examples/teach-once/tools/`), then `hands.py pose.jsonl img/hands.js`. Overlay the hand centres on a few frames to confirm they line up.
- **Real material:** copy the help-center theme screenshots, logos (`img/logos.js` with Simple Icons paths), KB cover photos and the course default image into `img/`. `references/graphics.md` says where each one lives.

### 4. Plan the moments

Map every gesture from `hands.py` and every line to a moment. For each moment, write A and B in one sentence each, saying where his hands drive it. Send him the table (moment, time, line, A, B) and start building straight away; his picks only choose between the two.

### 5. Build A and B

Use one project per version that shares `lib`, `img`, `mattes` and `footage-kit.js` (`projB` links to `projA`). Scenes follow `motion-graphics`' engine rules (`update` is a pure function of `T`). Use `footage-kit.js` for:
- **hands:** `fkHand`, `fkPair`;
- **behind-the-speaker layers:** `fkBehind`, `fkUpdateBehind`, `fkPrepareMatte`;
- **type:** `fkWords`, `fkGuides`, `fkLowerThird`;
- **real UI:** `fkArticleCard`, `fkAcademyCourseCard`, `fkBrowser`, `fkLessonCard`, `fkReceipt`, `fkAddressBar`;
- **particles:** `fkSparks`.

Run `mg check` at 6–12 times per moment and look at every sheet before rendering. `references/graphics.md` has the patterns.

### 6. Sound

Fetch candidates with `mixkit.py index …`, then download the chosen ids with `mixkit.py get …`. Place them in each project's `sfx.py` with `hit()` (onset on the frame) and `peak()` (loudest point on a cut), at the times of the scene's beat constants. Then run `mg sfx`. `references/sound.md` has the vocabulary and levels used.

### 7. Render, cut, verify

```bash
caffeinate -dims $P/render-chunks.sh <proj> 0 93.117
mg preview <proj> --sfx previews/A-full.mp4
```

- **Cut the per-moment clips** from the preview into `~/Videos/marketing/<slug>/motion/`, named `NN <moment> - A.mp4` and `- B.mp4`, plus `<Name> - motion full - A.mp4` and `- B.mp4`.
- **Verify every delivery** before sending it:
  - the frame count matches the edit;
  - a contact sheet across the whole film shows every moment (a dropped render leaves blank frames and still encodes);
  - integrated loudness over a stretch with no effects matches the edit, which proves the voice is untouched.

`references/render.md` covers the laptop disconnects.

### 8. Picks and the final

Copy the version he picks to `~/Videos/marketing/<slug>/<Name> - final (motion A).mp4`. For later notes, change the scene, re-render only its range with `render-chunks.sh`, re-run the preview, and replace the final and the matching clips. Check the frame count again, and send a still from the final file.

### 9. Clean up

Once he says it's done, list what's in the marketing folder and the work folders, with sizes:
- the earlier cuts;
- the A/B clips;
- option clips;
- edit files;
- before/after audio;
- the working project (`~/.capy/work/<slug>`), which is needed for any later change.

Propose keeping only the final and the sound-effects licence note. Delete only what he confirms, with `rm`. Never touch the source recording.

## References

| Need | File |
|---|---|
| Cut list, takes, HDR, blur, voice cleanup | `references/edit.md` |
| On-footage style, gestures, behind layers, real product material, A/B moments | `references/graphics.md` |
| Mixkit, the licence, cue vocabulary and levels | `references/sound.md` |
| SDR base, mattes, chunked renders, previews, verification, disconnects | `references/render.md` |
| The full Knowledge Base launch film | `examples/kb-launch/README.md` |
