"""Фаза 2, чекор 1: ги вади вградените слики од PDF-овите во ОРИГИНАЛНА резолуција
(бајтите на JPEG-от се копираат без повторно компресирање) во work/raw/.
Оригиналните датотеки во materijali/ не се менуваат."""
import fitz, os, json, shutil, glob
from PIL import Image
ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'work', 'raw'); os.makedirs(OUT, exist_ok=True)
M = os.path.join(ROOT, 'materijali')
SRC = [('main', 'Проект - Јован Поп-Петров - Finalen 2025.pdf', range(31, 127)),
       ('v5', 'Проект верзија 5 (ФАСАДА И ДВОР).pdf', None),
       ('viz', 'Јован визуелизација.pdf', None)]
inv = []
for key, fn, pages in SRC:
    d = fitz.open(os.path.join(M, fn))
    for pno in (pages or range(1, d.page_count + 1)):
        imgs = d[pno - 1].get_images(full=True)
        if not imgs:
            inv.append({'src': key, 'page': pno, 'file': None, 'note': 'нема слика (разделна страница)'}); continue
        x = max(imgs, key=lambda i: i[2] * i[3])
        e = d.extract_image(x[0])
        name = f'{key}-p{pno:03d}.{e["ext"]}'
        open(os.path.join(OUT, name), 'wb').write(e['image'])
        inv.append({'src': key, 'page': pno, 'file': name, 'w': e['width'], 'h': e['height'], 'n_images': len(imgs)})
for f in sorted(glob.glob(os.path.join(M, '*.jpg')) + glob.glob(os.path.join(M, '*.png'))):
    b = os.path.basename(f); name = 'file-' + b.replace(' ', '_')
    shutil.copy2(f, os.path.join(OUT, name))
    w, h = Image.open(f).size
    inv.append({'src': 'file', 'page': None, 'file': name, 'orig': b, 'w': w, 'h': h})
json.dump(inv, open(os.path.join(ROOT, 'work', 'raw_inventory.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
from collections import Counter
print(len(inv), Counter((i['src'], (i.get('w'), i.get('h'))) for i in inv))
