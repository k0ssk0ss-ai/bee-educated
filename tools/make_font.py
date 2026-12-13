"""Build vendor/fonts/ShellPixel.ttf from Pixelify Sans (SIL OFL 1.1).

Changes: static weight 500; glyphs E, Cyrillic Е, 2 and 5 redrawn on the font's
5x7 pixel grid (the originals read as «Є», «Z» and «S»); family renamed, as the OFL
asks for modified versions. Needs fontTools (dev only): python tools/make_font.py
"""
import pathlib
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'vendor/fonts/PixelifySans.ttf', ROOT / 'vendor/fonts/ShellPixel.ttf'
NAME = 'Shell Pixel'

E = ['#####',
     '#....',
     '#....',
     '###..',  # middle bar as long as the original's
     '#....',
     '#....',
     '#####']
FIVE = ['#####',
        '#....',
        '####.',
        '....#',
        '....#',
        '#...#',
        '.###.']
TWO = ['.###.',
       '#...#',
       '....#',
       '...#.',
       '..#..',
       '.#...',
       '#####']
GLYPHS = {'E': E, 'uni0415': E, 'five': FIVE, 'two': TWO}


def grid(glyf):
    """Pixel cells as the original draws them at wght 500: cells are wider than
    their pitch, so neighbours overlap (stems 110 units wide on a 90-unit pitch,
    rows 113 tall on an 88.5 pitch). Measured on «8»: x 60/150/169/420/439/530,
    y -11/76/100/255/278/343/366/520/543/633."""
    ref = glyf['eight']
    ref.recalcBounds(glyf)
    w = glyf['H'].getCoordinates(glyf)[0]
    cell_w = sorted({x for x, _ in w})[1] - ref.xMin  # left stem of «H»
    cell_h = 113
    px = (ref.xMax - ref.xMin - cell_w) / 4
    py = (ref.yMax - ref.yMin - cell_h) / 6
    return lambda r, c: (ref.xMin + px * c, ref.yMax - py * r - cell_h, ref.xMin + px * c + cell_w, ref.yMax - py * r)


def draw(rows, cell):
    pen = TTGlyphPen(None)
    for r, row in enumerate(rows):
        c = 0
        while c < 5:  # one rectangle per horizontal run; overlapping cells merge on fill
            if row[c] != '#':
                c += 1
                continue
            end = c
            while end < 5 and row[end] == '#':
                end += 1
            x0, y0, _, y1 = cell(r, c)
            x1 = cell(r, end - 1)[2]
            x0, y0, x1, y1 = (round(v) for v in (x0, y0, x1, y1))
            pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
            c = end
    return pen.glyph()


def main():
    f = instancer.instantiateVariableFont(TTFont(SRC), {'wght': 500})
    glyf = f['glyf']
    cell = grid(glyf)
    for name, rows in GLYPHS.items():
        glyf[name] = draw(rows, cell)
    for rec in f['name'].names:
        if rec.nameID in (1, 4, 16, 18):
            rec.string = NAME
        elif rec.nameID == 6:
            rec.string = NAME.replace(' ', '') + '-Medium'
        elif rec.nameID == 3:
            rec.string = NAME + ' (modified Pixelify Sans)'
    f.save(OUT)
    print(OUT.name, OUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
