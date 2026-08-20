#!/usr/bin/env python3
"""
Generate ValphaSignet Android launcher icons + splash (pure stdlib PNG writer).

Design (placeholder until real artwork): zinc-900 (#09090B) background,
white (#FAFAFA) "V" monogram drawn as two triangular strokes, emerald accent
dot at the V's right base. Legacy square + round icons, adaptive foreground
layers (glyph in the 66% safe zone), and per-density splash screens.

Regenerate anytime: python3 app-native/scripts/generate-icons.py
"""
import os, struct, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, "..", "android", "app", "src", "main", "res")

BG = (9, 9, 11)        # zinc-950
FG = (250, 250, 250)   # zinc-50
ACCENT = (34, 197, 94) # emerald-500


def write_png(path, w, h, pixel_fn):
    """pixel_fn(x, y) -> (r, g, b, a) with 0<=component<=255."""
    raw = bytearray()
    for y in range(h):
        raw.append(0)  # filter: None
        for x in range(w):
            r, g, b, a = pixel_fn(x, y, w, h)
            raw += bytes((r, g, b, a))
    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)
    print(f"wrote {path} ({w}x{h}, {len(png)//1024} KB)")


def in_tri(px, py, a, b, c):
    def sign(x1, y1, x2, y2, x3, y3):
        return (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3)
    d1, d2, d3 = sign(px, py, *a, *b), sign(px, py, *b, *c), sign(px, py, *c, *a)
    neg = d1 < 0 or d2 < 0 or d3 < 0
    pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (neg and pos)


def v_glyph(cx, cy, s, stroke):
    """Two triangular strokes forming a V, centered at (cx, cy), size s (~height)."""
    top_w = s * 0.62          # half-width between stroke tips
    bot_w = s * 0.16          # half-width at the join
    # Left stroke: parallelogram from top-left down to bottom-center
    left = (
        (cx - top_w, cy - s / 2), (cx - top_w + stroke, cy - s / 2),
        (cx + bot_w, cy + s / 2), (cx + bot_w - stroke * 0.55, cy + s / 2),
    )
    # Right stroke: mirror
    right = (
        (cx + top_w, cy - s / 2), (cx + top_w - stroke, cy - s / 2),
        (cx - bot_w, cy + s / 2), (cx - bot_w + stroke * 0.55, cy + s / 2),
    )
    return left, right


def draw_v(x, y, w, h, glyph_size_frac, stroke_frac, round_mask=False, adaptive_safe=False):
    cx, cy = w / 2, h / 2
    s = w * glyph_size_frac
    left, right = v_glyph(cx, cy, s, w * stroke_frac)
    for quad in (left, right):
        a, b, c, d = quad
        if in_tri(x, y, a, b, c) or in_tri(x, y, b, c, d):
            return FG + (255,)
    # Accent dot at the right base of the V
    if adaptive_safe:
        ax, ay, ar = cx + s * 0.34, cy + s / 2 + s * 0.10, w * 0.045
    else:
        ax, ay, ar = cx + s * 0.36, cy + s / 2 + s * 0.08, w * 0.05
    if (x - ax) ** 2 + (y - ay) ** 2 <= ar ** 2:
        return ACCENT + (255,)
    if round_mask and (x - w / 2) ** 2 + (y - h / 2) ** 2 > (w / 2) ** 2:
        return (0, 0, 0, 0)
    return BG + (255,)


DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

# 1) Legacy launcher icons (square + round)
for d, scale in DENSITIES.items():
    size = int(48 * scale)
    write_png(os.path.join(RES, f"mipmap-{d}", "ic_launcher.png"), size, size,
              lambda x, y, w, h: draw_v(x, y, w, h, 0.52, 0.115))
    write_png(os.path.join(RES, f"mipmap-{d}", "ic_launcher_round.png"), size, size,
              lambda x, y, w, h: draw_v(x, y, w, h, 0.52, 0.115, round_mask=True))

# 2) Adaptive foreground layers (108dp; glyph inside the ~66dp safe zone).
#    Background is fully transparent — only the V + accent dot are drawn.
def draw_v_transparent(x, y, w, h):
    cx, cy = w / 2, h / 2
    s = w * 0.40
    left, right = v_glyph(cx, cy, s, w * 0.085)
    for quad in (left, right):
        a, b, c, d = quad
        if in_tri(x, y, a, b, c) or in_tri(x, y, b, c, d):
            return FG + (255,)
    ax, ay, ar = cx + s * 0.34, cy + s / 2 + s * 0.10, w * 0.045
    if (x - ax) ** 2 + (y - ay) ** 2 <= ar ** 2:
        return ACCENT + (255,)
    return (0, 0, 0, 0)

for d, scale in DENSITIES.items():
    size = int(108 * scale)
    write_png(os.path.join(RES, f"mipmap-{d}", "ic_launcher_foreground.png"), size, size,
              draw_v_transparent)

# 3) Splash screens (dark bg + centered V), standard phone aspect
SPLASH = {"mdpi": (480, 800), "hdpi": (720, 1280), "xhdpi": (960, 1600),
          "xxhdpi": (1440, 2400), "xxxhdpi": (1920, 3200)}
for d, (w, h) in SPLASH.items():
    write_png(os.path.join(RES, f"drawable-{d}", "splash.png"), w, h,
              lambda x, y, w, h: draw_v(x, y, w, min(w, h), 0.18, 0.115 * min(w, h) / w))

print("done")
