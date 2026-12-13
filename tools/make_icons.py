"""Draws the pixel bee mascot (16×16) and scales it, nearest-neighbour, to the app icons.

Dev-only, needs Pillow:  python tools/make_icons.py
"""
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
BEE = [  # facing right: stinger left, stripes, dark head with an eye, wings above
    '................',
    '................',
    '................',
    '......WW.WW.....',
    '.....WwWWwWW....',
    '.....WWWWWWW..A.',
    '......WWWWW..A..',
    '....YYDDYDDYKK..',
    '...YYYDDYDDYKKK.',
    '..SYYYDDYDDYKEK.',
    '...YYYDDYDDYKKK.',
    '....YYDDYDDYKK..',
    '.....K...K......',
    '................',
    '................',
    '................',
]
COLORS = {
    '.': (106, 63, 209, 255),   # tile: the shell's purple
    'W': (239, 233, 255, 255),  # wings: lilac white
    'w': (205, 190, 250, 255),  # wing vein
    'Y': (200, 240, 70, 255),   # body: the shell's lime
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


def main():
    src = bee()
    for name, size in [('icon-512.png', 512), ('icon-192.png', 192), ('icon-180.png', 180), ('favicon-32.png', 32)]:
        src.resize((size, size), Image.NEAREST).save(ROOT / 'icons' / name)
    src.resize((128, 128), Image.NEAREST).save(ROOT / 'docs' / 'bee.png')
    print('icons: 4, docs/bee.png')


if __name__ == '__main__':
    main()
