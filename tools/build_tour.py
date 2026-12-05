"""Податоци за турата од рендерите -> data/tour.json

ЕКСТЕРИЕР: надворешните рендери подредени околу куќата (за „вртење“ на почетната страница).
  Правецот (bearing, 0 = север, 90 = исток) е ПРОЦЕНКА од тоа што се гледа на рендерот
  (гаража = северозапад, влез и улица = запад, балкони и двор = исток). Во проектот нема
  позиции за овие камери, а на основите нема стрелка за север.
ЕНТЕРИЕР: секоја просторија со своите рендери (од data/images.json) и врски до соседните
  простории. Врските се преземени од вратите на основите (проверено со патеките во 3D, nav.js);
  простории без рендер (ходник во сутерен, тоалет, гаража, тераси) се прескокнати, па нивните
  соседи се поврзани меѓусебно.
"""
import json, os
ROOT = os.path.join(os.path.dirname(__file__), '..')
H = json.load(open(os.path.join(ROOT, 'data', 'house.json'), encoding='utf-8'))
IM = json.load(open(os.path.join(ROOT, 'data', 'images.json'), encoding='utf-8'))
img = {i['id']: i for i in IM['images']}
url = lambda i: '/' + img[i]['file'].replace('public/', '')

EXTERIOR = [
    # редослед = вртење околу куќата (контра на стрелките на часовникот гледано одозгора)
    {'id': 'zapad', 'label': 'Влез од улица', 'bearing': 270, 'day': 'fasada-den-01', 'sunset': 'fasada-zajdisonce-01', 'night': 'fasada-nok-01',
     'entrance': {'x': 0.47, 'y': 0.70, 'why': 'влезната врата на рендерот (иста позиција на сите три верзии)'}},
    {'id': 'jugozapad', 'label': 'Југозапад', 'bearing': 225, 'day': 'fasada-den-02', 'sunset': 'fasada-zajdisonce-02', 'night': 'fasada-nok-02'},
    {'id': 'jugoistok', 'label': 'Југоисток, од дворот', 'bearing': 135, 'day': 'fasada-den-04', 'night': 'fasada-nok-04'},
    {'id': 'istok', 'label': 'Исток, од дворот', 'bearing': 90, 'day': 'fasada-den-05', 'night': 'fasada-nok-05'},
    {'id': 'severoistok', 'label': 'Североисток', 'bearing': 45, 'day': 'fasada-den-06', 'night': 'fasada-nok-06'},
    {'id': 'severozapad', 'label': 'Северозапад, кон гаражата', 'bearing': 300, 'day': 'fasada-den-03', 'sunset': 'fasada-zajdisonce-03', 'night': 'fasada-nok-03'},
]

ROOM_IMAGES = {}
for i in IM['images']:
    if 'renders' not in i['file'] or i['room_id'] in (None, 'exterior', 'yard'): continue
    ROOM_IMAGES.setdefault(i['room_id'], []).append(i)
# влезниот хол прв (рендерот со влезната врата)
ROOM_IMAGES['prizemje-1'].sort(key=lambda i: (i['id'] != 'vlezen-hol-01', i['id']))

LINKS = {
    'prizemje-1': ['prizemje-3', 'prizemje-4', 'prizemje-5', 'prizemje-7', 'prizemje-2'],
    'prizemje-2': ['prizemje-1', 'kat-1', 'suteren-4'],
    'prizemje-3': ['prizemje-1', 'prizemje-4', 'prizemje-5'],
    'prizemje-4': ['prizemje-3', 'prizemje-5', 'prizemje-1'],
    'prizemje-5': ['prizemje-4', 'prizemje-3', 'prizemje-6', 'prizemje-1'],
    'prizemje-6': ['prizemje-5'],
    'prizemje-7': ['prizemje-1'],
    # сутерен: ходникот (без рендер) ги поврзува сите
    'suteren-4': ['suteren-6', 'suteren-5', 'suteren-3', 'prizemje-2'],
    'suteren-6': ['suteren-4', 'suteren-5', 'suteren-3', 'prizemje-2'],
    'suteren-5': ['suteren-4', 'suteren-6', 'suteren-3', 'prizemje-2'],
    'suteren-3': ['suteren-4', 'suteren-6', 'suteren-5', 'prizemje-2'],
    'kat-1': ['kat-3', 'kat-7', 'kat-8', 'kat-10', 'banji', 'prizemje-2'],
    'kat-3': ['kat-1', 'kat-5', 'kat-4'],
    'kat-4': ['kat-3'],
    'kat-5': ['kat-3'],
    'kat-7': ['kat-1'],
    'kat-8': ['kat-1'],
    'kat-10': ['kat-1'],
    'banji': ['kat-1'],
}

