# Graphics on his footage

## Layers

Every scene is a stack of plain layers over the untouched shot. There are three kinds:
- **Behind:** `const behind = fkBehind(root)`, with `prepare(T) { return fkPrepareMatte(T); }` and `fkUpdateBehind(behind, T)` as the first call in `update`. Its content is cut out wherever he is, so it sits in the room or the sky behind his head. Use it for titles, headlines, the help-center pages in the sky and the sync cards.
- **Front:** any element added straight to `root`. It covers him, so keep it below his chin or to his sides. Use it for things in his hands, the name card and the carousel.
- **Both in one scene:** the article card in his hand is a front layer, and the headline above it is a behind layer. The per-layer CSS mask (`mattes/css/f_NNNNN.png`) is what makes this possible. `mg`'s scene-wide `behind` range can't mix the two.

Keep the speaker visible in every frame. Full-frame graphic panels are out (see SKILL.md).

## Type

- `fkGuides(parent, [y])` draws the dotted full-width line, plus the soft fade at the top of the frame that keeps white type readable over a bright sky. `fkUpdateGuides(g, T, at, out)` draws the line on.
- `fkWords(parent, text, { size, top })` and `fkUpdateWords(set, T, at, out)` give the word-by-word mask slide: 4 frames between words, 9 frames per word.
- **Sizes:** the title is 230 px at top 150. Headlines are 92–120 px at top 70, one line, centred.
- `fkLowerThird(root)` and `fkUpdateLowerThird(l, T, at, out)`: the name in 64 px Geist and the role in 24 px Geist Mono, on a dotted line at y 678 from the left edge. There is no card behind them.
- Put headlines in the sky, behind his head. Never put text across his face.

## Driving graphics with his hands

1. `hands.py` prints the moments when a hand is raised. Line those up against the word timings, then look at the frames: open palms, a hand raised on a key word, and both hands meeting are the gestures worth using.
2. `fkHand(T, 'L' | 'R', fallback)` gives a smoothed hand centre in canvas pixels. It widens its search window when tracking drops out. `'L'` and `'R'` mean the left and right of the frame, not his own left and right.
3. `fkPair(T, fallback)` gives both hands when two are tracked. Read it at the exact moment the hands meet, then freeze that point as the merge position. Don't follow the hands live through a merge, or the payoff wobbles.
4. **Patterns that worked:**
   - **Hold:** a card rises out of a raised hand on the word (`spring` scale 0.15 → 1) and follows the hand (`fkHand` every frame).
   - **Merge:** the two cards fly to the meeting point (`ease.inCubic`), then a flash, a ring shockwave and `fkSparks`, then the payoff rises out of his hands. At the KB merge, the four hero appearances fan out.
   - **Throw:** a flag pops out of a raised hand and flies to its target in the graphic.
   - **Hang:** tags swing from his open hands on a string (sine rotation), then fuse when his hands come together.
   - **Release:** a badge rises from where his hands meet.
5. Check the alignment on stills: overlay `HANDS` points on the frames from `pose/frames` at the chosen times.

## Real material

| Material | Where it comes from |
|---|---|
| Help-center home pages (themes silk, aurora, dots, image; light, dark and accent variants; hero layouts h1–h3; one and two spaces) | `~/.capy/artifacts/captain-knowledge-base-feature/renders/CLAA-146/hero-*.png`, `CLAA-145/hero-h*-*.png`, `CLAA-191/*home*.png`. For the CTA cards, crop the top 1440×760 to a 16:9-ish card. |
| KB article card | `fkArticleCard`, which mirrors `apps/dashboard/src/lib/features/kb/components/lesson-reading/lesson-kb-page-card.svelte`: cover strip, emoji, read time, Verified, Required, "Read". Covers are the KB defaults in `kb-page-covers.ts` (Unsplash ids). |
| Academy course card | `fkAcademyCourseCard`, which mirrors `packages/ui/src/custom/course-card/course-card.svelte` (LMS surface). The default banner is `apps/dashboard/static/images/course-default-image.webp`. |
| Tool logos | Simple Icons paths in `img/logos.js` (`window.LOGO_PATHS_SI`), drawn with `brandLogo`. The ClassroomIO mark is `LOGO_PATHS` / `fkCioSvg`. |
| Photos | Unsplash, direct `images.unsplash.com/photo-<id>?w=…` URLs. Never use Unsplash+. |

Check every product detail you show against the code: field names, labels ("Updated after lesson", "Required", "Verified") and the URL he says.

## A and B

- **Name the moments by the line** (`01 title`, `02 docs + academy` … `10 CTA`), and keep the beat constants in each scene (`const A_DOCS = { bring: 6.59, … }`) so a retime is a one-line change.
- **Make A and B differ in idea,** not only in style. In the launch film, A held things in his hands and kept the composition small. B sent light trails from his hands into bigger compositions in the sky.
- **Offer options for a single moment when he asks for them.** For the ending's carousel, conveyor and fan, use one scene file that switches on `window.CTA_MOTION`, and one small project per option that links everything else.
