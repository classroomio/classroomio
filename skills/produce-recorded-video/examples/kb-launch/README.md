# Knowledge Base launch film (December 2026)

This is the 93 s founder announcement this skill was built from. Version A was the one he picked, with the carousel ending.

| File | What it is |
|---|---|
| `cutlist.json` | 15 clips from a 4:35 take, with retakes dropped and the Notion sections moved up. The background blur is on. |
| `scenes-a.js` | Moments 1–4: the title with the wave and name card, docs and academy merging into four help-center appearances, not replacing Notion/Confluence, and the Notion sync with the "Never out of date" badge from his hands. |
| `scenes-a2.js` | Moments 5–10: feature pills, the article docked into a lesson and marked Required, reading inside the lesson, the drift flag thrown from his raised hand, pricing tags hanging from his hands, and the CTA address bar with a click. |
| `cta-cards.js` | Ten home-page cards along the bottom during the CTA, in three motions (`window.CTA_MOTION` 1 conveyor, 2 fan, 3 carousel). He picked 3 with 640 px front cards. |
| `sfx.py` | Every Mixkit cue for version A, timed to the beat constants. |

The project's `index.html` loads `lib/engine.js`, `lib/cinema.js`, `img/hands.js`, `img/logos.js`, `scenes/footage-kit.js`, `scenes-a.js`, `scenes-a2.js`, then `<script>window.CTA_MOTION = 3;</script>` and `cta-cards.js`.

These are the image folders the scenes expect, with their sources:
- `img/themes/`: help-center screenshots, 1440×1100;
- `img/cards/`: `card-0.jpg`…`card-9.jpg`, cropped home pages;
- `img/covers/`: KB default covers by Unsplash id, which also feed the course card banner.

`mattes/css/` comes from `scripts/mattes-css.py`. The images aren't committed.
