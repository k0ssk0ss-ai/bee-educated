"""Help an AI pick coordinates on a page or a picture without guessing.

1. Find the figure on the page (coarse 10x10 grid, cells A0..J9):
     python tools/pdf_grid.py book.pdf 37                -> book.p37.grid.png
2. Crop it; the crop gets a fine 20x20 grid in fractions of the CROP — the units pins/covers use:
     python tools/pdf_grid.py book.pdf 37 --cells C3:H6  -> prints "rect", writes book.p37.C3-H6.png
     python tools/pdf_grid.py book.pdf 37 --rect 0.12,0.3,0.85,0.62   (same, exact rect)
   Works for png/jpg/svg too (page 1).
3. Check the block as the student will see it — pins and covers drawn over the fragment and the grid:
     python tools/pdf_grid.py --preview packages/<id> <page-id>:<block-number from 1 | block id>
   -> results/preview/<test-id>.<page>.<n>.png  Look at it, fix coordinates, run again.

All coordinates: fractions of the shown fragment's width and height, origin top-left.
"""
import argparse
import io
import json
import pathlib
import sys

import pymupdf
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
COLS = 'ABCDEFGHIJ'
RED, INK, LIME = (215, 50, 25), (35, 25, 58), (200, 240, 80)


def parse_cells(spec):
    a, b = spec.upper().split(':')
    c0, r0, c1, r1 = COLS.index(a[0]), int(a[1:]), COLS.index(b[0]), int(b[1:])
    x0, x1 = sorted((c0, c1))
    y0, y1 = sorted((r0, r1))
    return [x0 / 10, y0 / 10, (x1 + 1) / 10, (y1 + 1) / 10]


def font(size):
    for f in ('arial.ttf', 'DejaVuSans.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default(size)


def render(path, page=1, rect=(0, 0, 1, 1), width=1200):
    """Fragment of a pdf page / picture as a PIL image about `width` px wide."""
    doc = pymupdf.open(path)
    p = doc[page - 1]
    W, H = p.rect.width, p.rect.height
    clip = pymupdf.Rect(rect[0] * W, rect[1] * H, rect[2] * W, rect[3] * H)
    zoom = min(width / clip.width, 12)
    pix = p.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip, alpha=False)
    return Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')


