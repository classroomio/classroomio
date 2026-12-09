# Sound effects

Sound is half of why the graphics felt "magical". Every effect is synthesised in `scripts/sfxlib.py` from noise, sines and FFT reverb, so there is nothing to license and every hit lands on its exact frame.

## Rules

- **The voice is sacred.** No ducking, compression, EQ or loudness normalisation. Noise removal only if the user said yes when asked (see `raw-footage.md`). The stem is mixed on top with `amix=normalize=0`. Ask before adding effects at all; once the user approves, keep them under the voice.
- **Levels.** Most effects sit between −24 and −34 dB in `place()`. Impacts on hero words can go to −11 to −16. The finished stem peaks around −12 dBFS, and `finish()` pulls it down only if it goes over −6.
- **One sound per visual event.** If nothing moves on screen, nothing makes a sound. Small elements get small sounds: tick, pop.
- **Pan with the picture.** A graphic on the right is panned right (`pan` 0.4–0.7). `width=1` slightly decorrelates the channels for big, airy sounds.

## Vocabulary

| Visual | Sound |
|---|---|
| Ink reveal, a panel arrives | `whoosh(0.4–0.7, 300, 3500)` |
| Flash exit back to the speaker | `flash_whoosh(cut)` (a rising whoosh ending on the cut) |
| Hero word, a counter lands, a big reveal | `impact(size, low)`, often with `shimmer(0.9–1.2)` |
| Build-up before a hit | `riser(duration)` |
| Typing in a URL or terminal | `keys(count, duration)` or one `tick()` per letter |
| Pills, badges, buttons, seats | `pop(start, end)`, with pitch rising through a cascade |
| Success, unique items, lighting up | `chime(note)` (use a scale for sequences) |
| Errors, doubt | `glitch(duration)` |
| Something breaking | `shatter()` |
| Stamping a document | `stamp()` |
| Call ending | `hangup()` |
| Machinery and racks powering on | `thunk(pitch)` in a staggered run |
| Time reversing, a counter rolling back | `rewind(duration)` |
| Warm resolution, the end card | `swell(duration, notes)` |
| Tension under a dark scene | `drone(duration)` |

## Workflow

1. Copy each cue's beat constants into `sfx.py` comments, then place sounds at those times.
2. `mg sfx <project>`, then `mg preview <project> --sfx out.mp4`, then listen through once on speakers and once on headphones.
3. When a cue's timing changes, change its sounds in the same edit.

## Music

Two routes. **Default:** for the vertical product and customer shorts in `light-shorts.md`, use royalty-free music. For any other film, ask which route the user wants if they have not said.

- **Royalty-free from the internet.** The user asked for this on the customer shorts after calling a synthesised score "weird". Use it whenever they ask, offer it when a synthesised track is rejected, and use it by default for the light shorts.
- **Composed.** An original score, below. A track from the user's Downloads (an afrobeat loop) was rejected outright with "come up with yours. something that fits". Never use a track from there without asking.

### Finding royalty-free music

1. Search for a licence you can read. Pixabay music is free for commercial use and social media without credit. It forbids reselling the file and implying the artist endorses the product. Read the live licence page and say what you read.
2. List tracks with `WebFetch` on `https://pixabay.com/music/search/<query>/`, such as `tech explainer`, and take the track page URLs.
3. Get each file through the download route Pixabay gives a visitor: open the track page in the user's Chrome (`claude-in-chrome`) and use the page's own download control, or the download link the page itself offers. Pixabay blocks plain command-line requests with HTTP 403. Do not work around that block with spoofed headers or a faked referrer: its terms forbid bypassing access controls. If the file cannot be fetched the way a normal visitor would, ask the user to download it from the track page and tell you where it is.
4. Download five candidates with different moods into `<project folder>/music-candidates/` and give the user the list with lengths and listing notes. You cannot hear them, so recommend the quietest, cleanest ones and let the user pick. Say that you cannot hear them.
5. Trim to the film's length, fade in 1.2 s and out 2.4 s, then mix under the voice at unity gain with `amix=normalize=0`. Measure both with `ffmpeg -af ebur128`. For a −12 LUFS track under a −28 LUFS voice, `volume=-29dB` put it about 12 dB under the voice and the user accepted that level.
6. Keep the music in `renders/music-stem.wav` and mix it in from a fresh effects stem every time. Run `mg sfx <project>` first: it rebuilds `renders/sfx-stem.wav` as effects only from the current `sfx.py`. Then write the mix to a new file and move it over the stem:

   ```bash
   ffmpeg -y -i renders/sfx-stem.wav -i renders/music-stem.wav -filter_complex "[0:a]aformat=sample_rates=48000:channel_layouts=stereo[a];[a][1:a]amix=inputs=2:normalize=0:duration=longest" renders/sfx-music-stem.wav
   mv renders/sfx-music-stem.wav renders/sfx-stem.wav
   ```

   Never mix into a stem that already holds music. Changing the track or a sound cue later means re-running `mg sfx` and this mix, so the preview never carries two tracks or an old sound timing. `mg preview --sfx` then carries both.

### Composing it

`examples/teach-once/tools/music.py` synthesises a full score with nothing to license:
- an FM electric piano;
- a detuned pad;
- Karplus-Strong plucks;
- a kick, snap and hats;
- a round bass.

What made it fit:
- **Bar length from the payoff.** Set `BAR = payoffTime / n` so a downbeat lands exactly on the payoff word. Count bars back from there for the rest of the structure.
- **Structure follows the script.** Bars 0–1 are an intro, then the beat comes in. The drums drop out on the turning-point question and come back on the answer. The chords resolve to the tonic on the payoff word and ring out over the end card.
- **Calm and warm for a product video.** Use a slow major-seventh progression with a light beat, not a launch-trailer build.
- **Level.** The first mix was "a bit louder" than wanted. `music.sh` sets it about 17 dB under the voice while she speaks (−23 dB on a −15 LUFS score) and raises it to about −11 dB over the end card. It is mixed at unity gain, with no ducking.
