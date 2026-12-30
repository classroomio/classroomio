# Light shorts: the look for vertical talking-head clips

Rules from the two ClassroomIO customer shorts (1080×1920, 30–40 s each). The dark cinematic panels in `craft.md` were rejected for these as "AI slop, typical gray". Default to this look for product and customer shorts unless the user asks for the cinematic one.

## Contents

1. The look
2. Scene pattern
3. Fictional people: names and faces
4. Music
5. Ending, versions and file names
6. Review notes from the shorts

## 1. The look

- **Paper, not panels, and never plain paper.** Warm-white background (`#F7F7F7`, the engine's `.wipe.paper`) as the base tone only. It must carry real material: a scanned paper texture with soft daylight falloff, a real desk or room photo knocked back behind the cards, or the speaker's own footage blurred underneath. A flat `#F7F7F7` fill, with or without a dot grid, is a plain background and is not allowed. Ink type `#17140F`, soft ink `#6B6152`, solid brand blue `#0233BD` (`#2F5BE0` for hover and selected states), success green `#12A150`.
- **No glow, vignette or CSS gradients.** Texture comes from real material (paper grain, photos, footage), not from synthetic noise or gradient washes. Depth comes from white cards with a 1 px hairline (`#E4DFD3`) and a layered soft shadow (`0 1px 2px rgba(23,20,15,.06), 0 28px 56px -16px rgba(23,20,15,.22)`).
- **Type.** Geist 800, tracking −0.05em, 100–150 px for statements. One Instrument Serif italic accent word per headline in brand blue (*prove*, *platform.*, *link.*, *free.*). Geist Mono kickers at 22–26 px, 0.3em tracking, soft ink.
- **Motion.** Springs for arrivals, `lettersIn` with `blur: 8` (the cinematic 18–30 is too heavy on paper), blue wipe in and out. A counter, a typed URL or a crumbling card carries each beat.
- **Layout.** Keep content inside 90 px side margins and between roughly y = 150 and y = 1700. The speaker's captions are covered during full-frame cues, so the graphic must carry the line.
- **Restraint.** One hero object per frame. No emoji except where the content is a chat message.

## 2. Scene pattern

Use `full: true` scenes. The engine draws the blue-then-paper wipe and hands you the paper layer as `root`, so there is no `cinematicPanel` and no `updateCinematic`.

```js
scene({
  id: 'A1-prove', full: true, in: 3.1, out: 5.4,
  build(root) { /* kickerLabel, headline, accentWord, whiteCard ... */ },
  update({ T, s }) { /* lettersIn, spring, ep */ }
});
```

- The last scene before the end of the video sets `hardOut: true` so it holds to the final frame.
- A cue beside the speaker (no `full`, no matte) suits a small card in an empty part of the frame, such as an AI prompt card above the head. It never covers the face or the captions.
- `references/examples/light-shorts/helpers.js` has `kickerLabel`, `whiteCard`, `headline`, `accentWord`, `faceDot`, `initialsDot` and the palette constants.
- `logoMark(parent, height, color)` is `height × 1.375` wide. Centre it with `left = (tile − width) / 2`, or it spills out of its tile.
- Brand tiles for real tools (WhatsApp, Google Drive) come from Simple Icons, see `assets.md`.

## 3. Fictional people: names and faces

- **American names** for fictional students, learners and customers (Emily Carter, Jake Morrison, Olivia Bennett, Ryan Foster, Megan Sullivan). Not names from the speaker's own region, and no placeholder names that point there.
- **Avatars are the team's own faces**, not stock photos and not initials. Ready headshots are on the team image CDN at `https://assets.cdn.clsrio.com/www/team/<name>/<name>-192x192.png`, one folder per person; see `assets.md` for the names and sizes. Do not commit faces to this repository. Ask for a team photo only if nobody on the CDN suits the cue.
- Match gender between face and name.
- One recurring "student" face (the user may supply one) can hop between icons as a hero avatar. Use a 112 px circle with a 5 px white border.
- Use a fictional company domain in demo URLs (`academy.yourcompany.com/join`), not the product's own domain, when the line is about the customer's own academy.

## 4. Music

The user rejected synthesised music for these shorts ("weird"). Find royalty-free music online instead; see `sound.md`.

## 5. Ending, versions and file names

- Append the ClassroomIO sign-off after the CTA card with a straight cut. See `pipeline.md` (Appending an end screen).
- Put the project in `~/Videos/marketing/<exact source file name without extension>/`. If the file name and the spoken content disagree, say so, then keep the file name.
- Name deliverables `<Video name> - 1080p.mp4` and `<Video name> - 1080p (no sound effects).mp4`, in `previous/` as well.
- Deliver 1080p only unless the user asks for 4K. Do not start a 4K render before they say so.

## 6. Review notes from the shorts

- A text swap that happens mid-frame (a "Copy" button turning into "Copied ✓") ghosts under motion blur. Fix the button's width and fade one label out, then the other in, over about 0.15 s.
- Scenes with faces need `preload()` for each image, or the first frame renders without them.
- Typed strings finish before the beat they set up (a URL before the "Copy" press).
- Check the exact frame of each hand-off with `mg check`. The first frame of a wipe and a cue's last frame are where bugs hide.
