"""Version A sound cues. Mixkit effects (free licence) via sfx/kit.py; times match scenes/a.js beat constants."""
import os
import sys
sys.path.insert(0, os.environ.get('PRV_SCRIPTS', 'skills/produce-recorded-video/scripts'))
from sfxlib import *
from kit import hit, peak

begin(93.117)

# A1 title: wave sparkle, trail into the lower third, name rises behind him
hit(0.22, 3083, -24, -0.3)
peak(0.55, 1464, -27, -0.5)
hit(0.6, 3005, -24, -0.6)
hit(1.05, 871, -32, -0.6)
hit(2.99, 2568, -31)
hit(3.62, 2633, -21, 0, 1)
hit(4.5, 2902, -16, 0, 1)
peak(5.08, 1490, -27)

# A2 docs in the right hand, academy in the left, fused where the hands meet
hit(6.59, 3005, -22, 0.4)
hit(6.6, 3083, -29, 0.4)
hit(8.4, 2358, -27, 0.45)
hit(9.16, 2358, -28, 0.5)
hit(9.97, 3005, -22, -0.5)
hit(9.98, 3083, -29, -0.5)
hit(11.12, 1120, -27, -0.5)
peak(12.33, 2635, -21)
hit(12.35, 2903, -14, 0, 1)
hit(12.45, 2633, -25, 0, 1)

# A3 not replacing: ink in, strike, tiles, flash out; sky tiles
hit(14.9, 3120, -27)
hit(15.4, 2952, -20)
hit(14.52, 3005, -23, -0.3)
hit(15.14, 3005, -23, 0.3)
peak(16.35, 1464, -30)
hit(17.91, 2358, -26, -0.6)
hit(19.25, 2358, -26, 0.6)
hit(20.97, 2344, -22, 0, 1)
hit(21.47, 2586, -28, 0, 1)

# A4 sync: cards, cable, edits travelling both ways, live sync, badge from the hands
hit(23.15, 3120, -24, -0.6)
hit(23.6, 3120, -25, 0.6)
hit(24.0, 2634, -27, 0, 1)
for index in range(3):
    hit(26.19 + index * 0.08, 1125, -30, -0.6)
hit(27.57, 2635, -22)
hit(28.17, 2520, -24, 0.6)
for index in range(4):
    hit(29.34 + index * 0.08, 1125, -30, 0.6)
hit(29.19, 2635, -23)
hit(29.74, 2520, -24, -0.6)
hit(32.83, 2669, -22, 0, 1)
hit(33.0, 2357, -27)
hit(36.03, 3005, -24, 0.6)
hit(36.77, 2870, -20)
hit(36.78, 3082, -26, 0, 1)
peak(37.8, 1464, -31)

# A5 so many things: headline, feature pills
hit(38.4, 3120, -28)
for index, pan in enumerate([-0.6, -0.6, -0.6, 0.6, 0.6, 0.6, 0.6]):
    hit(39.15 + index * 0.12, 2357, -29, pan)

# A6 link an article to a lesson, then make it required
hit(41.1, 3120, -25, 0.6)
hit(43.03, 2350, -24, -0.4)
hit(44.46, 1120, -24, 0.4)
hit(46.68, 2568, -28, 0.6)
hit(48.42, 871, -28, 0.5)
hit(51.19, 2520, -24, 0.5)
hit(53.22, 2364, -21, 0.5)

# A7 read it inside the lesson, then the next lesson unlocks
hit(54.55, 3120, -26, 0.6)
hit(54.89, 2357, -27, -0.5)
hit(56.08, 2595, -26, -0.5)
hit(59.42, 3120, -24, 0.6)
hit(62.34, 2520, -22, 0.6)
hit(63.38, 2870, -22, 0.6)
hit(63.48, 2568, -27, 0.6)

# A8 drift: article changes, the flag leaves his raised hand and lands on the lesson
hit(64.5, 3120, -26, -0.6)
hit(65.03, 3120, -26, 0.6)
for index in range(3):
    hit(67.04 + index * 0.08, 1125, -30, -0.6)
hit(69.03, 2635, -23)
hit(70.14, 3083, -22, -0.4)
hit(70.15, 2358, -26, -0.4)
hit(71.34, 2364, -24, 0.6)
hit(74.55, 2870, -21, -0.3)
hit(74.56, 3082, -27, -0.3)

# A9 pricing: tags on each hand merge into one subscription, Knowledge Base turns free
hit(78.22, 2358, -25, 0.6)
hit(79.43, 2358, -25, -0.6)
peak(82.15, 2635, -22)
hit(82.18, 2903, -15, 0, 1)
hit(84.28, 2633, -22, 0, 1)
hit(84.3, 2870, -24)
hit(84.55, 2357, -27, 0.3)

# A10 CTA: address bar, typing, enter, button click, cheers
hit(88.16, 3120, -25)
for index in range(25):
    hit(88.48 + index * (89.94 - 88.48) / 25, 1125, -34)
hit(90.39, 2634, -22, 0, 1)
hit(90.4, 2568, -24)
hit(90.54, 2357, -25, 0.4)
hit(91.39, 1120, -22, 0.4)
hit(92.17, 3083, -24, -0.3)
hit(92.2, 871, -28, -0.3)

# CTA cards: carousel rises and spins, boost on get started
hit(87.6, 2350, -25, 0, 1)
hit(90.42, 2635, -25, 0, 1)

finish(sys.argv[1])
