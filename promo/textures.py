# python3 promo/textures.py : paints the interface's materials (wool felt, knitted band, wood, paper) into src/ui/img/. Not part of the game.
import numpy as np, os
from PIL import Image
OUT = os.path.join(os.path.dirname(__file__), '../src/ui/img/')
rng = np.random.default_rng(7)

def noise(w, h, fx, fy, seed, octaves=4, gain=0.55):
    """Tileable value noise."""
    r = np.random.default_rng(seed); out = np.zeros((h, w)); amp = 1.0; tot = 0
    for o in range(octaves):
        nx, ny = max(1, int(fx * 2 ** o)), max(1, int(fy * 2 ** o))
        if nx > w or ny > h: break
        g = r.random((ny, nx))
        x = np.arange(w) / w * nx; y = np.arange(h) / h * ny
        x0 = x.astype(int); y0 = y.astype(int); u = x - x0; v = y - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
        a = g[y0 % ny][:, x0 % nx]; b = g[y0 % ny][:, (x0 + 1) % nx]; c = g[(y0 + 1) % ny][:, x0 % nx]; d = g[(y0 + 1) % ny][:, (x0 + 1) % nx]
        out += amp * ((a * (1 - u) + b * u) * (1 - v)[:, None] + (c * (1 - u) + d * u) * v[:, None]); tot += amp; amp *= gain
    return out / tot

def save(name, rgb, q=80):
    Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8)).save(OUT + name, quality=q, method=6)

hexc = lambda s: np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)]) / 255

# ---- wool felt: short fibres lying every way
def felt():
    n = 256; h = np.zeros((n, n))
    for i in range(5200):
        x, y = rng.random(2) * n; a = rng.random() * 6.283 ; L = 6 + rng.random() * 12; bend = (rng.random() - .5) * .16; v = rng.random() * 2 - 1
        for k in range(int(L)):
            h[int(y) % n, int(x) % n] += v; x += np.cos(a); y += np.sin(a); a += bend
    h = h + np.roll(h, 1, 0) * .5 + np.roll(h, 1, 1) * .5
    lum = h / h.std(); lit = lum - np.roll(np.roll(lum, 1, 0), 1, 1)
    c = hexc('1d3040')[None, None] * (1 + 0.075 * lum + 0.05 * lit)[..., None] * (0.94 + 0.12 * noise(n, n, 3, 3, 4))[..., None]
    save('felt.webp', c, 62)

# ---- the knitted band: Selbu stars in white on red, stitch by stitch
STAR = """
.................
........#........
...##..###..##...
...###.###.###...
...####.#.####...
....####.####....
..#..###.###..#..
.####.#####.####.
#################
""".strip('\n').split('\n')
def knit():
    rows = STAR + STAR[-2::-1]            # 17 rows
    W, sw, sh = 24, 12, 10
    side = ['.......', '...#...', '..#.#..', '.#...#.', '..#.#..', '...#...', '.......']
    H = 25; pat = np.zeros((H, W), int)
    for y in range(17):
        for x in range(17): pat[y + 4, x] = rows[y][x] == '#'
    for y in range(7):
        for x in range(7): pat[y + 9, 17 + x] |= side[y][x] == '#'
    pat[1] = pat[H - 2] = [1 if x % 2 else 0 for x in range(W)]
    pat[0] = pat[H - 1] = 2; pat[2] = pat[H - 3] = 0
    red, white, navy = hexc('a5302a'), hexc('f3eddf'), hexc('1f3344')
    img = np.zeros((H * sh, W * sw, 3)); hh, ww = img.shape[:2]
    for y in range(-1, H + 1):
        for x in range(W):
            p = pat[y % H, x]; c = [red, white, navy][p]; f = 1 + (rng.random() - .5) * .09
            for s in (-1, 1):                 # each stitch is a V of two leaning loops
                cx, cy = x * sw + sw / 2 + s * sw * .245, y * sh + sh / 2
                for py in range(int(cy - sh * 1.05), int(cy + sh * 1.05)):
                    if py < 0 or py >= hh: continue
                    for px in range(int(cx - sw * .5), int(cx + sw * .5) + 1):
                        dx, dy = px + .5 - cx, py + .5 - cy; a = s * .5; u = dx * np.cos(a) + dy * np.sin(a) * 1; v = -dx * np.sin(a) + dy * np.cos(a)
                        e = (u / (sw * .27)) ** 2 + (v / (sh * .92)) ** 2
                        if e < 1:
                            strand = .93 + .07 * np.sin((v * .9 + u * 1.7)); l = (0.72 + .34 * np.sqrt(1 - e)) * strand * f + (-u * .02 - v * .006)
                            img[py, px % ww] = np.clip(c * l, 0, 1)
    empty = img.sum(2) == 0; img[empty] = np.array([.22, .07, .07])
    save('knit.webp', img, 84)

