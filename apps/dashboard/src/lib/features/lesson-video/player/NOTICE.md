# Player font data

`fonts.json` holds single-stroke glyph outlines, as flat polylines, for the three handwriting faces the board draws with:

- `EMSReadability` and `EMSReadabilityItalic` — the chalkboard and tablet faces.
- `EMSFelix` — the notebook face.

The outlines are derived from single-stroke handwriting fonts released under the **SIL Open Font License 1.1** (https://scripts.sil.org/OFL). The OFL permits embedding and redistribution of derived glyph data as long as the derived work is not sold on its own and this notice travels with it. The plain Hershey glyph set that some shapes borrow from carries its own permissive terms and is likewise redistributable.

Each face is stored as `{ adv, ascent, descent, capHeight, xHeight, unitsPerEm, g }`, where `g` maps a character to `advance|stroke,stroke,...` and each stroke is a run of `x,y` pairs in font units. `player/geom.js` reads it; nothing at runtime downloads a font file.
