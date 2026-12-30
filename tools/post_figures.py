"""Draws the figures on the blog page and writes them into blog.html.

- market: every dot is a flat for sale, read from the map screenshot in
  images/blog/meho/map.webp. Dearer neighbourhoods are green, cheaper ones blue.
- pan: a pan of shakshuka drawn in fine strands, like the attractor on the home page.

Each figure goes between <!-- figure:NAME --> and <!-- /figure:NAME -->.

    pip install pillow
    python tools/post_figures.py
"""

import colorsys
import math
import random
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
W, H = 480, 360


def num(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def svg(name, body):
    return (f'<svg class="fig fig-{name}" viewBox="0 0 {W} {H}" aria-hidden="true" focusable="false">\n'
            + "\n".join(body) + "\n</svg>")


def smooth(points, closed=False):
    """A path through the midpoints of the points, curving at each point."""
    mid = lambda a, b: ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    pt = lambda p: f"{num(p[0])} {num(p[1])}"
    if closed:
        start = mid(points[-1], points[0])
        d = "M" + pt(start)
        for a, b in zip(points, points[1:] + points[:1]):
            d += f"Q{pt(a)} {pt(mid(a, b))}"
        return d + "Z"
    d = "M" + pt(points[0])
    for a, b in zip(points[1:-1], points[2:]):
        d += f"Q{pt(a)} {pt(mid(a, b))}"
    return d + "L" + pt(points[-1])


# ── The market ──

X0, Y0, SCALE = 560, 150, 1200 / W   # the part of the screenshot that is drawn
SAVA = [(470, 400), (540, 520), (640, 640), (780, 700), (880, 755), (980, 765), (1060, 715),
        (1200, 685), (1320, 705), (1420, 780), (1550, 890), (1640, 850), (1760, 740),
        (1830, 692), (1950, 720)]


def market():
    img = Image.open(ROOT / "images/blog/meho/map.webp").convert("RGB")
    px = img.load()
    # Coloured pixels are flats; the map, its labels and its buttons are grey.
    hues = {}
    for y in range(Y0, min(img.height, Y0 + int(H * SCALE))):
        for x in range(X0, min(img.width, X0 + int(W * SCALE))):
            if x < 900 and y < 320:   # the filter button
                continue
            h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in px[x, y]))
            if s > 0.38 and v > 0.45:
                hues[x, y] = h * 360

    band_of = lambda h: "high" if h < 22 or h > 300 else "mid" if h < 60 else "low"
    groups = {"low": [], "mid": [], "high": []}
    # Touching pixels of one colour are one flat
    left = {p: band_of(h) for p, h in hues.items()}
    while left:
        start, band = left.popitem()
        blob, stack = [], [start]
        while stack:
            x, y = stack.pop()
            blob.append((x, y))
            for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if left.get(q) == band:
                    del left[q]
                    stack.append(q)
        if len(blob) < 18:
            continue
        x = sum(q[0] for q in blob) / len(blob)
        y = sum(q[1] for q in blob) / len(blob)
        groups[band].append(((x - X0) / SCALE, (y - Y0) / SCALE))

    river = [((x - X0) / SCALE, (y - Y0) / SCALE) for x, y in SAVA]
    body = ['<path class="fig-river" d="'
            + "".join(smooth([(x, y + k * 1.7) for x, y in river]) for k in range(-2, 3)) + '"/>']
    for band, dots in groups.items():
        body.append(f'<path class="fig-{band}" d="'
                    + "".join(f"M{num(x)} {num(y)}h0" for x, y in dots) + '"/>')
        print(band, len(dots))
    return svg("market", body)


# ── The pan ──

def ring(cx, cy, r, wobble, phase, n=40):
    """A closed loop that wavers around a circle."""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        k = r + wobble * (math.sin(2 * t + phase) + 0.6 * math.sin(3 * t - 1.7 * phase))
        pts.append((cx + k * math.cos(t), cy + k * math.sin(t)))
    return smooth(pts, closed=True)


def pan():
    rng = random.Random(7)
    cx, cy, r = 205, 172, 140
    eggs = [(158, 122, 39), (258, 142, 41), (188, 226, 42)]
    path = lambda cls, d: f'<path class="{cls}" d="{d}"/>'

    rim = "".join(ring(cx, cy, r + 2.2 * math.sin(k), 2.6, k * 0.42, 30) for k in range(15))

    # Sauce: rings that bend around the eggs
    sauce = ""
    for k in range(17):
        base = 12 + k * 7
        pts = []
        for i in range(72):
            t = 2 * math.pi * i / 72
            x, y = cx + base * math.cos(t), cy + base * math.sin(t)
            for ex, ey, er in eggs:
                dx, dy = x - ex, y - ey
                d = math.hypot(dx, dy) or 1
                push = (er + 5) * math.exp(-(d / (er + 5)) ** 2 * 0.9)
                x, y = x + dx / d * push, y + dy / d * push
            pts.append((x, y))
        sauce += smooth(pts, closed=True)

    # Handle: long loops with a round end that leave the rim and come back
    a = math.radians(34)
    ux, uy = math.cos(a), math.sin(a)
    handle = ""
    for k in range(10):
        w = 6 + k
        turn = 272
        local = [(r - 1, -w - 3), (r + 25, -w), (r + 70, -w), (turn - 12, -w)]
        local += [(turn + w * math.cos(t), w * math.sin(t))
                  for t in (math.pi * i / 8 - math.pi / 2 for i in range(9))]
        local += [(along, -side) for along, side in local[3::-1]]
        handle += smooth([(cx + u * ux - v * uy, cy + u * uy + v * ux) for u, v in local])

    whites = blobs = yolks = ""
    for n, (ex, ey, er) in enumerate(eggs):
        blobs += ring(ex, ey, er, 2.2, n * 2, 24)
        for k in range(9):
            whites += ring(ex, ey, er - k * 2.5, 2.2 - k * 0.12, n * 2 + k * 0.16, 24)
        yolks += ring(ex + 2, ey - 1, 13, 0.4, n, 16)

    herbs = ""
    for x, y in [(208, 96), (118, 178), (232, 196), (282, 212), (140, 268), (214, 158), (98, 140), (246, 262)]:
        t = rng.uniform(0, math.pi)
        dx, dy = 8 * math.cos(t), 8 * math.sin(t)
        herbs += (f"M{num(x - dx)} {num(y - dy)}Q{num(x - dy * .7)} {num(y + dx * .7)} {num(x + dx)} {num(y + dy)}"
                  f"Q{num(x + dy * .7)} {num(y - dx * .7)} {num(x - dx)} {num(y - dy)}Z")

    return svg("pan", [
        path("fig-handle", handle), path("fig-sauce", sauce), path("fig-rim", rim),
        path("fig-blob", blobs), path("fig-white", whites), path("fig-yolk", yolks), path("fig-herb", herbs)])


def main():
    page = ROOT / "blog.html"
    html = page.read_text(encoding="utf-8")
    for name, draw in {"pan": pan, "market": market}.items():
        pattern = re.compile(rf"(<!-- figure:{name} -->).*?(<!-- /figure:{name} -->)", re.S)
        figure = draw()
        html, count = pattern.subn(lambda m: f"{m[1]}\n{figure}\n{m[2]}", html)
        if count != 1:
            raise SystemExit(f"blog.html needs one figure:{name} marker, found {count}")
    page.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    main()