# ---- wood: planks lying across, with a grain, knots and gaps
def wood(name, base, dark, planks, n=512, h=512, gap=True, wear=0.0, seed=3):
    r = np.random.default_rng(seed); img = np.zeros((h, n, 3)); ph = h // planks
    for i in range(planks):
        off = r.random() * 50; tone = 1 + (r.random() - .5) * .22
        g1 = noise(n, ph, 2, 22, seed * 100 + i, 3); g2 = noise(n, ph, 5, 60 if ph > 100 else 40, seed * 100 + i + 50, 3, .7); warp = noise(n, ph, 3, 2, seed * 100 + i + 20, 3)
        y = np.arange(ph)[:, None] / ph; x = np.arange(n)[None] / n
        rings = np.zeros((ph, n)); f = y * 7 + warp * 3.2 + off
        for _ in range(int(r.integers(0, 3))):            # knots push the grain aside
            kx, ky = r.random(), .25 + r.random() * .5; dx = np.abs(x - kx); dx = np.minimum(dx, 1 - dx) * n / ph; d = np.sqrt((dx * .55) ** 2 + (y - ky) ** 2)
            f = f + 1.6 * np.exp(-(d / .2) ** 2) * np.sign(y - ky) * .5; rings += np.exp(-(d / .055) ** 2) * .9 + .35 * np.exp(-((d - .085) / .02) ** 2)
        line = .5 + .5 * np.sin(f * 6.283); line = line ** 2.2
        t = np.clip(.10 + .42 * line + .34 * g1 + .28 * (g2 - .5) + rings * .75, 0, 1)
        c = (hexc(base)[None, None] * (1 - t[..., None]) + hexc(dark)[None, None] * t[..., None]) * tone * (1 + .16 * (g2 - .5))[..., None]
        if wear:
            w = np.clip((noise(n, ph, 6, 14, seed + i + 9, 4) - .56) * 5, 0, 1) * wear; c = c * (1 - w[..., None]) + hexc('c9c3b6')[None, None] * w[..., None]
        if gap:
            e = np.minimum(np.arange(ph), ph - 1 - np.arange(ph))[:, None]; edge = np.clip(e / 3.0, 0, 1); c = c * (.28 + .72 * edge)[..., None]; c[3:5] *= 1.16
        img[i * ph:(i + 1) * ph] = c
    save(name, img, 72)

# ---- paper: fibres, a little foxing
def paper():
    n = 512; f = noise(n, n, 5, 5, 11, 5); g = noise(n, n, 120, 120, 12, 2); s = np.zeros((n, n))
    for i in range(900):
        x, y = rng.random(2) * n; a = rng.random() * 6.283; b = (rng.random() - .5) * .12; v = rng.random() - .62
        for k in range(int(10 + rng.random() * 26)): s[int(y) % n, int(x) % n] += v; x += np.cos(a); y += np.sin(a); a += b
    fox = np.clip((noise(n, n, 7, 7, 31, 4) - .66) * 5, 0, 1)
    c = hexc('f1e8d3')[None, None] * (1 + .07 * (f - .5) + .045 * (g - .5) + .028 * s)[..., None]; c = c * (1 - .10 * fox[..., None] * np.array([.3, .7, 1.4]))
    save('paper.webp', c, 74)

felt(); knit(); paper()
wood('wall.webp', '5b4634', '2e2118', 6, seed=5)
wood('plank.webp', '8c6c4a', '4d3726', 4, h=512, gap=False, wear=.5, seed=8)
print({f: os.path.getsize(OUT + f) for f in os.listdir(OUT)})