# 360° панорами (AI визуелизации од Higgsfield, tools/build_pano.py). coverage = хоризонтални степени,
# start = каде на сликата (0 = лев раб, 1 = десен) гледа камерата на почетокот.
PANOS = {
    'prizemje-1': {'src': '/images/360/vlezen-hol.jpg', 'coverage': 360, 'start': 0.44, 'ai': True},
    'prizemje-5': {'src': '/images/360/kujna.jpg', 'coverage': 360, 'ai': True},
    'prizemje-3': {'src': '/images/360/dnevna.jpg', 'coverage': 360, 'start': 0.25, 'ai': True},
    'prizemje-4': {'src': '/images/360/trpezarija.jpg', 'coverage': 360, 'ai': True},
    'prizemje-7': {'src': '/images/360/rabotna-soba.jpg', 'coverage': 360, 'ai': True},
}

rooms = {f['id']: {r['id']: (r, f) for r in f['rooms']} for f in H['floors']}
flat = {rid: v for fl in rooms.values() for rid, v in fl.items()}
out_rooms = {}
for rid, links in LINKS.items():
    if rid == 'banji':
        ims = [img[f'banja-{k:02d}'] for k in range(1, 9)]
        out_rooms[rid] = {'name': 'Бањи', 'area_m2': None, 'floor': None, 'note': 'Рендерите 97-104 се бањи во ист стил; во проектот не е означено која е која (тоалет на приземје, бања 6 и бања 9 на катот).',
                          'day': [url(i['id']) for i in ims], 'evening': [], 'links': links}
        continue
    r, f = flat[rid]
    ims = ROOM_IMAGES[rid]
    out_rooms[rid] = {'name': r['name'], 'area_m2': r['area_m2'], 'floor': f['id'], 'floor_name': f['name'],
                      'day': [url(i['id']) for i in ims if i['time_of_day'] == 'day'],
                      'evening': [url(i['id']) for i in ims if i['time_of_day'] == 'evening'],
                      'links': links}
    if rid in PANOS: out_rooms[rid]['pano'] = PANOS[rid]
    if rid == 'prizemje-2': out_rooms[rid]['name'] = 'Скали'
    if rid == 'prizemje-1': out_rooms[rid]['name'] = 'Влезен хол'
    if rid == 'kat-1': out_rooms[rid]['name'] = 'Ходник на катот'
for rid, v in out_rooms.items():
    for l in v['links']: assert l in out_rooms, (rid, l)
    assert v['day'], rid

ext = []
for e in EXTERIOR:
    o = {k: v for k, v in e.items() if k not in ('day', 'sunset', 'night')}
    for t in ('day', 'sunset', 'night'):
        o[t] = url(e[t]) if t in e else None
    ext.append(o)
yard = {'night': [url(i['id']) for i in IM['images'] if i['id'].startswith('dvor-nok')],
        'sunset': [url(i['id']) for i in IM['images'] if i['id'].startswith('dvor-zajdisonce')]}

json.dump({'_note': 'Генерирано со tools/build_tour.py. Правците (bearing) на надворешните погледи се ПРОЦЕНКА од рендерите.',
           'start_room': 'prizemje-1', 'exterior': ext, 'yard': yard, 'rooms': out_rooms},
          open(os.path.join(ROOT, 'data', 'tour.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('простории:', len(out_rooms), '| рендери внатре:', sum(len(v['day']) + len(v['evening']) for v in out_rooms.values()))
