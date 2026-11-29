"""Фаза 2: ги претвора сите слики во WebP и прави data/images.json.

Влез:  work/raw/  (извадено со tools/extract_images_raw.py — оригинални бајти, без менување)
       data/renders.json (од tools/build_renders.py — која страница е која просторија)
Излез: public/images/renders/<име>.webp          — најдолга страна до 1920px, цел < 350 KB
       public/images/renders/thumbs/<име>.webp   — 600px
       public/images/plan/situacija.webp         — ситуација на парцелата (2400px)
       work/arhiva/                              — постари верзии (не се на сајтот додека не се одлучи)
       data/images.json                          — список на сите слики + од каде дошле
       data/renders.json                         — се дополнува со полињата image / thumb

Правила:
- Никогаш не се зголемува слика (1800px квадрат останува 1800px).
- Ако WebP е над 350 KB, квалитетот се намалува по 4 (од 80 до најниско 60).
- Дупликати (утврдени со tools/find_duplicates.py + tools/dup_verify.py и рачен преглед)
  се наведени подолу во DUPLICATES / OLDER со причина.
"""
import json, os, io
from collections import defaultdict
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..')
RAW = os.path.join(ROOT, 'work', 'raw')
OUT = os.path.join(ROOT, 'public', 'images', 'renders')
THUMB = os.path.join(OUT, 'thumbs')
ARCH = os.path.join(ROOT, 'work', 'arhiva')
for d in (OUT, THUMB, ARCH, os.path.join(ROOT, 'public', 'images', 'plan')):
    os.makedirs(d, exist_ok=True)
MAX_KB = 350
MAIN_PDF = 'Проект - Јован Поп-Петров - Finalen 2025.pdf'
V5_PDF = 'Проект верзија 5 (ФАСАДА И ДВОР).pdf'
VIZ_PDF = 'Јован визуелизација.pdf'

# --- име на датотека по просторија (латиница, за URL) ---
SLUG = {
    'prizemje-5': 'kujna', 'prizemje-4': 'trpezarija', 'prizemje-3': 'dnevna', 'prizemje-7': 'rabotna-soba',
    'prizemje-6': 'shpajz', 'prizemje-2': 'skali', 'suteren-3': 'pomoshna-prostorija',
    'suteren-4': 'soba-za-zabava', 'suteren-5': 'banja-suteren', 'suteren-6': 'sauna',
    'kat-3': 'spalna', 'kat-4': 'soba-so-kada', 'kat-5': 'garderober', 'kat-7': 'detska-1',
    'kat-8': 'detska-2', 'kat-10': 'utiliti', 'kat-1': 'hodnik-kat',
}

# Стр. 47 е пиксел-идентична со стр. 46 (разлика 0.0) -> не се прикажува двапати.
DUPLICATES = {47: 46}

# Постари верзии (датуми од метаподатоците на PDF-овите):
#   главен PDF изменет 2025-10-01 = финален; „ФАСАДА И ДВОР“ = 2023-03-27; „визуелизација“ = 2024-01-17.
# v5 стр. 1-16, 18, 19, 21 = истите погледи како главен PDF стр. 106-125 (постара верзија, исто или речиси исто).
V5_SAME = {1: 106, 2: 107, 3: 108, 4: 109, 5: 110, 6: 111, 7: 112, 8: 113, 9: 114, 10: 115, 11: 116, 12: 117,
           13: 118, 14: 119, 15: 120, 16: 121, 18: 123, 19: 124, 21: 125}
# viz стр. 29-37 = пиксел-идентични со главен PDF стр. 102, 101, 100, 99, 98, 97, 105, 104, 103.
VIZ_SAME = {29: 102, 30: 101, 31: 100, 32: 99, 33: 98, 34: 97, 35: 105, 36: 104, 37: 103}


def save_webp(im, path, max_side, q0=80, qmin=60, limit_kb=MAX_KB):
    """Намалува (никогаш не зголемува) и зачувува WebP под limit_kb ако е можно."""
    im = im.convert('RGB')
    if max(im.size) > max_side:
        k = max_side / max(im.size)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    q = q0
    while True:
        buf = io.BytesIO(); im.save(buf, 'WEBP', quality=q, method=6)
        if buf.tell() <= limit_kb * 1024 or q <= qmin: break
        q -= 4
    open(path, 'wb').write(buf.getvalue())
    return {'w': im.width, 'h': im.height, 'kb': round(buf.tell() / 1024), 'q': q}


def export(raw_name, base, folder=OUT, thumbs=True):
    im = Image.open(os.path.join(RAW, raw_name))
    big = save_webp(im, os.path.join(folder, base + '.webp'), 1920)
    rec = {'file': os.path.relpath(os.path.join(folder, base + '.webp'), ROOT).replace('\\', '/'), **big}
    if thumbs:
        t = save_webp(im, os.path.join(THUMB, base + '.webp'), 600, q0=75, limit_kb=60)
        rec['thumb'] = os.path.relpath(os.path.join(THUMB, base + '.webp'), ROOT).replace('\\', '/')
        rec['thumb_kb'] = t['kb']
    return rec


renders = json.load(open(os.path.join(ROOT, 'data', 'renders.json'), encoding='utf-8'))
counter = defaultdict(int)
images, by_page = [], {}

