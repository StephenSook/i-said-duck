"""Turns the website's two woff2 fonts into the TTF files an iPhone can read.

Run from anywhere:
    uv run --no-project --with fonttools --with brotli python apps/ios/scripts/make_fonts.py

The website stretches its title letters 1.35 times tall with CSS. Here the stretch goes into the font
itself, so lines wrap and large text sizes keep their space. Both fonts are under the SIL Open Font
License, which allows changed copies. The licence files are copied beside the fonts.
"""
import shutil
from pathlib import Path

from fontTools.misc.transform import Scale
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

TALL = 1.35
WEB = Path(__file__).resolve().parents[3] / "web/public/fonts"
OUT = Path(__file__).resolve().parents[1] / "App/Fonts"


def rename(font: TTFont, family: str, style: str) -> None:
    names = font["name"]
    postscript = f"{family.replace(' ', '')}-{style}"
    for name_id in (16, 17, 21, 22, 25):
        names.removeNames(nameID=name_id)
    for name_id, text in ((1, f"{family} {style}"), (2, "Regular"), (3, postscript), (4, f"{family} {style}"), (6, postscript)):
        names.setName(text, name_id, 3, 1, 0x409)
    if "STAT" in font:
        del font["STAT"]


def title() -> None:
    font = TTFont(WEB / "title.woff2", recalcTimestamp=False)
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
    if "BASE" in font:
        del font["BASE"]
    em = font["head"].unitsPerEm
    up, down = round(em * 1.0), round(em * 0.16)
    font["hhea"].ascent, font["hhea"].descent, font["hhea"].lineGap = up, -down, 0
    os2 = font["OS/2"]
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = up, -down, 0
    os2.usWinAscent, os2.usWinDescent = up, down
    os2.sCapHeight, os2.sxHeight = round(os2.sCapHeight * TALL), round(os2.sxHeight * TALL)
    rename(font, "Duck Title", "Tall")
    font.flavor = None
    font.save(OUT / "DuckTitle-Tall.ttf")


def body(style: str, weight: int) -> None:
    font = instancer.instantiateVariableFont(TTFont(WEB / "nunito.woff2", recalcTimestamp=False), {"wght": weight})
    font["OS/2"].usWeightClass = weight
    rename(font, "Nunito", style)
    font.flavor = None
    font.save(OUT / f"Nunito-{style}.ttf")


OUT.mkdir(parents=True, exist_ok=True)
title()
body("SemiBold", 600)
body("ExtraBold", 800)
body("Black", 900)
for licence in ("OFL-GoogleSansFlex.txt", "OFL-Nunito.txt"):
    shutil.copyfile(WEB / licence, OUT / licence)
for made in sorted(OUT.iterdir()):
    print(made.name, made.stat().st_size)
