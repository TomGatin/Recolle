"""Generates Recolle's PNG icons (a puzzle piece on a purple background)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

BG = (31, 27, 46)
PIECE = (255, 179, 71)
SHADE = (232, 128, 46)


def draw_icon(size: int) -> Image.Image:
    s = 4  # supersampling for anti-aliasing
    n = size * s
    img = Image.new("RGB", (n, n), BG)
    d = ImageDraw.Draw(img)
    u = n / 16
    # Piece body
    x0, y0, x1, y1 = 4 * u, 5 * u, 11 * u, 12 * u
    r = 1.45 * u
    d.rounded_rectangle((x0 + 0.5 * u, y0 + 0.5 * u, x1 + 0.5 * u, y1 + 0.5 * u), radius=0.6 * u, fill=SHADE)
    d.rounded_rectangle((x0, y0, x1, y1), radius=0.6 * u, fill=PIECE)
    # Tabs on the top and right
    cx = (x0 + x1) / 2
    d.ellipse((cx - r, y0 - 1.6 * r, cx + r, y0 + 0.4 * r), fill=PIECE)
    cy = (y0 + y1) / 2
    d.ellipse((x1 - 0.4 * r, cy - r, x1 + 1.6 * r, cy + r), fill=PIECE)
    # Blank (hole) at the bottom
    d.ellipse((cx - r, y1 - 0.6 * r, cx + r, y1 + 1.4 * r), fill=BG)
    return img.resize((size, size), Image.LANCZOS)


out = Path(sys.argv[1])
for size, name in [(192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")]:
    draw_icon(size).save(out / name)
print("icons written to", out)