# 1) главен PDF — финалните рендери
for r in renders['renders']:
    p = r['pdf_page']
    if p in DUPLICATES:
        continue
    if r['room_id'] == 'exterior':
        slug = 'fasada-den' if r['time_of_day'] == 'day' else 'fasada-nok'
    elif r['room_id'] == 'yard':
        slug = 'dvor-nok'
    elif r['room_id'] is None:
        slug = 'banja'                      # која бања — непознато (прашање до сопственикот)
    elif r['room_id'] == 'prizemje-1':
        slug = 'vlezen-hol' if p == 72 else 'hodnik'
    else:
        slug = SLUG[r['room_id']]
    if r['time_of_day'] == 'evening':
        slug += '-vecer'
    counter[slug] += 1
    base = f'{slug}-{counter[slug]:02d}'
    rec = export(f'main-p{p:03d}.jpeg', base)
    rec.update({'id': base, 'source': {'pdf': MAIN_PDF, 'page': p}, 'gallery_category': r['gallery_category'],
                'room_id': r['room_id'], 'time_of_day': r['time_of_day'], 'in_gallery': True,
                'description': r['description']})
    images.append(rec); by_page[p] = rec
for r in renders['renders']:
    src = by_page.get(DUPLICATES.get(r['pdf_page'], r['pdf_page']))
    r['image'], r['thumb'] = src['file'], src['thumb']
    if r['pdf_page'] in DUPLICATES:
        r['duplicate_of_page'] = DUPLICATES[r['pdf_page']]

# 2) R1-R7 (3000x1688, зајдисонце) — нови погледи, нема ги во PDF-овите
for n in range(1, 8):
    ext = n <= 3
    slug = 'fasada-zajdisonce' if ext else 'dvor-zajdisonce'
    counter[slug] += 1
    base = f'{slug}-{counter[slug]:02d}'
    rec = export(f'file-R{n}.jpg', base)
    rec.update({'id': base, 'source': {'file': f'R{n}.jpg'}, 'gallery_category': 'eksterier_den' if ext else 'dvor',
                'room_id': 'exterior' if ext else 'yard', 'time_of_day': 'sunset', 'in_gallery': True,
                'description': 'фасада, зајдисонце' if ext else 'двор, зајдисонце'})
    images.append(rec)

# 3) „реални“ фотографии на предната фасада
for fn, base in [('file-predna_realna.png', 'fasada-foto-01'), ('file-predna_realna_od_daleko.png', 'fasada-foto-02')]:
    rec = export(fn, base)
    rec.update({'id': base, 'source': {'file': fn[5:].replace('_', ' ')}, 'gallery_category': 'realni_fotografii',
                'room_id': 'exterior', 'time_of_day': 'day', 'in_gallery': False,
                'description': 'предна фасада — опишана како реална фотографија',
                'note': 'чека потврда од сопственикот (1536x1024 е невообичаена резолуција за фотоапарат)'})
    images.append(rec)

# 4) ситуација на парцелата (v5 стр. 22, 11844x8375) — подлога за дворот / основи
Image.MAX_IMAGE_PIXELS = None
sit = save_webp(Image.open(os.path.join(RAW, 'v5-p022.jpeg')), os.path.join(ROOT, 'public', 'images', 'plan', 'situacija.webp'), 2400, limit_kb=600)
images.append({'id': 'situacija', 'file': 'public/images/plan/situacija.webp', **sit, 'source': {'pdf': V5_PDF, 'page': 22},
               'gallery_category': None, 'in_gallery': False, 'description': 'поглед одозгора на парцелата'})

# 5) постари верзии: само евиденција; уникатните се конвертираат во work/arhiva/ за преглед
older = []
for pg, main_p in V5_SAME.items():
    older.append({'source': {'pdf': V5_PDF, 'page': pg}, 'status': 'постара верзија на ист поглед', 'same_view_as_main_page': main_p})
for pg, main_p in VIZ_SAME.items():
    older.append({'source': {'pdf': VIZ_PDF, 'page': pg}, 'status': 'идентична (дупликат)', 'same_view_as_main_page': main_p})
for pg in (17, 20):
    rec = export(f'v5-p{pg:03d}.jpeg', f'v5-p{pg:03d}', ARCH, thumbs=False)
    older.append({'source': {'pdf': V5_PDF, 'page': pg}, 'status': 'постара верзија (2023), поглед што го нема во финалниот PDF', 'file': rec['file']})
for pg in range(1, 29):
    rec = export(f'viz-p{pg:03d}.jpeg', f'viz-p{pg:03d}', ARCH, thumbs=False)
    older.append({'source': {'pdf': VIZ_PDF, 'page': pg}, 'status': 'постара верзија (2024-01), квадратен кадар; дизајнот може да се разликува од финалниот', 'file': rec['file']})

out = {'_note': 'Сите слики за сајтот. Се генерира со tools/build_images.py — не менувај рачно. '
                'in_gallery=false = чека одлука од сопственикот.',
       'max_kb': MAX_KB, 'construction_photos': None,
       'construction_photos_note': '[ПОПОЛНИ: фотографии од градбата 2022-2026 — ги нема во materijali/]',
       'images': images, 'older_versions_not_on_site': older}
json.dump(out, open(os.path.join(ROOT, 'data', 'images.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(renders, open(os.path.join(ROOT, 'data', 'renders.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

site = [i for i in images if i['file'].startswith('public/images/renders')]
print('на сајтот:', len(site), '| во галерија:', sum(i['in_gallery'] for i in images))
print('најголема:', max(i['kb'] for i in site), 'KB; над', MAX_KB, ':', [i['id'] for i in site if i['kb'] > MAX_KB])
print('вкупно MB (големи + thumbs):', round(sum(i['kb'] + i.get('thumb_kb', 0) for i in site) / 1024, 1))
print('по категорија:', dict(sorted(defaultdict(int, {c: sum(1 for i in site if i['gallery_category'] == c) for c in {i['gallery_category'] for i in site}}).items())))
