"""Turns the website's two woff2 fonts into the TTF files Android can read.

Run from anywhere:
    uv run --no-project --with fonttools --with brotli python apps/android/scripts/make_fonts.py

The website stretches its title letters 1.35 times tall with CSS. Here the stretch goes into the font
itself, so lines wrap and large text sizes keep their space. Nunito stays one file with every weight.
Both fonts are under the SIL Open Font License, which allows changed copies. The app shows both licences.
"""

from pathlib import Path

from fontTools.misc.transform import Scale
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

TALL = 1.35
WEB = Path(__file__).resolve().parents[3] / "web/public/fonts"
OUT = Path(__file__).resolve().parents[1] / "app/src/main/res/font"


def stretch(font: TTFont) -> None:
    glyphs = font.getGlyphSet()
    drawn = {}
    for name in font.getGlyphOrder():
        parts = DecomposingRecordingPen(glyphs)
        glyphs[name].draw(parts)
        pen = TTGlyphPen(None)
        parts.replay(TransformPen(pen, Scale(1, TALL)))
        drawn[name] = pen.glyph()
    for name, glyph in drawn.items():
        font["glyf"][name] = glyph
    up, down = font["head"].unitsPerEm, round(font["head"].unitsPerEm * 0.16)
    font["hhea"].ascent, font["hhea"].descent, font["hhea"].lineGap = up, -down, 0
    os2 = font["OS/2"]
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = up, -down, 0
    os2.usWinAscent, os2.usWinDescent = up, down
    for name_id, text in ((1, "Duck Title"), (4, "Duck Title"), (6, "DuckTitle-Tall")):
        font["name"].setName(text, name_id, 3, 1, 0x409)


OUT.mkdir(parents=True, exist_ok=True)
for source, target, change in (("title", "duck_title", stretch), ("nunito", "nunito", None)):
    font = TTFont(WEB / f"{source}.woff2", recalcTimestamp=False)
    if change:
        change(font)
    font.flavor = None
    font.save(OUT / f"{target}.ttf")
    print(target, (OUT / f"{target}.ttf").stat().st_size)