def fine_grid(img, n=20):
    """Faint lines every 1/n, labelled every 0.1 on the top and left edges."""
    g = ImageDraw.Draw(img, 'RGBA')
    w, h, f = img.width, img.height, font(max(11, img.width // 90))
    for i in range(1, n):
        major = i % (n // 10) == 0
        col = (*RED, 150 if major else 60)
        g.line([(w * i / n, 0), (w * i / n, h)], fill=col, width=1)
        g.line([(0, h * i / n), (w, h * i / n)], fill=col, width=1)
        if major:
            t = f'{i / n:.1f}'
            g.text((w * i / n + 2, 1), t, fill=RED, font=f)
            g.text((2, h * i / n + 1), t, fill=RED, font=f)
    return img


def overlays(img, b):
    """Pins and covers the way the shell shows them (box = hatched, blur = blurred)."""
    w, h = img.size
    f = font(max(14, w // 50))
    for i, c in enumerate(b.get('covers', [])):
        x0, y0, x1, y1 = (int(c['rect'][0] * w), int(c['rect'][1] * h), int(c['rect'][2] * w), int(c['rect'][3] * h))
        part = img.crop((x0, y0, x1, y1))
        if c.get('style') == 'blur':
            part = part.filter(ImageFilter.GaussianBlur(max(4, (y1 - y0) // 4)))
        else:
            part = Image.new('RGB', part.size, (236, 232, 246))
            d = ImageDraw.Draw(part)
            for k in range(-part.height, part.width, 8):
                d.line([(k, part.height), (k + part.height, 0)], fill=(205, 196, 230), width=2)
        img.paste(part, (x0, y0))
        g = ImageDraw.Draw(img)
        g.rectangle([x0, y0, x1, y1], outline=(107, 79, 187), width=2)
        g.text((x0 + 4, y0 + 2), str(c.get('label', '?ABCDEFGH'[i + 1])), fill=INK, font=f)
    g = ImageDraw.Draw(img)
    s = max(12, w // 45)
    for i, p in enumerate(b.get('pins', [])):
        x, y = p['x'] * w, p['y'] * h
        g.rectangle([x - s, y - s, x + s, y + s], fill=LIME, outline=INK, width=2)
        g.text((x, y), str(p.get('label', i + 1)), fill=INK, font=f, anchor='mm')
    return img


def find_block(test, where):
    pid, _, n = where.partition(':')
    page = next((p for p in test['pages'] if p['id'] == pid), None)
    if not page:
        sys.exit(f'нет страницы {pid}; есть: {", ".join(p["id"] for p in test["pages"])}')
    blocks = page['blocks']
    if n.isdigit():
        return blocks[int(n) - 1], f'{pid}.{n}'
    b = next((b for b in blocks if b.get('id') == n), None)
    if not b:
        sys.exit(f'нет блока {n} на {pid}; укажите номер блока с 1')
    return b, f'{pid}.{n}'


def preview(pkg, where):
    pkg = pathlib.Path(pkg)
    test = json.loads((pkg / 'test.json').read_text(encoding='utf-8'))
    b, tag = find_block(test, where)
    src = b.get('bg', {}) if b['type'] == 'draw' else b
    if src.get('file'):
        img = render(pkg / src['file'], src.get('page', 1), src.get('rect', [0, 0, 1, 1]))
    elif src.get('src'):
        img = render(pkg / src['src'])
    else:
        sys.exit('у блока нет картинки или pdf')
    out = ROOT / 'results/preview' / f'{test["id"]}.{tag}.png'
    out.parent.mkdir(parents=True, exist_ok=True)
    overlays(fine_grid(img), b).save(out)
    print(f'предпросмотр: {out}')
    print(f'точек: {len(b.get("pins", []))}, закрытых зон: {len(b.get("covers", []))}; сетка — доли фрагмента, шаг 0.05')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pdf', nargs='?')
    ap.add_argument('page', nargs='?', type=int, default=1, help='номер страницы с 1')
    ap.add_argument('--cells')
    ap.add_argument('--rect', help='x0,y0,x1,y1 — доли страницы')
    ap.add_argument('--preview', nargs=2, metavar=('PKG', 'PAGE:BLOCK'))
    ap.add_argument('--dpi', type=int, default=110)
    a = ap.parse_args()
    if a.preview:
        return preview(*a.preview)
    if not a.pdf:
        ap.error('нужен файл или --preview')
    src = pathlib.Path(a.pdf)
    stem = src.with_suffix('')
    if a.cells or a.rect:
        rect = parse_cells(a.cells) if a.cells else [float(v) for v in a.rect.split(',')]
        name = a.cells.replace(':', '-') if a.cells else 'crop'
        out = pathlib.Path(f'{stem}.p{a.page}.{name}.png')
        fine_grid(render(src, a.page, rect)).save(out)
        print(f'"page": {a.page}, "rect": [{", ".join(f"{v:g}" for v in rect)}]')
        print(f'фрагмент с сеткой 20×20 (доли фрагмента — в них задаются pins и covers): {out}')
        return
    doc = pymupdf.open(src)
    page = doc[a.page - 1]
    W, H = page.rect.width, page.rect.height
    shape = page.new_shape()
    for i in range(1, 10):
        shape.draw_line((W * i / 10, 0), (W * i / 10, H))
        shape.draw_line((0, H * i / 10), (W, H * i / 10))
    shape.finish(color=(0.85, 0.2, 0.1), width=0.6, dashes='[3 2] 0')
    shape.commit()
    for c in range(10):
        for r in range(10):
            page.insert_text((W * c / 10 + 2, H * r / 10 + 9), f'{COLS[c]}{r}', fontsize=7, color=(0.85, 0.2, 0.1))
    out = pathlib.Path(f'{stem}.p{a.page}.grid.png')
    page.get_pixmap(dpi=a.dpi).save(out)
    print(f'сетка: {out}  (клетки A0..J9; дальше --cells B2:H4)')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
