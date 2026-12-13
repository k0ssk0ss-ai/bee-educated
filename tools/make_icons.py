"""Draws the pixel bee mascot (16×16) and scales it, nearest-neighbour, to the app icons.

Dev-only, needs Pillow:  python tools/make_icons.py
"""
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
BEE = [  # facing right: stinger, equal 2-px stripes (dark, lime, dark, lime), dark head with an eye, wings above
    '................',
    '................',
    '................',
    '......WW.WW.....',
    '.....WwWWwWW....',
    '.....WWWWWWW..A.',
    '......WWWWW..A..',
    '....DYYDDYYKK...',
    '...DDYYDDYYKKK..',
    '..SDDYYDDYYKEK..',
    '...DDYYDDYYKKK..',
    '....DYYDDYYKK...',
    '.....K...K......',
    '................',
    '................',
    '................',
]
COLORS = {
    '.': (106, 63, 209, 255),   # tile: the shell's purple
    'W': (239, 233, 255, 255),  # wings: lilac white
    'w': (205, 190, 250, 255),  # wing vein
    'Y': (181, 216, 106, 255),  # body: the shell's soft lime (--lime)
    'D': (36, 18, 63, 255),     # stripes
    'K': (36, 18, 63, 255),     # head, legs
    'A': (36, 18, 63, 255),     # antenna
    'S': (36, 18, 63, 255),     # stinger
    'E': (255, 255, 255, 255),  # eye glint
}


def bee():
    img = Image.new('RGBA', (16, 16))
    for y, row in enumerate(BEE):
        for x, c in enumerate(row):
            img.putpixel((x, y), COLORS[c])
    return img


def svg():
    """transparent sprite for the page headers: one rect per horizontal run of a colour"""
    light = {'W': (221, 210, 251), 'w': (185, 166, 240)}  # white wings vanish on the light page: tint them
    out = []
    for y, row in enumerate(BEE):
        x = 0
        while x < 16:
            c, n = row[x], 1
            while x + n < 16 and row[x + n] == c:
                n += 1
            if c != '.':
                out.append(f'<rect x="{x}" y="{y}" width="{n}" height="1" fill="#{bytes(light.get(c, COLORS[c][:3])).hex()}"/>')
            x += n
    xs = [x for row in BEE for x, c in enumerate(row) if c != '.']
    ys = [y for y, row in enumerate(BEE) if row.strip('.')]
    box = f'{min(xs)} {min(ys)} {max(xs) - min(xs) + 1} {max(ys) - min(ys) + 1}'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" shape-rendering="crispEdges">'
            + ''.join(out) + '</svg>\n')


def main():
    (ROOT / 'icons' / 'bee.svg').write_text(svg(), encoding='utf-8')
    src = bee()
    for name, size in [('icon-512.png', 512), ('icon-192.png', 192), ('icon-180.png', 180), ('favicon-32.png', 32)]:
        src.resize((size, size), Image.NEAREST).save(ROOT / 'icons' / name)
    src.resize((128, 128), Image.NEAREST).save(ROOT / 'docs' / 'bee.png')
    print('icons: 4 + bee.svg, docs/bee.png')


if __name__ == '__main__':
    main()
