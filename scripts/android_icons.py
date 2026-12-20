"""Draws the Android launcher icons from the same design as public/icon.svg.

Run once after changing the icon: python3 scripts/android_icons.py
Needs Pillow. Writes the PNGs into android/app/src/main/res/.
"""
from pathlib import Path

from PIL import Image, ImageDraw

RES = Path(__file__).resolve().parent.parent / "android/app/src/main/res"
NIGHT = (31, 27, 46, 255)  # #1f1b2e
AMBER = (255, 179, 71, 255)  # #ffb347
SS = 8  # supersampling, for smooth edges


def piece(draw: ImageDraw.ImageDraw, ox: float, oy: float, unit: float, hole) -> None:
    """The puzzle piece of icon.svg, in its 16-unit grid placed at (ox, oy)."""
    u = lambda v: v * unit
    draw.rounded_rectangle((ox + u(4), oy + u(5), ox + u(11), oy + u(12)), radius=u(0.6), fill=AMBER)
    for cx, cy, fill in ((7.5, 4.4, AMBER), (11.6, 8.5, AMBER), (7.5, 12.6, hole)):
        r = 1.45
        draw.ellipse((ox + u(cx - r), oy + u(cy - r), ox + u(cx + r), oy + u(cy + r)), fill=fill)


def legacy(size: int, round_: bool) -> Image.Image:
    big = size * SS
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if round_:
        d.ellipse((0, 0, big - 1, big - 1), fill=NIGHT)
    else:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=big * 3 / 16, fill=NIGHT)
    piece(d, 0, 0, big / 16, NIGHT)
    return im.resize((size, size), Image.LANCZOS)


def foreground(size: int) -> Image.Image:
    """Adaptive icon foreground: 108dp, the 16-unit design fills the central 72dp."""
    big = size * SS
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    unit = big * 72 / 108 / 16
    off = big * 18 / 108
    # The notch at the bottom shows the background colour, as in icon.svg.
    piece(d, off, off, unit, NIGHT)
    return im.resize((size, size), Image.LANCZOS)


for name, scale in (("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)):
    folder = RES / f"mipmap-{name}"
    legacy(round(48 * scale), False).save(folder / "ic_launcher.png")
    legacy(round(48 * scale), True).save(folder / "ic_launcher_round.png")
    foreground(round(108 * scale)).save(folder / "ic_launcher_foreground.png")
print("icons written to", RES)
