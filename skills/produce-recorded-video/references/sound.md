# Sound

## Source and licence

The sound comes from Mixkit, under the Sound Effects Free License: free for commercial use, no attribution required, and no redistributing the files on their own. Read https://mixkit.co/license/ again before release, and save a short `sound-effects-licence.md` next to the final video. Keep the downloaded files in `~/.cache/produce-recorded-video/mixkit` (`PRV_SFX`), never in the repository.

`mixkit.py index <categories…>` scrapes the category pages for ids, titles and lengths. `mixkit.py get <ids…>` downloads the previews, which are the full sounds, and converts them to 44.1 kHz mono WAV for `sfxlib`.

## Placing sounds

In the project's `sfx.py`:

```python
import os, sys
sys.path.insert(0, os.environ.get('PRV_SCRIPTS', 'skills/produce-recorded-video/scripts'))
from sfxlib import *          # motion-graphics' bus (mg sfx puts it on PYTHONPATH)
from kit import hit, peak
begin(<duration>)
hit(12.35, 2903, -14, 0, 1)   # onset on the frame: impacts, pops, ticks
peak(12.33, 2635, -21)        # loudest point on the frame: whooshes into a cut or merge
finish(sys.argv[1])
```

Pan with the picture: a graphic on the right gets 0.4–0.7. Use `width=1` for big airy sounds.

## Vocabulary used in the launch film

| Visual | Mixkit id (title) | Level |
|---|---|---|
| Card or tile pops in | 3005 (explainer pop), 2357 / 2358 (pop alerts) | −22 to −30 dB |
| Sparkle from a hand | 3083 (magic sparkle touch), 871 (fairy sparkle) | −22 to −32 |
| Panel or card slides in | 3120 (technology transition slide) | −24 to −28 |
| Title reveal shimmer | 2633 (sweeping sparkle presentation) | −20 to −27 |
| Big merge or payoff hit | 2903 / 2902 (movie whoosh impact) | −14 to −17 |
| Whoosh into a merge | 2635 (futuristic cinematic sweep) | −20 to −23 |
| Light trail or line drawn | 2634 (futuristic transition sweep), 1464 (quick swoosh) | −24 to −31 |
| Strike-through, a break | 2952 (break tech impact), 2595 (small glitch) | −18 to −26 |
| Typing | 1125 (soft typewriter click), one per character | −30 to −34 |
| Confirm, sync arrived | 2520 (high tech bleep), 2870 (correct answer) | −20 to −24 |
| Stamp (REQUIRED, FREE) | 772 (quick zoom impact), 2364 (hard pop click) | −16 to −21 |
| Button click | 1120 (click box check), 2568 (interface tone) | −22 to −28 |

The stem peaked at −16 to −18 dBFS. Integrated loudness over a stretch with no effects must equal the edit's.
