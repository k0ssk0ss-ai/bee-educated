"""Draw the launcher's pixel scene and put it into index.html between <!-- meadow --> markers.

What it shows, right to left: a box hive on legs, the bee's dotted path from the hive entrance with one loop,
a small bee at the end of it next to the flowers, three kinds of flowers on stems with leaves, and grass as
separate blades in tufts with gaps (a filled mass of grass read as «bumps»). The hive sits on the right so
the narrow mobile header (sliced from the right) still shows hive + flowers.

Grid 150x30 cells of 2px (the site-wide pixel size). Deterministic: python tools/make_meadow.py

Also writes small scenes for the rest of the site as CSS vars (block /* scene:begin */ … /* scene:end */ in
css/theme.css), each drawn with the same sprites at the same 2px pixel:
  --scene-ground  160x12, a tile that repeats along the bottom of every page (grass, now and then a flower)
  --scene-top     64x12, the right end of the test's sticky header (a tuft, a clover, a bell, a bee in flight)
  --scene-done    96x22, the finish page summary (flowers, the bee flying home along its path to the hive)
Sizes in CSS must be cells x 2 px exactly, or the pixel stops being 2px."""
import math, pathlib, random, re, urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H, P = 150, 30, 2
G_DARK, G_MID, G_LIGHT = '#4f6b12', '#86ad3c', '#b5d86a'   # --lime-ink … --lime
PATH = '#b59cf0'

# sprites: one letter per pixel, '.' = empty
PAL = {
    'o': '#4b2a9e',  # violet outline (--accent-dark)
    'R': '#6a3fd1',  # roof (--accent)
    'L': '#efe9fc',  # hive box light (--accent-soft)
    'M': '#c9bde0',  # hive box shade (--line-2)
    'k': '#23193a',  # ink: entrance, bee
    'w': '#ffffff', 'e': '#c9bde0', 'c': '#6a3fd1',      # daisy: petals, petal edge, centre
    'p': '#b59cf0', 'q': '#8a6ad8',                      # lilac flower light / dark
    'g': G_DARK, 'm': G_MID, 'y': G_LIGHT,               # stems and leaves
    'b': '#b5d86a', 'v': '#ddd2fb',                      # bee stripes (lime), wings
}
HIVE = [
    '...ooooooooo...',
    '..oRRRRRRRRRo..',
    '.oRRRRRRRRRRRo.',
    'ooooooooooooooo',
    '.oLLLLLLLLLLLo.',
    '.oLLLLLLLLLLLo.',
    '.oMMMMMMMMMMMo.',
    '.ooooooooooooo.',
    '.oLLLLLLLLLLLo.',
    '.oLLLLLLLLLLLo.',
    '.oLLLLkkkLLLLo.',
    '.oMMMMMMMMMMMo.',
    '.ooooooooooooo.',
    '..o.........o..',
    '..o.........o..',
]
DAISY = [
    '...e...',
    '.e.w.e.',
    '..www..',
    'ewwcwwe',
    '..www..',
    '.e.w.e.',
    '...e...',
]
BELL = [   # lilac bell flower, hanging a little
    '.q.q.',
    'qpqpq',
    'qpppq',
    '.qpq.',
]
CLOVER = [
    '.q.',
    'qpq',
    '.q.',
]
BEE = [
    '.v.v.',
    'kbkbk',
    '.bkb.',
]


class Canvas:
    def __init__(self, w, h, seed):
        self.w, self.h, self.px, self.rnd = w, h, {}, random.Random(seed)

    def put(self, sprite, x0, y0):
        for dy, row in enumerate(sprite):
            for dx, ch in enumerate(row):
                if ch != '.':
                    self.px[(x0 + dx, y0 + dy)] = PAL[ch]

    def stem(self, x, top, leaves=()):
        for y in range(top, self.h):
            self.px[(x, y)] = G_DARK
        for ly, side in leaves:     # a leaf: two pixels rising away from the stem
            self.px[(x + side, ly)] = G_MID
            self.px[(x + 2 * side, ly - 1)] = G_LIGHT

    def grass(self, x0, x1, tall, gaps=(3, 4, 5, 6)):
        """Separate blades in tufts, gaps between tufts; blades lean outward, light tip on the tall ones."""
        rnd, H, x = self.rnd, self.h, x0
        while x < x1:
            n = rnd.choice([2, 3, 3, 4])
            t = tall(x)
            for i in range(n):
                bx = x + i * 2
                h = rnd.randint(2, t + 2)
                lean = -1 if i < n / 2 - 0.5 else 1 if i > n / 2 - 0.5 else 0
                for k in range(h):
                    xx = bx + (lean if k >= h - 2 and h > 3 else 0)
                    self.px[(xx, H - 1 - k)] = G_DARK if k < h // 2 else G_MID
                if h > 4:
                    self.px[(bx + lean, H - h)] = G_LIGHT
            x += n * 2 + rnd.choice(gaps)

    def path(self, ctrl, step=3):
        """Dotted flight path through ctrl points (Catmull-Rom), a dot every `step` cells, never over a drawn pixel."""
        def cr(p0, p1, p2, p3, t):
            return tuple(0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3)
                         for a, b, c, d in zip(p0, p1, p2, p3))
        pts = [ctrl[0]] + ctrl + [ctrl[-1]]
        curve = [cr(*pts[i:i + 4], s / 40) for i in range(len(pts) - 3) for s in range(40)]
        dots, acc, last = [], 0.0, curve[0]
        for p in curve[1:]:
            acc += math.dist(p, last); last = p
            if acc >= step:
                acc = 0
                q = (round(p[0]), round(p[1]))
                if q not in self.px and 0 <= q[1] < self.h:
                    dots.append(q)
        for q in dots[1:]:
            self.px.setdefault(q, PATH)
        return len(dots)

    def rects(self):
        return ''.join(f'<rect x="{x * P}" y="{y * P}" width="{P}" height="{P}" fill="{c}"/>'
                       for (x, y), c in sorted(self.px.items()) if 0 <= x < self.w and 0 <= y < self.h)

    def css(self):
        """As a data URI in cells (1 unit = 1 pixel-art pixel); CSS sets the size to cells x 2px."""
        r = ''.join(f'<rect x="{x}" y="{y}" width="1" height="1" fill="{c}"/>'
                    for (x, y), c in sorted(self.px.items()) if 0 <= x < self.w and 0 <= y < self.h)
        s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" shape-rendering="crispEdges">{r}</svg>'
        return 'url("data:image/svg+xml,' + urllib.parse.quote(s, safe=' =:/"<>').replace('"', "'") + '")'


