# Assets: faces, logos, ink, fonts

Put each kind of image in its own `img/<folder>/` and run `mg manifest <project>`. Scenes pick images with `asset('faces', index)`. Keep large photo sets outside the repo, in the project folder or a shared assets folder linked into `img/`.

## Faces and photos (Unsplash)

- Free for commercial use with no attribution required: https://unsplash.com/license. Avoid images marked Unsplash+ (premium).
- Find candidates by searching unsplash.com. Download chosen photos at the size you need: `https://images.unsplash.com/photo-<id>?w=640&h=640&fit=crop&crop=faces&q=85&fm=jpg` for portraits, `w=1600` for rooms and backgrounds.
- Build a contact sheet of candidates and choose deliberately. Aim for:
  - varied ages, genders and skin tones;
  - consistent lighting within a scene;
  - no visible brand logos;
  - nobody famous.
- **Rule:** stock faces only ever play anonymous attendees, learners or trainers. Never present them as named customers, testimonials or endorsements. Named people on screen are fictional and say so in the credits.
- Useful folders from the launch film: `faces` (portraits), `bw` (black-and-white portraits for walls), `room` (people in rooms, for course thumbnails), `light` (bokeh and light leaks, screen-blended), `dust` (particles on black, screen-blended).

## Team faces

For customer and product shorts, avatars are the team's own faces, not stock photos and not initials.

- **Where they live:** the ClassroomIO Design System artifact (https://claude.ai/artifact/A4oxEsWm7Ye41vBu9vNtiD, shared with the organization, not public) holds ready crops at `project/assets/images/team-faces/`: `f2`, `f4`, `f6` (women), `m1`, `m3`, `m5`, `m7`, `m8` (men) and `student-hero`. They are deliberately not in this repository, which is public. Fetch each with the Artifact tool (`action: "read"`, that `url`, `path: "project/assets/images/team-faces/<id>.png"`) and copy it into the project's `img/faces/`. Never commit them here.
- If the design system is unreachable, or the user supplies a new photo, crop faces as below and add the new crops to the design system's `team-faces/` folder (list its files first, re-read it, then publish with `files`).

- When cropping new faces, build a contact sheet of every face before wiring any in. Estimate each face centre from the first sheet and recrop until faces sit in the middle.
- Crop a square about 150 px around each face, resize to 256 px with Lanczos, save as `img/faces/<id>.png` and draw it with `faceDot` (`examples/light-shorts/helpers.js`). Call `preload()` for each file.
- Spread the faces across cues: rows, chat bubbles, calendar chips, a hero avatar. Match gender between face and name.
- Names beside the faces are fictional and American (Emily Carter, Jake Morrison…). The faces are never captioned with the real people's names.
- If the user sends one extra photo for a recurring character, crop it to the face the same way.

## Logos (Simple Icons)

- CC0. The SVGs come from the `simple-icons` npm package (in this repo: `node_modules/.pnpm/simple-icons@*/node_modules/simple-icons/icons/<slug>.svg`).
- Copy the ones you need into `img/logos/`. Write `img/logos.js` as `window.LOGO_PATHS_SI = { zapier: ['<path d>', …], … }` and load it in `index.html`. Then `brandLogo('zapier', 64, '#FF4F00')` draws it.
- Use each brand's own colour on its mark. Trademarks are for showing integrations that really exist, never to imply a partnership.

## Ink reveals

- Use photos of ink blooming in water: dark ink on a light background, from Unsplash.
- Run `ink-alpha.py <photosDir> <project>/img/ink`. Name the inputs `ink1_*.jpg`, `ink2_*.jpg`, … so `updateCinematic(..., { inks: ['ink1', 'ink2'] })` can pick a pair.
- Without ink images, the reveal falls back to a soft growing disc.

## Fonts

All are bundled in `templates/project/fonts` and licensed under OFL:
- Geist and Geist Mono (the ClassroomIO design system);
- Instrument Serif regular and italic (the payoff word).

Add others with `@font-face` in `lib/styles.css`, and only use fonts whose licence allows embedding in video.

## Credits

Keep a `CREDITS.md` in the project that lists:
- each photo (Unsplash URL and photographer when known);
- the logo set and its licence;
- the fonts and their licence;
- the illustrative names used (companies, people).
