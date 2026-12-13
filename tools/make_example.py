"""Builds packages/example/assets/sample.pdf with text at known positions
(used to check the pdf rect round trip). Re-run only if the sample is lost."""
import pathlib

import pymupdf

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'packages/example/assets/sample.pdf'
FONTS = ['C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
         '/Library/Fonts/Arial Unicode.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf']
FONT = next((f for f in FONTS if pathlib.Path(f).is_file()), None)
if not FONT:
    raise SystemExit('нужен TTF-шрифт с кириллицей: впишите путь в FONTS')

doc = pymupdf.open()
page = doc.new_page(width=595, height=842)  # A4
page.insert_font(fontname='ar', fontfile=FONT)
W, H = 595, 842


def put(x, y, text, size=13):
    page.insert_text((x, y), text, fontname='ar', fontsize=size)


put(50, 60, 'Сборник задач (пример для оболочки)', 16)
# task 7 — inside fractions [0.1, 0.2, 0.9, 0.4]
page.draw_rect(pymupdf.Rect(0.1 * W, 0.2 * H, 0.9 * W, 0.4 * H), color=(0.2, 0.2, 0.2), width=0.8)
put(0.12 * W, 0.2 * H + 28, 'Задача 7.', 14)
put(0.12 * W, 0.2 * H + 56, 'Найдите значение выражения  (2⁵ · 3²) / 6³.')
put(0.12 * W, 0.2 * H + 84, 'Ответ запишите несократимой дробью.')
put(0.12 * W, 0.2 * H + 130, 'Запишите решение по шагам.', 11)
# task 8 — inside fractions [0.1, 0.5, 0.9, 0.7]
page.draw_rect(pymupdf.Rect(0.1 * W, 0.5 * H, 0.9 * W, 0.7 * H), color=(0.2, 0.2, 0.2), width=0.8)
put(0.12 * W, 0.5 * H + 28, 'Задача 8.', 14)
put(0.12 * W, 0.5 * H + 56, 'Решите неравенство  x² − 5x + 6 < 0.')
OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print("ok", OUT.name)
