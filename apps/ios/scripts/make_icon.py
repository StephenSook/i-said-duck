"""Draws the app icon from the website's own duck, web/public/duck.svg.

Needs rsvg-convert (brew install librsvg). Run from anywhere:
    uv run --no-project --with pillow python apps/ios/scripts/make_icon.py
"""
import re
import subprocess
from io import BytesIO
from pathlib import Path

from PIL import Image

BACK = "#d3f1ff"
DUCK = Path(__file__).resolve().parents[3] / "web/public/duck.svg"
ICON = Path(__file__).resolve().parents[1] / "App/Assets.xcassets/AppIcon.appiconset/icon.png"


def icon(back: str = BACK) -> Image.Image:
    # The drawing fills about 40 by 32 units. The square around it gives the duck its margin.
    inside = re.search(r"<svg[^>]*>(.*)</svg>", DUCK.read_text(), re.S).group(1)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-7.5 -11.5 57 57"><rect x="-10" y="-20" width="80" height="80" fill="{back}"/>{inside}</svg>'
    png = subprocess.run(["rsvg-convert", "-w", "1024", "-h", "1024"], input=svg.encode(), stdout=subprocess.PIPE, check=True).stdout
    return Image.open(BytesIO(png)).convert("RGB")  # the App Store refuses an icon with see-through parts


if __name__ == "__main__":
    ICON.parent.mkdir(parents=True, exist_ok=True)
    icon().save(ICON, optimize=True)
    print(ICON.name, ICON.stat().st_size)