def header():
    c = Canvas(W, H, 7)
    c.grass(2, 128, lambda x: 3 + (x > 30) * 2 + (x > 70))
    # flowers: the bee's goal is the tall daisy; a bell and clovers around it, one far left
    c.stem(98, 11, [(20, -1), (16, 1)]);  c.put(DAISY, 95, 5)
    c.stem(84, 16, [(23, 1)]);            c.put(BELL, 82, 12)
    c.stem(110, 21, [(25, -1)]);          c.put(CLOVER, 109, 18)
    c.stem(70, 22, []);                   c.put(CLOVER, 69, 19)
    c.stem(40, 17, [(23, 1)]);            c.put(DAISY, 37, 11)
    hx, hy = W - len(HIVE[0]) - 2, H - len(HIVE)   # hive on the right, standing on the ground
    c.put(HIVE, hx, hy)
    # the bee's path: from the entrance up and left, one loop, to the daisy
    n = c.path([(hx + 5, hy + 9), (hx - 4, hy + 2), (hx - 8, hy - 7), (hx - 12, hy - 12), (hx - 18, hy - 10),
                (hx - 18, hy - 5), (hx - 12, hy - 6), (hx - 13, hy - 12), (hx - 19, hy - 14), (hx - 25, hy - 13)])
    c.put(BEE, 99 + 3, 1)   # the bee arriving at the daisy, at the end of its path
    return c, n


def ground():
    """A repeating strip: blades stay 2 cells away from both ends so tiles join without a seam."""
    c = Canvas(160, 12, 3)
    c.grass(2, 152, lambda x: 3, gaps=(4, 6, 8, 10, 12))
    c.stem(30, 5, [(8, 1)]);   c.put(CLOVER, 29, 2)
    c.stem(71, 4, [(7, -1)]);  c.put(BELL, 69, 0)
    c.stem(118, 6, [(9, 1)]);  c.put(CLOVER, 117, 3)
    return c


def top():
    c = Canvas(64, 12, 5)
    c.grass(26, 62, lambda x: 2 + (x > 44))
    c.stem(40, 6, [(9, -1)]); c.put(CLOVER, 39, 3)
    c.stem(54, 4, [(8, 1)]);  c.put(BELL, 52, 0)
    c.path([(2, 9), (8, 4), (14, 6), (19, 2)])
    c.put(BEE, 19, 1)
    return c


def done():
    c = Canvas(96, 22, 9)
    c.grass(2, 74, lambda x: 2 + (x > 20) + (x > 50))
    c.stem(14, 12, [(17, 1)]);           c.put(DAISY, 11, 6)
    c.stem(30, 15, [(19, -1)]);          c.put(BELL, 28, 11)
    c.stem(46, 16, []);                  c.put(CLOVER, 45, 13)
    hx, hy = 96 - len(HIVE[0]) - 2, 22 - len(HIVE)
    c.put(HIVE, hx, hy)
    # home again: from the daisy up over the flowers and down into the entrance
    c.path([(18, 5), (30, 1), (46, 3), (58, 1), (68, 6), (hx - 1, hy + 10)])
    c.put(BEE, 61, 0)
    return c


def main():
    c, n = header()
    svg = (f'<svg class="meadow" viewBox="0 0 {W * P} {H * P}" preserveAspectRatio="xMaxYMax slice" '
           f'shape-rendering="crispEdges" aria-hidden="true">{c.rects()}</svg>')
    p = ROOT / 'index.html'
    s = p.read_text(encoding='utf-8')
    s = re.sub(r'<!-- meadow -->.*?<!-- /meadow -->|<svg class="meadow".*?</svg>', f'<!-- meadow -->{svg}<!-- /meadow -->', s, count=1, flags=re.S)
    p.write_text(s, encoding='utf-8')
    scenes = {'ground': ground(), 'top': top(), 'done': done()}
    block = '\n'.join(['/* scene:begin — generated by tools/make_meadow.py */', ':root {']
                       + [f'  --scene-{k}: {v.css()};' for k, v in scenes.items()] + ['}', '/* scene:end */'])
    p = ROOT / 'css/theme.css'
    s = p.read_text(encoding='utf-8')
    if '/* scene:begin' in s:
        s = re.sub(r'/\* scene:begin.*?/\* scene:end \*/', lambda m: block, s, flags=re.S)
    else:
        s = s.rstrip() + '\n\n' + block + '\n'
    p.write_text(s, encoding='utf-8')
    print('meadow:', len(c.px), 'pixels,', n, 'path dots;', ', '.join(f'{k} {len(v.px)}' for k, v in scenes.items()))


if __name__ == '__main__':
    main()
