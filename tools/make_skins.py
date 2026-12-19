"""Build the weapon-skin catalogue and its finish textures.

usage: python3 -I tools/make_skins.py <ByMykel CSGO-API skins.json>

* Names, rarities, float ranges and StatTrak availability come from the ByMykel CSGO-API
  dataset (MIT code; item names belong to Valve).  Only skins whose finish can be recreated
  convincingly from colour + pattern style are included.
* The finish textures are generated here (numpy noise, drawing), not copied from the game:
  they recreate each finish's colours and pattern style, not Valve's artwork.
Outputs: voxstrike-lan/assets/skins/{p,shared}/*.webp and src/skins-data.js
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "voxstrike-lan", "assets", "skins")
N = 512

# ----------------------------------------------------------------------------- noise
def fbm(seed, beta=2.4, n=N, lo=1.0, hi=None):
    """Periodic (tileable) 1/f^beta noise in 0..1."""
    r = np.random.default_rng(seed)
    w = r.standard_normal((n, n))
    fx = np.fft.fftfreq(n)[:, None] * n
    fy = np.fft.fftfreq(n)[None, :] * n
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1
    filt = f ** (-beta / 2)
    filt[f < lo] = 0
    if hi:
        filt *= np.exp(-(f / hi) ** 2)
    out = np.fft.ifft2(np.fft.fft2(w) * filt).real
    out -= out.min(); out /= out.max() + 1e-9
    return out

def norm(a):
    a = a - a.min(); return a / (a.max() + 1e-9)

def quantize(field, fracs):
    """Split a field into len(fracs)+1 classes by quantiles."""
    qs = np.quantile(field, np.cumsum(fracs))
    cls = np.zeros(field.shape, np.int32)
    for q in qs:
        cls += field > q
    return cls

def onehot(cls, k=4):
    """class 0->R, 1->G, 2->B, 3->none (colour 4 of the kit)."""
    img = np.zeros(cls.shape + (3,), np.float32)
    for c in range(min(3, k)):
        img[..., c] = cls == c
    return img

def blocky(seed, cells, fracs):
    small = fbm(seed, beta=2.2, n=cells)
    cls = quantize(small, fracs)
    return np.kron(cls, np.ones((N // cells, N // cells), np.int32))

YY, XX = np.mgrid[0:N, 0:N] / N

def save(name, arr, srgb=True):
    os.makedirs(os.path.join(OUT, "p"), exist_ok=True)
    a = np.clip(arr, 0, 1)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8), "RGB").save(os.path.join(OUT, "p", name + ".webp"), quality=82, method=6)

def save_gray(path, a):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "L").save(path, quality=90, method=6)

def smooth(a, px):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(px))
    return np.asarray(im, np.float32) / 255

def palette(t, stops):
    """t 0..1 -> colour along sRGB stops [(pos, '#rrggbb'), ...]."""
    pos = np.array([p for p, _ in stops])
    cols = np.array([[int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)] for _, c in stops])
    out = np.zeros(t.shape + (3,), np.float32)
    for ch in range(3):
        out[..., ch] = np.interp(t, pos, cols[:, ch])
    return out

# ----------------------------------------------------------------------------- channel patterns
def p_solid():
    g = fbm(11, beta=1.6) * 0.12
    return np.stack([g, np.zeros_like(g), np.zeros_like(g)], -1)

def p_ddpat():
    a = blocky(21, 32, [0.27, 0.25, 0.23])
    b = blocky(22, 64, [0.3, 0.25, 0.2])
    m = fbm(23, beta=3.0, hi=10) > 0.55
    return onehot(np.where(m, b, a))

def p_ddpat_dense():
    a = blocky(31, 64, [0.26, 0.26, 0.24])
    b = blocky(32, 128, [0.26, 0.26, 0.24])
    m = fbm(33, beta=3.0, hi=14) > 0.5
    return onehot(np.where(m, b, a))

def p_woodland():
    f = fbm(41, beta=3.2, lo=2, hi=18)
    f = f + 0.05 * fbm(42, beta=2.0, hi=60)
    return onehot(quantize(f, [0.26, 0.26, 0.24]))

def p_mesh():
    base = quantize(fbm(51, beta=3.0, lo=2), [0.33, 0.33])           # 0..2 -> G,B,rest
    cls = np.where(base == 0, 1, np.where(base == 1, 2, 3))
    p = 1 / 28
    d1 = np.abs(((XX + YY) / p) % 1 - 0.5)
    d2 = np.abs(((XX - YY) / p) % 1 - 0.5)
    lines = (np.minimum(d1, d2) > 0.42)
    cls = np.where(lines, 0, cls)
    return onehot(cls)

def p_tape():
    r = np.random.default_rng(61)
    img = Image.new("L", (N, N), 3)
    d = ImageDraw.Draw(img)
    for _ in range(90):
        c = int(r.integers(0, 3))
        w, h = r.uniform(18, 140), r.uniform(10, 34)
        if r.random() < 0.5: w, h = h, w
        x, y = r.uniform(-40, N), r.uniform(-40, N)
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                d.rectangle([x + ox, y + oy, x + ox + w, y + oy + h], fill=c)
    return onehot(np.asarray(img, np.int32))

def p_dots():
    r = np.random.default_rng(65)
    img = Image.new("L", (N, N), 3); d = ImageDraw.Draw(img)
    for _ in range(420):
        c = int(r.integers(0, 3)); s = r.uniform(5, 16); x, y = r.uniform(0, N), r.uniform(0, N)
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                d.ellipse([x + ox, y + oy, x + ox + s, y + oy + s], fill=c)
    return onehot(np.asarray(img, np.int32))

def p_spray():
    out = np.zeros((N, N, 3), np.float32)
    for c, seed in enumerate((71, 72, 73)):
        f = fbm(seed, beta=2.8, lo=2)
        out[..., c] = np.clip((f - 0.58) * 6, 0, 1)
    s = out.sum(-1, keepdims=True)
    return out / np.maximum(1, s)

def p_zebracam():
    warp = fbm(81, beta=3.5, lo=1, hi=6)
    s = np.sin((XX * 1.0 + YY * 0.3 + warp * 0.9) * 2 * math.pi * 4)
    cls = np.where(s > 0.4, 0, np.where(s < -0.55, 1, np.where(fbm(82, beta=3.2, hi=10) > 0.5, 2, 3)))
    return onehot(cls)

def p_webs():
    big = 1024
    img = Image.new("L", (big, big), 0); d = ImageDraw.Draw(img)
    r = np.random.default_rng(91)
    for cx, cy in [(256, 256), (768, 768), (768, 256), (256, 768)]:
        cx += r.uniform(-60, 60); cy += r.uniform(-60, 60)
        k = int(r.integers(9, 13))
        ang = [2 * math.pi * i / k + r.uniform(-0.15, 0.15) for i in range(k)]
        for a in ang:
            for ox in (-big, 0, big):
                for oy in (-big, 0, big):
                    d.line([cx + ox, cy + oy, cx + ox + math.cos(a) * 380, cy + oy + math.sin(a) * 380], fill=255, width=4)
        for ring in range(1, 9):
            rad = ring * 42 + r.uniform(-6, 6)
            pts = []
            for i, a in enumerate(ang + [ang[0]]):
                rr = rad
                pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
            for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                mx, my = (x0 + x1) / 2, (y0 + y1) / 2
                sag = 0.88
                mx, my = cx + (mx - cx) * sag, cy + (my - cy) * sag
                for ox in (-big, 0, big):
                    for oy in (-big, 0, big):
                        d.line([x0 + ox, y0 + oy, mx + ox, my + oy, x1 + ox, y1 + oy], fill=255, width=3)
    a = np.asarray(img.resize((N, N), Image.LANCZOS), np.float32) / 255
    out = np.zeros((N, N, 3), np.float32); out[..., 0] = np.clip(a * 1.6, 0, 1)
    return out

def p_tiger():
    warp = fbm(101, beta=3.5, lo=1, hi=8)
    s = np.sin((XX * 1.0 + warp * 0.6 + 0.08 * np.sin(YY * 2 * math.pi * 2)) * 2 * math.pi * 5)
    width = 0.45 + 0.4 * fbm(102, beta=3.0, hi=16)
    stripe = s > width
    cls = np.where(stripe, 0, np.where(fbm(103, beta=3.2, hi=10) > 0.62, 1, 3))
    return onehot(cls)

def hexgrid(scale):
    # distance to hex cell centre (pointy hexes), periodic on the square by choosing scale | N
    x, y = XX * scale, YY * scale * 2 / math.sqrt(3)
    q = x - y / 2; rr = y
    # axial round
    cx, cz = q, rr; cy = -cx - cz
    rx, ry, rz = np.round(cx), np.round(cy), np.round(cz)
    dx, dy, dz = np.abs(rx - cx), np.abs(ry - cy), np.abs(rz - cz)
    m1 = (dx > dy) & (dx > dz); m2 = (~m1) & (dy > dz)
    rx = np.where(m1, -ry - rz, rx); ry = np.where(m2, -rx - rz, ry); rz = np.where(~m1 & ~m2, -rx - ry, rz)
    fx, fz = cx - rx, cz - rz
    d = np.maximum(np.abs(fx), np.maximum(np.abs(fz), np.abs(fx + fz)))
    cell = (rx * 7919 + rz * 104729) % 97 / 97
    return d, cell

def p_hex():
    d, cell = hexgrid(12)
    edge = np.clip((d - 0.42) * 14, 0, 1)
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = edge
    out[..., 1] = (1 - edge) * (cell > 0.55) * (0.6 + 0.4 * (1 - d))
    out[..., 2] = (1 - edge) * (cell < 0.2)
    return out

def p_laminate():
    warp = fbm(121, beta=3.4, lo=1, hi=8) * 0.25 + fbm(122, beta=2.4, hi=40) * 0.02
    t = (YY + warp) * 26
    band = np.floor(t).astype(np.int32) % 4
    frac = t % 1
    cls = np.where(frac < 0.12, 2, band % 3)
    cls = np.where((band == 3) & (frac >= 0.12), 3, cls)
    return onehot(cls)

def p_waves():
    warp = fbm(131, beta=3.5, lo=1, hi=8) * 1.2 + fbm(132, beta=2.6, hi=30) * 0.08
    s = np.sin((YY * 2 + warp) * 2 * math.pi * 3)
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = np.clip(s, 0, 1) ** 2
    out[..., 1] = np.clip(-s, 0, 1) ** 3
    return out

def p_stripes():
    t = (XX + YY) * 7
    cls = np.where((t % 1) < 0.5, 0, 1)
    wear = fbm(141, beta=2.4) > 0.78
    cls = np.where(wear, 3, cls)
    return onehot(cls)

def p_splatter():
    r = np.random.default_rng(151)
    img = Image.new("L", (N, N), 3); d = ImageDraw.Draw(img)
    for _ in range(26):
        c = int(r.integers(0, 3)); x, y = r.uniform(0, N), r.uniform(0, N); s = r.uniform(14, 46)
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                d.ellipse([x + ox - s, y + oy - s, x + ox + s, y + oy + s], fill=c)
                for _ in range(10):
                    a = r.uniform(0, 2 * math.pi); dd = s * r.uniform(1.1, 2.6); ss = s * r.uniform(0.06, 0.22)
                    px, py = x + ox + math.cos(a) * dd, y + oy + math.sin(a) * dd
                    d.ellipse([px - ss, py - ss, px + ss, py + ss], fill=c)
    return onehot(np.asarray(img, np.int32))

def p_marble():
    warp = fbm(161, beta=3.2, lo=1, hi=12) * 2.0
    v = np.abs(np.sin((XX * 1 + YY * 0.5 + warp) * 2 * math.pi * 2))
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = np.clip(1 - v * 3.5, 0, 1)                     # veins
    out[..., 1] = np.clip((fbm(162, beta=2.8) - 0.55) * 4, 0, 1) * (1 - out[..., 0])
    out[..., 2] = np.clip((fbm(163, beta=2.8) - 0.62) * 4, 0, 1) * (1 - out[..., 0] - out[..., 1]).clip(0)
    return out

def p_crumple():
    f = fbm(171, beta=2.2, lo=2)
    ridge = 1 - np.abs(f - 0.5) * 2
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = np.clip((ridge - 0.8) * 5, 0, 1)
    out[..., 1] = np.clip((fbm(172, beta=2.6) - 0.5) * 2, 0, 1) * 0.6
    return out

def p_carbon():
    s = 32
    u, v = (XX * s) % 1, (YY * s) % 1
    cu, cv = np.floor(XX * s), np.floor(YY * s)
    twill = ((cu + cv) % 2) == 0
    shade = np.where(twill, np.sin(u * math.pi), np.sin(v * math.pi))
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = shade * 0.85
    return out

def p_case():
    out = np.zeros((N, N, 3), np.float32)
    a = fbm(181, beta=3.0, lo=1, hi=24); b = fbm(182, beta=3.0, lo=1, hi=24); c = fbm(183, beta=2.8, lo=2, hi=30)
    out[..., 0] = np.clip((a - 0.45) * 3.2, 0, 1)                           # blue
    out[..., 1] = np.clip((b - 0.52) * 3.2, 0, 1) * (1 - out[..., 0] * 0.7)  # gold
    out[..., 2] = np.clip((c - 0.6) * 3.0, 0, 1) * (1 - out[..., 0]) * (1 - out[..., 1])  # purple
    return out

def p_damascus():
    warp = fbm(191, beta=3.4, lo=1, hi=8) * 0.5 + fbm(192, beta=2.4, hi=40) * 0.02
    t = (YY + XX * 0.15 + warp) * 30
    line = np.abs((t % 1) - 0.5) * 2
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = np.clip(1 - line * 2.2, 0, 1)
    out[..., 1] = np.clip((fbm(193, beta=2.4) - 0.5) * 2, 0, 1) * 0.5
    return out

def p_forced():
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = np.clip((fbm(201, beta=2.7, lo=1) - 0.4) * 2.5, 0, 1)
    out[..., 1] = np.clip((fbm(202, beta=2.7, lo=1) - 0.55) * 3, 0, 1)
    out[..., 2] = np.clip((fbm(203, beta=2.2, lo=2) - 0.65) * 3, 0, 1)
    return out

def p_patina():
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = np.clip((fbm(211, beta=2.3, lo=2) - 0.45) * 2, 0, 1)
    out[..., 1] = np.clip((fbm(212, beta=1.7) - 0.55) * 3, 0, 1)
    out[..., 2] = (fbm(213, beta=1.2) > 0.86) * 0.8                  # fine scratches/specks
    return out

def p_crystal():
    r = np.random.default_rng(221)
    pts = r.uniform(0, 1, (70, 2))
    cls = np.zeros((N, N), np.int32); best = np.full((N, N), 9.0)
    lab = r.integers(0, 4, len(pts))
    for (px, py), l in zip(pts, lab):
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                d = (XX - px - ox) ** 2 + (YY - py - oy) ** 2
                m = d < best; best[m] = d[m]; cls[m] = l
    return onehot(cls)

def p_scales():
    s = 16
    out = np.zeros((N, N, 3), np.float32)
    best = np.full((N, N), 9.0); grad = np.zeros((N, N))
    for row in range(-1, s + 1):
        for col in range(-1, s + 1):
            cx = (col + (0.5 if row % 2 else 0)) / s; cy = row / s
            d = np.sqrt((XX - cx) ** 2 + (YY - cy) ** 2) * s
            m = (d < 0.75) & (YY >= cy - 0.75 / s)
            upd = m & (cy > grad - 1)
            best = np.where(upd, d, best); grad = np.where(upd, cy, grad)
    out[..., 0] = np.clip((best - 0.6) * 8, 0, 1)                     # scale rim
    out[..., 1] = np.clip(1 - best, 0, 1) * (1 - out[..., 0])
    return out

def p_diamond():
    s = 14
    u, v = (XX * s) % 1, (YY * s) % 1
    flip = (np.floor(XX * s) + np.floor(YY * s)) % 2
    a = np.where(flip == 0, u - v, u + v - 1)
    ridge = np.clip(1 - np.abs(a) * 6, 0, 1) * (np.abs(u - 0.5) < 0.42) * (np.abs(v - 0.5) < 0.42)
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = ridge
    out[..., 1] = np.clip((fbm(231, beta=2.0) - 0.5) * 2, 0, 1) * 0.4
    return out

def p_chainmail():
    s = 20
    out = np.zeros((N, N, 3), np.float32)
    ring = np.zeros((N, N))
    for oy in (0, 0.5):
        u, v = (XX * s + oy) % 1 - 0.5, (YY * s + oy) % 1 - 0.5
        d = np.sqrt(u * u + v * v)
        ring = np.maximum(ring, np.clip(1 - np.abs(d - 0.36) * 14, 0, 1))
    out[..., 0] = ring
    return out

def p_lightning():
    big = 1024
    img = Image.new("L", (big, big), 0); d = ImageDraw.Draw(img)
    r = np.random.default_rng(241)
    for _ in range(9):
        x, y = r.uniform(0, big), r.uniform(0, big); a = r.uniform(0, 2 * math.pi)
        pts = [(x, y)]
        for _ in range(26):
            a += r.uniform(-0.7, 0.7); x += math.cos(a) * 30; y += math.sin(a) * 30; pts.append((x, y))
            if r.random() < 0.18:
                b = a + r.uniform(-1.2, 1.2); bx, by = x, y; br = [(bx, by)]
                for _ in range(6):
                    b += r.uniform(-0.6, 0.6); bx += math.cos(b) * 22; by += math.sin(b) * 22; br.append((bx, by))
                for ox in (-big, 0, big):
                    for oy in (-big, 0, big):
                        d.line([(p[0] + ox, p[1] + oy) for p in br], fill=200, width=3)
        for ox in (-big, 0, big):
            for oy in (-big, 0, big):
                d.line([(p[0] + ox, p[1] + oy) for p in pts], fill=255, width=5)
    core = np.asarray(img.resize((N, N), Image.LANCZOS), np.float32) / 255
    glow = smooth(core, 6) * 2.2
    out = np.zeros((N, N, 3), np.float32)
    out[..., 0] = np.clip(core * 1.5, 0, 1)
    out[..., 1] = np.clip(glow, 0, 1) * (1 - out[..., 0])
    out[..., 2] = np.clip((fbm(242, beta=2.6) - 0.5) * 1.5, 0, 1) * (1 - out[..., 0] - out[..., 1]).clip(0)
    return out

def p_leaves():
    r = np.random.default_rng(251)
    big = 1024
    img = Image.new("L", (big, big), 3); d = ImageDraw.Draw(img)
    for _ in range(260):
        c = int(r.integers(0, 3)); x, y = r.uniform(0, big), r.uniform(0, big)
        L, W, a = r.uniform(40, 90), r.uniform(14, 28), r.uniform(0, math.pi)
        poly = []
        for k in range(16):
            t = k / 15 * 2 * math.pi
            px, py = math.cos(t) * L, math.sin(t) * W * (0.4 + 0.6 * abs(math.cos(t / 2)))
            poly.append((px * math.cos(a) - py * math.sin(a), px * math.sin(a) + py * math.cos(a)))
        for ox in (-big, 0, big):
            for oy in (-big, 0, big):
                d.polygon([(x + px + ox, y + py + oy) for px, py in poly], fill=c)
    return onehot(np.asarray(img.resize((N, N), Image.NEAREST), np.int32))

def p_snake():
    d, cell = hexgrid(28)
    blot = fbm(261, beta=3.0, lo=2)
    cls = np.where(d > 0.4, 2, np.where(blot > 0.62, 0, np.where(blot > 0.42, 1, 3)))
    return onehot(cls)

# ----------------------------------------------------------------------------- full-colour finishes
def c_fade(stops):
    t = np.clip(XX * 0.92 + YY * 0.16 + (fbm(301, beta=2.6) - 0.5) * 0.06, 0, 1)
    return palette(t, stops)

def c_flames():
    warp = fbm(311, beta=2.4, lo=1)
    tongue = XX + (warp - 0.5) * 0.55 + 0.12 * np.sin(YY * 2 * math.pi * 3 + warp * 6)
    base = np.stack([np.full_like(XX, 0.09)] * 3, -1)
    t = np.clip((tongue - 0.42) / 0.5, 0, 1)
    fl = palette(t, [(0, "#2a0a00"), (0.15, "#c2300a"), (0.45, "#ff7a12"), (0.75, "#ffc23a"), (1, "#fff1a0")])
    m = np.clip((tongue - 0.4) * 10, 0, 1)[..., None]
    return base * (1 - m) + fl * m

def c_vertigo():
    cx, cy = XX - 0.5, YY - 0.5
    rr = np.sqrt(cx * cx + cy * cy); ang = np.arctan2(cy, cx)
    s = np.sin(rr * 2 * math.pi * 14 + ang * 2)
    t = (s * 0.5 + 0.5) ** 1.5
    return palette(t, [(0, "#0b0612"), (0.45, "#3a1f63"), (0.8, "#8e5cd6"), (1, "#d8c6f2")])

def c_marbled(seed, stops, scale=1.0):
    # smooth flowing swirls (domain-warped sines), like the anodized marble of a Doppler
    q = fbm(seed, beta=3.6, lo=1, hi=7)
    w = fbm(seed + 1, beta=3.6, lo=1, hi=7)
    t = np.sin((XX * scale + q * 1.8) * 2 * math.pi * 1.5 + w * 5.0) * 0.5 + 0.5
    t = np.clip(t * 0.9 + (fbm(seed + 2, beta=3.0, hi=24) - 0.5) * 0.2, 0, 1)
    return palette(t, stops)

def c_tiger_tooth():
    warp = fbm(321, beta=3.5, lo=1, hi=8)
    s = np.sin((XX * 1.0 + warp * 0.6) * 2 * math.pi * 6)
    stripe = np.clip((s - 0.55) * 5, 0, 1)
    base = palette(np.clip(YY * 0.5 + warp * 0.5, 0, 1), [(0, "#e8901a"), (0.5, "#f7b72e"), (1, "#ffd864")])
    dark = np.array([0.33, 0.16, 0.03])
    return base * (1 - stripe[..., None]) + dark * stripe[..., None]

def c_asiimov():
    img = np.ones((N, N, 3), np.float32) * np.array([0.93, 0.94, 0.94])
    black = np.array([0.08, 0.08, 0.09]); orange = np.array([1.0, 0.47, 0.1]); grey = np.array([0.55, 0.57, 0.58])
    lower = YY > 0.62
    img[lower] = black
    band = (YY > 0.585) & (YY < 0.62)
    img[band] = orange
    # angular black panels and orange accents along the length
    for u0, u1, v0, v1, col in [(0.05, 0.22, 0.2, 0.6, black), (0.6, 0.72, 0.1, 0.45, black), (0.8, 0.98, 0.3, 0.6, orange),
                                (0.3, 0.38, 0.05, 0.25, orange), (0.42, 0.55, 0.62, 0.9, orange)]:
        m = (XX > u0) & (XX < u1) & (YY > v0 - (XX - u0) * 0.4) & (YY < v1)
        img[m] = col
    lines = (np.abs(((XX * 9) % 1) - 0.5) > 0.493) & (YY < 0.58)
    img[lines] = grey
    return img

def c_redline():
    weave = p_carbon()[..., 0]
    img = np.stack([0.05 + weave * 0.07] * 3, -1)
    red = np.array([0.76, 0.05, 0.08]); white = np.array([0.92, 0.92, 0.92])
    for v0, v1, col in [(0.46, 0.5, red), (0.505, 0.515, white), (0.52, 0.56, red)]:
        m = (YY > v0 + 0.08 * np.clip(XX - 0.7, 0, 1)) & (YY < v1 + 0.08 * np.clip(XX - 0.7, 0, 1)) & (XX > 0.08)
        img[m] = col
    m = (XX > 0.3) & (XX < 0.34) & (YY > 0.25) & (YY < 0.46)
    img[m] = red
    return img

def c_printstream():
    base = np.stack([0.95 + (fbm(331, beta=2.0) - 0.5) * 0.04,
                     0.95 + (fbm(332, beta=2.4) - 0.5) * 0.06,
                     0.97 + (fbm(333, beta=2.6) - 0.5) * 0.05], -1)
    t = (YY + 0.08 * np.sin(XX * 2 * math.pi * 1.5) + 0.05 * fbm(334, beta=3.0)) * 24
    line = np.abs((t % 1) - 0.5) < 0.06
    dark = (XX < 0.18) | (YY > 0.8)
    base[line & (XX > 0.25)] = 0.06
    base[dark] = 0.07
    return base

def c_ultraviolet():
    f = fbm(341, beta=2.4)
    return palette(f, [(0, "#1a0f2e"), (0.5, "#3c2367"), (1, "#5d3a96")])

# ----------------------------------------------------------------------------- catalogue
# pattern-id prefixes -> CS paint style; the shader here knows 2/5/8 (channels -> 4 colours) and 6/7 (full colour)
def hexlin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [round(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4, 4) for x in c]

PATTERNS = {
    "solid": p_solid, "ddpat": p_ddpat, "ddpat_dense": p_ddpat_dense, "woodland": p_woodland, "mesh": p_mesh,
    "tape": p_tape, "dots": p_dots, "spray": p_spray, "zebracam": p_zebracam, "webs": p_webs, "tiger": p_tiger,
    "hex": p_hex, "laminate": p_laminate, "waves": p_waves, "stripes": p_stripes, "splatter": p_splatter,
    "marble": p_marble, "crumple": p_crumple, "carbon": p_carbon, "case": p_case, "damascus": p_damascus,
    "forced": p_forced, "patina": p_patina, "crystal": p_crystal, "scales": p_scales, "diamond": p_diamond,
    "chainmail": p_chainmail, "lightning": p_lightning, "leaves": p_leaves, "snake": p_snake,
}
FULL = {
    "fade": lambda: c_fade([(0, "#3046d4"), (0.28, "#7b3fd3"), (0.55, "#e04ca4"), (0.82, "#f2a24e"), (1, "#f7e37a")]),
    "fade_acid": lambda: c_fade([(0, "#0f4d3a"), (0.4, "#3f9a3a"), (0.75, "#b9d84a"), (1, "#f0f0a8")]),
    "fade_amber": lambda: c_fade([(0, "#4a2a0c"), (0.4, "#a8581a"), (0.75, "#e39a34"), (1, "#f6d27a")]),
    "flames": c_flames, "vertigo": c_vertigo, "tiger_tooth": c_tiger_tooth, "asiimov": c_asiimov,
    "redline": c_redline, "printstream": c_printstream, "ultraviolet": c_ultraviolet,
    "doppler_p1": lambda: c_marbled(401, [(0, "#07040a"), (0.45, "#2a0f3a"), (0.75, "#a53a8a"), (1, "#f08ad0")]),
    "doppler_p2": lambda: c_marbled(411, [(0, "#14061e"), (0.35, "#6a2a9a"), (0.7, "#e04fb2"), (1, "#ffb0e6")]),
    "doppler_p3": lambda: c_marbled(421, [(0, "#04110f"), (0.4, "#0d4a4a"), (0.7, "#2a8a7a"), (1, "#8fd8c4")]),
    "doppler_p4": lambda: c_marbled(431, [(0, "#040822"), (0.4, "#1a2a8a"), (0.7, "#5a4ad8"), (1, "#b0a8ff")]),
    "doppler_ruby": lambda: c_marbled(441, [(0, "#1a0204"), (0.45, "#6e0a14"), (0.75, "#c81528"), (1, "#ff5a68")]),
    "doppler_sapphire": lambda: c_marbled(451, [(0, "#020818"), (0.45, "#0a2a6e"), (0.75, "#1f62d6"), (1, "#7ab8ff")]),
    "doppler_pearl": lambda: c_marbled(461, [(0, "#05030a"), (0.45, "#1c1238"), (0.75, "#3e2e74"), (1, "#9a7ac8")]),
    "gamma_p1": lambda: c_marbled(471, [(0, "#02100a"), (0.45, "#0a4a2a"), (0.75, "#1e9a50"), (1, "#7ae8a0")]),
    "gamma_p2": lambda: c_marbled(481, [(0, "#03140f"), (0.45, "#0b4a3a"), (0.75, "#1f9a6e"), (1, "#5ad1c0")]),
    "gamma_p3": lambda: c_marbled(491, [(0, "#02121a"), (0.45, "#0a3f5a"), (0.75, "#1a86a0"), (1, "#68d0e8")]),
    "gamma_p4": lambda: c_marbled(501, [(0, "#020a1c"), (0.45, "#0a2a6a"), (0.75, "#1a6ab8"), (1, "#62b8f0")]),
    "gamma_emerald": lambda: c_marbled(511, [(0, "#011a0c"), (0.45, "#04612e"), (0.75, "#10b85c"), (1, "#7affb2")]),
    "marble_fade": lambda: c_marbled(521, [(0, "#1a2fb8"), (0.25, "#f0f0f0"), (0.45, "#d8221c"), (0.7, "#f2c12e"), (0.85, "#1f4fd8"), (1, "#0a0a1a")], 1.6),
}

def K(pattern, cols, style=2, tp=0, scale=1.0, br=1.0):
    return dict(p=pattern, c=sum((hexlin(h) for h in cols), []), st=style, tp=tp, sc=scale, br=br)

def F(pattern, tp=1, br=1.0):          # full-colour finish
    return dict(p=pattern, c=[0.0] * 12, st=6 if tp else 7, tp=tp, sc=1.0, br=br)

GREY_DDPAT = ["#c8c8c8", "#7d7d7d", "#3d3d3d", "#a3a3a3"]
SAFARI = ["#3b3326", "#a08f6a", "#6e6247", "#c2b48e"]
BOREAL = ["#3e4a38", "#6d6a52", "#2a3127", "#8a8a6e"]
FOREST_DDPAT = ["#3c4a2c", "#6e6a45", "#2a2a1e", "#8a8f62"]
URBAN_MASKED = ["#e0e0dc", "#5a5c5e", "#2e2f31", "#9a9c9e"]
SCORCHED = ["#1b1612", "#3a2c20", "#5a4632", "#2a221a"]
CASE = ["#2a4f9e", "#c9a03c", "#6b3f7a", "#8d8f92"]
WEB = ["#0d0d0d", "#000000", "#000000", "#8e1414"]
NIGHT = ["#2d3033", "#5b6066", "#1b1d1f", "#3a3d41"]
BLUE_STEEL = ["#3a4a66", "#6a7c96", "#c8d0dc", "#4f6078"]
STAINED = ["#6a5a7a", "#8a6a4a", "#3a3f4a", "#8e9298"]
RUST = ["#7a3a14", "#a0581e", "#2a1a10", "#5a4030"]
DAMASCUS = ["#4a4e54", "#8a9096", "#000000", "#b8bec4"]
SLAUGHTER = ["#f2cfc4", "#c0241c", "#8a0f0f", "#d8392a"]
BRIGHT_WATER = ["#2b6f9e", "#9cc8e8", "#164a6e", "#4a8fc0"]
DARK_WATER = ["#3e5266", "#121a22", "#0e151c", "#2c3b4a"]

# (dataset weapon name, skin name, finish)
GUNS = {
    "AK-47": {"Redline": F("redline"), "Case Hardened": K("case", CASE, 8), "Blue Laminate": K("laminate", ["#2b4c7e", "#5d7fb0", "#162640", "#3a5f95"], scale=1.2),
              "Red Laminate": K("laminate", ["#8e1f1f", "#c0392b", "#3a0a0a", "#a52a2a"], scale=1.2), "Black Laminate": K("laminate", ["#1d1d1d", "#4a4a4a", "#0a0a0a", "#2e2e2e"], scale=1.2),
              "Safari Mesh": K("mesh", SAFARI, tp=1), "Jungle Spray": K("spray", ["#3e4a2a", "#6b7a45", "#2a2f1f", "#8a9465"], tp=1), "Predator": K("zebracam", ["#2a2a22", "#5c5a40", "#847f5c", "#a39f7a"], tp=1)},
    "AWP": {"Asiimov": F("asiimov"), "Lightning Strike": K("lightning", ["#f0e2ff", "#9b59ff", "#3b1a6e", "#1b0d33"], 5), "Graphite": K("crumple", ["#55595e", "#3a3d41", "#1a1b1d", "#2b2d30"], 5),
            "Electric Hive": K("hex", ["#9fd8ff", "#2c6fb3", "#10314f", "#1f4f80"], scale=1.5), "Safari Mesh": K("mesh", SAFARI, tp=1), "Fade": F("fade"),
            "Pit Viper": K("snake", ["#c8b98a", "#6e6a43", "#2f2f22", "#9c9265"], scale=1.5), "Snake Camo": K("snake", ["#4a5a3a", "#2a3324", "#7a8a5a", "#5c6b47"], tp=1)},
    "M4A4": {"Asiimov": F("asiimov"), "Radiation Hazard": K("stripes", ["#e8c11a", "#1a1a1a", "#000000", "#8a8a84"], tp=1), "Urban DDPAT": K("ddpat", GREY_DDPAT),
             "Faded Zebra": K("zebracam", ["#111111", "#dddddd", "#555555", "#bbbbbb"], tp=1), "Tornado": K("solid", ["#4f5864", "#000000", "#000000", "#6e7885"]),
             "Desert Storm": K("woodland", ["#c4a77a", "#8a6e48", "#5e4a33", "#d8c39a"]), "Jungle Tiger": K("tiger", ["#2a3020", "#5c6b3a", "#000000", "#a3a774"]),
             "Modern Hunter": K("woodland", ["#3f3a33", "#75695a", "#a89a85", "#57504a"])},
    "M4A1-S": {"Hot Rod": K("solid", ["#8a0e14", "#000000", "#000000", "#b3141c"], 5), "Printstream": F("printstream"), "Blood Tiger": K("tiger", ["#1a0505", "#7a0f0f", "#000000", "#b3221d"]),
               "Dark Water": K("waves", DARK_WATER, 5), "Boreal Forest": K("woodland", BOREAL), "Bright Water": K("waves", BRIGHT_WATER),
               "VariCamo": K("woodland", ["#4b5a3a", "#7a6b4a", "#2e3a2a", "#9a9a7a"]), "Nitro": K("tape", ["#e06a1b", "#202224", "#000000", "#2f3133"])},
    "Glock-18": {"Fade": F("fade"), "Candy Apple": K("solid", ["#8a0e14", "#000000", "#000000", "#b5121b"]), "Night": K("patina", NIGHT, 8),
                 "Brass": K("patina", ["#8a6a2a", "#d4b062", "#5a4418", "#b58e3e"], 8), "Groundwater": K("solid", ["#454a2c", "#000000", "#000000", "#5a5e3a"]),
                 "Sand Dune": K("solid", ["#b09a74", "#000000", "#000000", "#c9b089"]),
                 "Gamma Doppler Phase 1": F("gamma_p1"), "Gamma Doppler Phase 2": F("gamma_p2"), "Gamma Doppler Phase 3": F("gamma_p3"),
                 "Gamma Doppler Phase 4": F("gamma_p4"), "Gamma Doppler Emerald": F("gamma_emerald")},
    "USP-S": {"Dark Water": K("waves", DARK_WATER, 5), "Blood Tiger": K("tiger", ["#1a0505", "#7a0f0f", "#000000", "#b3221d"]), "Stainless": K("patina", ["#8a8e92", "#c4c8cc", "#5a5e62", "#a8acb0"], 8),
              "Forest Leaves": K("leaves", ["#3c4a2c", "#6a7a45", "#2a3320", "#8a9468"], tp=1), "Night Ops": K("woodland", ["#22262b", "#3a4048", "#15181b", "#2e3339"]),
              "Royal Blue": K("woodland", ["#1d2f6b", "#3a56a8", "#101a3d", "#2a4290"])},
    "Desert Eagle": {"Blaze": F("flames"), "Hypnotic": F("vertigo"), "Crimson Web": K("webs", ["#0d0d0d", "#000000", "#000000", "#6e1010"], scale=1.2),
                     "Cobalt Disruption": K("ddpat_dense", ["#1c3f9c", "#3d6bd6", "#0e1f4d", "#2a52b8"], 5), "Urban DDPAT": K("ddpat", GREY_DDPAT), "Night": K("patina", NIGHT, 8),
                     "Printstream": F("printstream"), "Golden Koi": K("scales", ["#8a5a12", "#f5d76e", "#000000", "#c8901a"], 5, scale=1.6)},
    "P250": {"Sand Dune": K("solid", ["#b09a74", "#000000", "#000000", "#c9b089"]), "Splash": K("splatter", ["#e0561b", "#1a1a1a", "#8e1b1b", "#d9d4c7"], tp=1),
             "Boreal Forest": K("woodland", BOREAL), "Metallic DDPAT": K("ddpat", ["#c4c8cc", "#8a9096", "#50565c", "#a8adb2"], 5), "Whiteout": K("solid", ["#d0d0d0", "#000000", "#000000", "#e8e8e8"])},
    "Five-SeveN": {"Case Hardened": K("case", CASE, 8), "Anodized Gunmetal": K("solid", ["#3a3f46", "#000000", "#000000", "#4a5058"]),
                   "Forest Night": K("woodland", ["#1f2a22", "#334438", "#121814", "#2a382e"]), "Silver Quartz": K("crystal", ["#c0c4c8", "#8a9096", "#e8ecef", "#a3a8ad"], 5),
                   "Orange Peel": K("tape", ["#e06a1b", "#3a3a3a", "#5a5a5a", "#2a2a2a"])},
    "MP9": {"Hot Rod": K("solid", ["#8a0e14", "#000000", "#000000", "#b3141c"]), "Hypnotic": F("vertigo"), "Bulldozer": K("solid", ["#c49a12", "#000000", "#000000", "#e0b41a"]),
            "Sand Dashed": K("tape", ["#c9b089", "#8a7a5a", "#5a4e3a", "#a89a7a"]), "Storm": K("solid", ["#48525e", "#000000", "#000000", "#5a6470"])},
    "MAC-10": {"Fade": F("fade"), "Candy Apple": K("solid", ["#8a0e14", "#000000", "#000000", "#b5121b"]), "Tornado": K("solid", ["#4f5864", "#000000", "#000000", "#6e7885"]),
               "Silver": K("solid", ["#9a9ea2", "#000000", "#000000", "#b8bcc0"]), "Urban DDPAT": K("ddpat", GREY_DDPAT)},
    "P90": {"Asiimov": F("asiimov"), "Glacier Mesh": K("mesh", ["#3a4a5a", "#d8e4ee", "#8aa4b8", "#b8ccdc"], tp=1), "Sand Spray": K("spray", ["#a08f6a", "#c2b48e", "#6e6247", "#d4c8a8"], tp=1),
            "Ash Wood": K("leaves", ["#4a4a46", "#7a7a74", "#2a2a28", "#9a9a92"], tp=1)},
    "UMP-45": {"Blaze": F("flames"), "Carbon Fiber": K("carbon", ["#3a3c40", "#000000", "#000000", "#141518"], 5, scale=1.5), "Urban DDPAT": K("ddpat", GREY_DDPAT),
               "Fallout Warning": K("stripes", ["#6e1b1b", "#1a1a1a", "#000000", "#8a857a"], tp=1), "Scorched": K("spray", SCORCHED, tp=1)},
    "FAMAS": {"Hexane": K("hex", ["#7ab8ff", "#1f4a8a", "#0a1a33", "#16335e"], scale=1.5), "Teardown": K("mesh", ["#1a1a1a", "#c0392b", "#2a5ab0", "#d8d8d8"], tp=1)},
    "AUG": {"Hot Rod": K("solid", ["#8a0e14", "#000000", "#000000", "#b3141c"]), "Anodized Navy": K("solid", ["#141e36", "#000000", "#000000", "#1e2a4a"]),
            "Condemned": K("mesh", ["#2a1a10", "#a0461a", "#5a3a20", "#c8783a"], tp=1), "Copperhead": K("snake", ["#b8692a", "#5a2e12", "#2a1508", "#8a4a1e"], scale=1.5),
            "Contractor": K("solid", ["#58584a", "#000000", "#000000", "#6b6b5a"]), "Storm": K("solid", ["#48525e", "#000000", "#000000", "#5a6470"])},
    "SSG 08": {"Acid Fade": F("fade_acid"), "Lichen Dashed": K("tape", ["#6a7a4a", "#3a4a2a", "#9aa87a", "#56643c"]), "Blue Spruce": K("solid", ["#2c4a3c", "#000000", "#000000", "#3a5a4a"]),
               "Tropical Storm": K("leaves", ["#2a3a2a", "#4a6a4a", "#1a221a", "#6a8a6a"], tp=1), "Dark Water": K("waves", DARK_WATER, 5)},
    "CZ75-Auto": {"Crimson Web": K("webs", ["#0d0d0d", "#000000", "#000000", "#8e1414"], scale=1.2), "Hexane": K("hex", ["#7ab8ff", "#1f4a8a", "#0a1a33", "#16335e"], scale=1.5),
                  "Tread Plate": K("diamond", ["#c4c8cc", "#6a6e72", "#000000", "#8a8e92"], 5), "Emerald": K("solid", ["#0a5a36", "#000000", "#000000", "#0f7a4a"])},
    "Negev": {"Anodized Navy": K("solid", ["#141e36", "#000000", "#000000", "#1e2a4a"]), "Army Sheen": K("solid", ["#48503a", "#000000", "#000000", "#5a6448"], 5),
              "Palm": K("leaves", ["#3a4a2a", "#6a7a4a", "#2a3020", "#8a9a6a"], tp=1), "CaliCamo": K("woodland", ["#c8b088", "#8a7050", "#5a4a32", "#a89070"])},
    "Galil AR": {"Orange DDPAT": K("ddpat", ["#d66a1e", "#8a4a1a", "#3a2a1a", "#b8a080"]), "Hunting Blind": K("mesh", ["#2a2a1e", "#6e6a4a", "#8a8462", "#a8a07a"], tp=1),
                 "Sage Spray": K("spray", ["#7a8a6a", "#a0ac8a", "#4a5440", "#c0c8a8"], tp=1), "Tuxedo": K("tape", ["#f0f0f0", "#141414", "#000000", "#141414"]),
                 "Urban Rubble": K("woodland", ["#8a8a8a", "#5a5a5a", "#2e2e2e", "#b0b0b0"]), "Winter Forest": K("woodland", ["#e8ecef", "#a8b0b8", "#5a6068", "#ccd2d8"]),
                 "Blue Titanium": K("solid", ["#1e4a96", "#000000", "#000000", "#2a5ab0"])},
    "Nova": {"Candy Apple": K("solid", ["#8a0e14", "#000000", "#000000", "#b5121b"]), "Blaze Orange": K("woodland", ["#e0561b", "#3a3a2a", "#6b5a3a", "#8a7a5a"]),
             "Predator": K("zebracam", ["#2a2a22", "#5c5a40", "#847f5c", "#a39f7a"], tp=1), "Forest Leaves": K("leaves", ["#3c4a2c", "#6a7a45", "#2a3320", "#8a9468"], tp=1),
             "Polar Mesh": K("mesh", ["#2a2e32", "#e8ecef", "#9aa4ae", "#c8d0d8"], tp=1)},
    "XM1014": {"Blaze Orange": K("woodland", ["#e0561b", "#3a3a2a", "#6b5a3a", "#8a7a5a"]), "Blue Steel": K("patina", BLUE_STEEL, 8), "Grassland": K("solid", ["#6a6a48", "#000000", "#000000", "#82805a"]),
               "Urban Perforated": K("dots", ["#3a3a3a", "#8a8a8a", "#c8c8c8", "#5e5e5e"]), "Jungle": K("solid", ["#3a4a2a", "#000000", "#000000", "#4a5a36"]),
               "CaliCamo": K("woodland", ["#c8b088", "#8a7050", "#5a4a32", "#a89070"]), "Fallout Warning": K("stripes", ["#6e1b1b", "#1a1a1a", "#000000", "#8a857a"], tp=1)},
    "Tec-9": {"Brass": K("patina", ["#8a6a2a", "#d4b062", "#5a4418", "#b58e3e"], 8), "Groundwater": K("solid", ["#454a2c", "#000000", "#000000", "#5a5e3a"]),
              "Urban DDPAT": K("ddpat", GREY_DDPAT), "Nuclear Threat": K("stripes", ["#3aa83a", "#1a1a1a", "#000000", "#8a8a84"], tp=1),
              "Red Quartz": K("crystal", ["#c8303a", "#8a1820", "#f07a80", "#a8242c"], 5), "Tornado": K("solid", ["#4f5864", "#000000", "#000000", "#6e7885"])},
    "Dual Berettas": {"Hemoglobin": K("marble", ["#1a0404", "#c0141c", "#6e0a10", "#8e0e16"], 5), "Anodized Navy": K("solid", ["#141e36", "#000000", "#000000", "#1e2a4a"]),
                      "Contractor": K("solid", ["#58584a", "#000000", "#000000", "#6b6b5a"]), "Stained": K("forced", STAINED, 8),
                      "Briar": K("leaves", ["#2a3a1e", "#4a5a2e", "#1a2212", "#6a7a4a"], tp=1)},
    "MP7": {"Anodized Navy": K("solid", ["#141e36", "#000000", "#000000", "#1e2a4a"]), "Forest DDPAT": K("ddpat", FOREST_DDPAT), "Whiteout": K("solid", ["#d0d0d0", "#000000", "#000000", "#e8e8e8"]),
            "Orange Peel": K("tape", ["#e06a1b", "#3a3a3a", "#5a5a5a", "#2a2a2a"]), "Army Recon": K("spray", ["#4a5a3a", "#6e7a52", "#2e3626", "#8a946a"], tp=1),
            "Full Stop": K("woodland", ["#b8141c", "#6e0a10", "#1a1a1a", "#d8d8d8"])},
    "PP-Bizon": {"Blue Streak": K("splatter", ["#1f6ad6", "#0a2a6e", "#7ab8ff", "#1a1c20"], tp=1), "Carbon Fiber": K("carbon", ["#3a3c40", "#000000", "#000000", "#141518"], 5, scale=1.5),
                 "Forest Leaves": K("leaves", ["#3c4a2c", "#6a7a45", "#2a3320", "#8a9468"], tp=1), "Night Ops": K("woodland", ["#22262b", "#3a4048", "#15181b", "#2e3339"]),
                 "Sand Dashed": K("tape", ["#c9b089", "#8a7a5a", "#5a4e3a", "#a89a7a"]), "Urban Dashed": K("tape", ["#c8c8c8", "#7a7a7a", "#3a3a3a", "#a0a0a0"]),
                 "Brass": K("patina", ["#8a6a2a", "#d4b062", "#5a4418", "#b58e3e"], 8)},
    "MAG-7": {"Hazard": K("stripes", ["#e8c11a", "#1a1a1a", "#000000", "#8a8a84"], tp=1), "Bulldozer": K("solid", ["#c49a12", "#000000", "#000000", "#e0b41a"]),
              "Silver": K("solid", ["#9a9ea2", "#000000", "#000000", "#b8bcc0"]), "Sand Dune": K("solid", ["#b09a74", "#000000", "#000000", "#c9b089"]),
              "Metallic DDPAT": K("ddpat", ["#c4c8cc", "#8a9096", "#50565c", "#a8adb2"], 5), "Storm": K("solid", ["#48525e", "#000000", "#000000", "#5a6470"])},
    "Sawed-Off": {"Orange DDPAT": K("ddpat", ["#d66a1e", "#8a4a1a", "#3a2a1a", "#b8a080"]), "Snake Camo": K("snake", ["#4a5a3a", "#2a3324", "#7a8a5a", "#5c6b47"], tp=1),
                  "Forest DDPAT": K("ddpat", FOREST_DDPAT), "Copper": K("patina", ["#8a4a24", "#c87a48", "#4a2412", "#a85e32"], 8),
                  "Full Stop": K("woodland", ["#b8141c", "#6e0a10", "#1a1a1a", "#d8d8d8"]), "Rust Coat": K("patina", RUST, 8), "Amber Fade": F("fade_amber")},
    "M249": {"Blizzard Marbleized": K("marble", ["#1a3a6e", "#e8f0f8", "#8ab0d8", "#c8dcf0"], 2), "Contrast Spray": K("spray", ["#1a1a1a", "#e8e8e8", "#7a7a7a", "#b0b0b0"], tp=1),
             "Gator Mesh": K("mesh", ["#1a2214", "#4a5a2e", "#2e3a1e", "#6a7a46"], tp=1), "Jungle DDPAT": K("ddpat", ["#2e3a1e", "#5a6a32", "#1a2010", "#7a8a4a"]),
             "Magma": K("marble", ["#ff7a12", "#2a0a04", "#c2300a", "#141010"], 8)},
    "SG 553": {"Anodized Navy": K("solid", ["#141e36", "#000000", "#000000", "#1e2a4a"]), "Damascus Steel": K("damascus", DAMASCUS, 8),
               "Fallout Warning": K("stripes", ["#6e1b1b", "#1a1a1a", "#000000", "#8a857a"], tp=1), "Gator Mesh": K("mesh", ["#1a2214", "#4a5a2e", "#2e3a1e", "#6a7a46"], tp=1),
               "Waves Perforated": K("dots", ["#1f4a8a", "#5a8ac8", "#c8dcf0", "#2e3440"]), "Wave Spray": K("spray", ["#1f4a8a", "#5a8ac8", "#0e2240", "#9ab8d8"], tp=1),
               "Bulldozer": K("solid", ["#c49a12", "#000000", "#000000", "#e0b41a"]), "Ultraviolet": F("ultraviolet", tp=0)},
    "SCAR-20": {"Carbon Fiber": K("carbon", ["#3a3c40", "#000000", "#000000", "#141518"], 5, scale=1.5), "Contractor": K("solid", ["#58584a", "#000000", "#000000", "#6b6b5a"]),
                "Crimson Web": K("webs", ["#0d0d0d", "#000000", "#000000", "#6e1010"], scale=1.2), "Emerald": K("solid", ["#0a5a36", "#000000", "#000000", "#0f7a4a"]),
                "Sand Mesh": K("mesh", ["#5a4e3a", "#c9b089", "#8a7a5a", "#d8c8a4"], tp=1), "Splash Jam": K("woodland", ["#e0469a", "#3a2a3a", "#8a4a7a", "#5a3a5a"]),
                "Storm": K("solid", ["#48525e", "#000000", "#000000", "#5a6470"])},
    "G3SG1": {"Arctic Camo": K("woodland", ["#e8ecef", "#a8b0b8", "#5a6068", "#ccd2d8"]), "Contractor": K("solid", ["#58584a", "#000000", "#000000", "#6b6b5a"]),
              "Demeter": K("hex", ["#d8e4ee", "#3a6aa8", "#1a2e4a", "#5a86c0"], scale=1.2), "Desert Storm": K("woodland", ["#c4a77a", "#8a6e48", "#5e4a33", "#d8c39a"]),
              "Jungle Dashed": K("tape", ["#3a4a2a", "#6a7a4a", "#1a2212", "#56643c"]), "Polar Camo": K("woodland", ["#f0f2f4", "#3a3e42", "#8a9096", "#c8ccd0"]),
              "Safari Mesh": K("mesh", SAFARI, tp=1), "Azure Zebra": K("zebracam", ["#0a1a3a", "#7ab8ff", "#2a5ab0", "#c8dcf0"], tp=1)},
    "P2000": {"Amber Fade": F("fade_amber"), "Granite Marbleized": K("marble", ["#2a2a2a", "#9a9a9a", "#5a5a5a", "#7a7a7a"]), "Grassland": K("solid", ["#6a6a48", "#000000", "#000000", "#82805a"]),
              "Silver": K("solid", ["#9a9ea2", "#000000", "#000000", "#b8bcc0"]), "Ocean Foam": K("marble", ["#f0f8ff", "#1f6ad6", "#0a2a6e", "#4a8fd8"], 5),
              "Chainmail": K("chainmail", ["#c8ccd0", "#000000", "#000000", "#4a4e54"], 5, scale=1.4), "Red FragCam": K("crystal", ["#b8141c", "#6e0a10", "#d8d8d8", "#3a3a3a"])},
    "R8 Revolver": {"Amber Fade": F("fade_amber"), "Bone Mask": K("tape", ["#e8e0d0", "#3a3a3a", "#8a8070", "#c8bca8"]), "Crimson Web": K("webs", ["#0d0d0d", "#000000", "#000000", "#8e1414"], scale=1.2),
                    "Fade": F("fade"), "Night": K("patina", NIGHT, 8), "Nitro": K("tape", ["#e06a1b", "#202224", "#000000", "#2f3133"])},
    "MP5-SD": {"Dirt Drop": K("tape", ["#8a6a4a", "#5a4a3a", "#3a2e24", "#a89070"]), "Nitro": K("tape", ["#e06a1b", "#202224", "#000000", "#2f3133"])},
}
KNIFE_FINISHES = {
    "Fade": F("fade"), "Marble Fade": F("marble_fade"), "Tiger Tooth": F("tiger_tooth"),
    "Doppler Phase 1": F("doppler_p1"), "Doppler Phase 2": F("doppler_p2"), "Doppler Phase 3": F("doppler_p3"), "Doppler Phase 4": F("doppler_p4"),
    "Doppler Ruby": F("doppler_ruby"), "Doppler Sapphire": F("doppler_sapphire"), "Doppler Black Pearl": F("doppler_pearl"),
    "Gamma Doppler Phase 1": F("gamma_p1"), "Gamma Doppler Phase 2": F("gamma_p2"), "Gamma Doppler Phase 3": F("gamma_p3"), "Gamma Doppler Phase 4": F("gamma_p4"),
    "Gamma Doppler Emerald": F("gamma_emerald"),
    "Slaughter": K("marble", SLAUGHTER, 5), "Crimson Web": K("webs", ["#0d0d0d", "#000000", "#000000", "#9a1616"], scale=1.0),
    "Case Hardened": K("case", CASE, 8), "Blue Steel": K("patina", BLUE_STEEL, 8), "Damascus Steel": K("damascus", DAMASCUS, 8),
    "Stained": K("forced", STAINED, 8), "Night": K("patina", NIGHT, 8), "Night Stripe": K("stripes", ["#1a1c1e", "#3a3e42", "#000000", "#2a2d30"], tp=1),
    "Ultraviolet": F("ultraviolet", tp=0), "Rust Coat": K("patina", RUST, 8), "Forest DDPAT": K("ddpat", FOREST_DDPAT),
    "Boreal Forest": K("woodland", BOREAL), "Safari Mesh": K("mesh", SAFARI, tp=1), "Urban Masked": K("tape", URBAN_MASKED), "Scorched": K("spray", SCORCHED, tp=1),
    "Bright Water": K("waves", BRIGHT_WATER),
}
GAME_ID = {
    "AK-47": "akm", "AWP": "awm", "M4A4": "m4a4", "M4A1-S": "m4a1", "Glock-18": "glock-19", "USP-S": "usp", "P2000": "p2000", "P250": "p250",
    "Five-SeveN": "five-seven", "Tec-9": "tec-9", "CZ75-Auto": "cz75-auto", "Desert Eagle": "desert-eagle", "Dual Berettas": "dual-berettas",
    "R8 Revolver": "r8-revolver", "FAMAS": "famas-f1", "Galil AR": "galil-ar", "SG 553": "fn-fal", "AUG": "aug", "SSG 08": "sv-98m",
    "SCAR-20": "barrett-m82", "G3SG1": "m14", "MAC-10": "mac-10", "MP9": "mp9", "MP7": "mp7", "MP5-SD": "mp5", "UMP-45": "ump-45",
    "P90": "kriss-vector", "PP-Bizon": "pp-bizon", "Nova": "mossberg", "XM1014": "aa-12", "MAG-7": "mag-7", "Sawed-Off": "sawed-off",
    "M249": "m249", "Negev": "hk-mg5",
    "Bayonet": "bayonet", "Classic Knife": "classic-knife", "Flip Knife": "flip-knife", "Gut Knife": "gut-knife", "Karambit": "karambit",
    "M9 Bayonet": "m9", "Huntsman Knife": "huntsman", "Falchion Knife": "falchion", "Bowie Knife": "bowie", "Butterfly Knife": "butterfly",
    "Shadow Daggers": "shadow-daggers", "Paracord Knife": "paracord", "Survival Knife": "survival-knife", "Ursus Knife": "ursus",
    "Navaja Knife": "navaja", "Nomad Knife": "nomad", "Stiletto Knife": "stiletto", "Talon Knife": "talon", "Skeleton Knife": "skeleton-knife",
    "Kukri Knife": "kukri",
}
RARITY = {"Consumer Grade": 0, "Industrial Grade": 1, "Mil-Spec Grade": 2, "Restricted": 3, "Classified": 4, "Covert": 5, "Contraband": 6,
          "Base Grade": 0, "High Grade": 2, "Remarkable": 4, "Exotic": 3, "Extraordinary": 5}


def main(dataset):
    data = json.load(open(dataset, encoding="utf-8"))
    by = {}
    for s in data:
        name = s.get("name", "")
        if "|" not in name:
            continue
        w, n = [x.strip() for x in name.split("|", 1)]
        star = w.startswith("★")
        w = w.replace("★", "").strip()
        if s.get("phase") and n in ("Doppler", "Gamma Doppler"):
            n = f"{n} {s['phase']}"
        by[(w, n)] = (s, star)

    used = set()
    out, missing = [], []
    idx = 0

    def add(w, n, fin):
        nonlocal idx
        rec = by.get((w, n))
        if not rec:
            missing.append(f"{w} | {n}"); return
        s, star = rec
        idx += 1
        fmin, fmax = float(s.get("min_float") or 0), float(s.get("max_float") or 1)
        sc = fin["sc"]
        x = [sc, 0, 0, 0, 0, sc, 0, 0]
        out.append({
            "i": idx, "w": GAME_ID[w], "n": n, "r": RARITY.get(s["rarity"]["name"], 2), "star": bool(star), "tr": bool(s.get("stattrak")),
            "p": fin["p"], "c": fin["c"], "x": x, "wx": [2.0, 0, 0, 0, 0, 2.0, 0, 0], "st": fin["st"], "br": fin["br"], "tp": fin["tp"],
            "fmin": round(fmin, 3), "fmax": round(fmax, 3), "pid": (s.get("pattern") or {}).get("id", ""),
        })
        used.add(fin["p"])

    for w, skins in GUNS.items():
        for n, fin in skins.items():
            add(w, n, fin)
    knives = [k for k, v in GAME_ID.items() if v in ("bayonet", "classic-knife", "flip-knife", "gut-knife", "karambit", "m9", "huntsman", "falchion",
                                                     "bowie", "butterfly", "shadow-daggers", "paracord", "survival-knife", "ursus", "navaja",
                                                     "nomad", "stiletto", "talon", "skeleton-knife", "kukri")]
    for w in knives:
        for n, fin in KNIFE_FINISHES.items():
            if (w, n) in by:
                add(w, n, fin)

    # textures
    for name in sorted(used):
        arr = PATTERNS[name]() if name in PATTERNS else FULL[name]()
        save(name, arr)
    wear = fbm(901, beta=2.0, lo=2)
    wear = np.argsort(np.argsort(wear.ravel())).reshape(wear.shape) / wear.size      # uniform 0..1
    save_gray(os.path.join(OUT, "shared", "wear.webp"), wear)
    grunge = norm(fbm(902, beta=1.6) * 0.6 + fbm(903, beta=2.6) * 0.4)
    save_gray(os.path.join(OUT, "shared", "grunge.webp"), grunge)

    pals, rows = [], []
    for e in out:
        key = json.dumps(e["c"])
        if key not in pals: pals.append(key)
        rows.append([e["w"], e["n"], e["r"], 1 if e["star"] else 0, 1 if e["tr"] else 0, e["p"], pals.index(key), e["st"], e["br"], e["tp"], e["x"][0], e["fmin"], e["fmax"]])
    js = ("/* Generated by tools/make_skins.py: weapon finish catalogue (names, rarities, float ranges and\n"
          " * StatTrak availability from the ByMykel CSGO-API dataset; finishes recreated procedurally).\n"
          " * row: [weapon, name, rarity, star, stattrak, pattern, palette, style, brightness, objectSpace, scale, minFloat, maxFloat] */\n"
          "const VXSKINDATA = {pal:[" + ",".join(pals) + "],rows:" + json.dumps(rows, separators=(",", ":"), ensure_ascii=False) + "};\n")
    open(os.path.join(ROOT, "src", "skins-data.js"), "w").write(js)
    print(f"skins: {len(out)}  patterns: {len(used)}  missing: {len(missing)}")
    if missing:
        print("  not in dataset:", ", ".join(missing[:40]))


if __name__ == "__main__":
    main(sys.argv[1])
