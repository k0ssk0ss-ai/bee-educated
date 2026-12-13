# Сторонние библиотеки (лежат в `vendor/`, без изменений)

| Библиотека | Версия | Лицензия | Файл лицензии |
|---|---|---|---|
| KaTeX — отрисовка формул | 0.19.1 | MIT | `vendor/katex/LICENSE` |
| MathLive — поле ввода формул | 0.111.4 | MIT | `vendor/mathlive/LICENSE.txt` |
| PDF.js (pdfjs-dist) — показ PDF | 6.5.438 | Apache-2.0 | `vendor/pdfjs/LICENSE` |
| marked — markdown | 18.4.1 | MIT | заголовок `vendor/marked.esm.js` |
| Pixelify Sans — пиксельный шрифт для букв и цифр ответов. В оболочке — изменённая копия `ShellPixel.ttf` (вес 500, перерисованы «E», «Е», «2», «5»; переименована по требованию OFL), собирается `tools/make_font.py` | 2021 (Google Fonts) | SIL OFL 1.1 | `vendor/fonts/OFL.txt` |
| JSZip — архив для ИИ | 3.10.2 | MIT или GPLv3 (на выбор; здесь — MIT) | заголовок `vendor/jszip.min.js` |

Взяты из npm (`npm i katex mathlive pdfjs-dist marked jszip`), скопированы только
нужные файлы `dist/` и шрифты. Обновить: поставить новые версии в отдельной папке
и заменить файлы с теми же именами.
