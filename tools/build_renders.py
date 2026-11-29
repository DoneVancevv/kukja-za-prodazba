"""Фаза 1: data/renders.json — секој рендер од главниот PDF (стр. 32-125) поврзан со просторија.

ВАЖНО: стр. 30 („Позиции на камери“) покажува САМО 6 надворешни камери (двор). За ентериерот
нема позиции на камера во проектот, па рендерите се врзуваат за ПРОСТОРИЈАТА (точката е на
ознаката на просторијата од основата), а правецот на гледање е null. Ништо не е измислено.

Класификацијата по просторија е направена со преглед на сликите; каде не е сигурно стои
"confidence": "low" и прашање во извештајот.
"""
import json, os
ROOT = os.path.join(os.path.dirname(__file__), '..')
house = json.load(open(os.path.join(ROOT, 'data', 'house.json'), encoding='utf-8'))
label = {}
for f in house['floors']:
    for r in f['rooms']:
        if r.get('label_xz'): label[r['id']] = (f['id'], r['label_xz'], f['floor_y'])

# (страници, просторија-id, категорија за галерија, време, сигурност, опис)
TABLE = [
    ([32, 33, 34, 35, 36, 37], 'prizemje-5', 'dneven', 'day', 'high', 'кујна со остров, мермер и даб'),
    ([43, 44], 'prizemje-5', 'dneven', 'evening', 'high', 'кујна, вечерно осветлување (иста камера како стр. 33 и 36)'),
    ([38], 'prizemje-4', 'dneven', 'day', 'high', 'трпезарија'),
    ([45], 'prizemje-4', 'dneven', 'evening', 'high', 'трпезарија, вечерно осветлување'),
    ([39, 40, 41, 42], 'prizemje-3', 'dneven', 'day', 'high', 'дневна соба со камин'),
    ([46, 47, 48], 'prizemje-3', 'dneven', 'evening', 'high', 'дневна соба, вечер'),
    ([49, 50, 51], 'prizemje-7', 'dneven', 'day', 'high', 'работна соба'),
    ([52], 'suteren-3', 'velnes_zabava', 'day', 'medium', 'помошна просторија (празна, бела; прозорец под плафон 245/90)'),
    ([53, 54, 55, 56, 57], 'suteren-4', 'velnes_zabava', 'day', 'high', 'соба за забава: бар, ТВ, билијард'),
    ([58, 59], 'suteren-4', 'velnes_zabava', 'evening', 'high', 'соба за забава, вечер'),
    ([92, 93], 'suteren-6', 'velnes_zabava', 'day', 'high', 'сауна и предпростор'),
    ([60, 61, 62, 63], 'kat-7', 'spalni', 'day', 'medium', 'детска соба 7 (кревет во ниша, работна маса); по исклучување од стр. 139'),
    ([64, 65, 66, 67], 'kat-8', 'spalni', 'day', 'high', 'детска соба 8, кревет на галерија (детал стр. 139 го покажува истиот кревет со мече)'),
    ([82, 83, 84, 85], 'kat-3', 'spalni', 'day', 'high', 'главна спална соба'),
    ([88, 89], 'kat-3', 'spalni', 'evening', 'high', 'главна спална соба, вечер'),
    ([79, 80, 81], 'kat-4', 'banji', 'day', 'high', 'просторија за када со камин (самостојна када)'),
    ([86, 87], 'kat-4', 'banji', 'evening', 'high', 'просторија за када, вечер'),
    ([90, 91], 'kat-5', 'spalni', 'day', 'high', 'гардеробер (walk-in)'),
    ([94], 'prizemje-6', 'dneven', 'day', 'medium', 'шпајз'),
    ([95, 96], 'kat-10', 'banji', 'day', 'medium', 'утилити (перална, сушара)'),
    ([105], 'suteren-5', 'banji', 'day', 'medium', 'бања со широк прозорец под плафон (одговара на 180/60, П=190 во сутерен)'),
    ([97, 98, 99, 100, 101, 102, 103, 104], None, 'banji', 'day', 'low', 'бањи во ист стил — не може сигурно да се одреди која (тоалет приземје / бања 6 / бања 9 на кат)'),
    ([72], 'prizemje-1', 'dneven', 'day', 'medium', 'влезен хол со влезна врата'),
    ([68, 69, 71, 77, 78], 'prizemje-1', 'dneven', 'day', 'low', 'ходник (најверојатно приземје: мермерен под, поглед кон дневна/скали)'),
    ([70, 76], 'prizemje-2', 'dneven', 'day', 'medium', 'скалишно јадро'),
    ([73, 74, 75], 'kat-1', 'spalni', 'day', 'low', 'ходник/подест на кат (претпоставка)'),
]

EXT_DAY = [(106, 'запад, од улица (челно)'), (107, 'северозапад, од улица'), (108, 'запад-југ, гаража одблизу'),
           (109, 'југоисток, од дворот'), (110, 'исток, кон дворот'), (111, 'североисток')]
EXT_NIGHT = [(112, 'запад, од улица (челно)'), (113, 'северозапад, од улица'), (114, 'запад-југ, гаража одблизу'),
             (115, 'југоисток, од дворот'), (116, 'исток, кон дворот'), (117, 'североисток')]

# 6-те камери од стр. 30, пресметани во метри (размер 24.054 pt/m)
CAMS = {
    'C1': {'xz': [-0.25, 0.20], 'arrows_xz': [[-1.26, 0.98], [-1.26, -0.68]], 'where': 'СИ агол на терасата со плочки (пред соба за забава)'},
    'C2': {'xz': [3.00, 13.10], 'arrows_xz': [[3.12, 14.40], [1.66, 13.36]], 'where': 'агол на гаражата кон улица'},
    'C3': {'xz': [3.41, 7.62], 'arrows_xz': [[4.75, 7.94], [3.36, 9.04]], 'where': 'влезен двор пред влезната врата'},
    'C4': {'xz': [14.53, 8.90], 'arrows_xz': [[15.51, 9.61], [13.80, 9.94]], 'where': 'ЈЗ агол на куќата, кон јужниот двор'},
    'C5': {'xz': [14.92, 4.44], 'arrows_xz': [[15.26, 3.21], [16.11, 5.02]], 'where': 'на терасата (ознака „на тераса“), до скалите кон перголата'},
    'C6': {'xz': [13.64, -0.15], 'arrows_xz': [[12.52, -0.75], [14.09, -1.33]], 'where': 'ЈИ агол на терасата со плочки'},
}
YARD = [
    (118, 'C1', 0, 'медиум', 'жардиниера со маслинка и тревник, северна страна'),
    (119, 'C6', 0, 'медиум', 'лаунж со огниште на терасата'),
    (120, 'C5', 0, 'медиум', 'пергола / летниковец со трпезарија'),
    (121, None, None, 'low', 'лаунж со огниште, поглед кон перголата'),
    (122, 'C6', 1, 'low', 'пергола / летниковец'),
    (123, 'C4', 1, 'low', 'скали во дворот со каскадни жива ограда'),
    (124, 'C4', 0, 'medium', 'јужен двор со палми, поглед одозгора'),
    (125, 'C2', 0, 'medium', 'влезна порта и патека (бр. на куќа видлив на рендерот)'),
]

out = {'_note': 'pdf_page = страница во „Проект - Јован Поп-Петров - Finalen 2025.pdf“. '
                'Ентериер: нема камери во проектот -> hotspot = ознака на просторијата, view_dir = null. '
                'Двор: камери од стр. 30 (C1-C6), поврзувањето рендер->стрелка е ПРЕДЛОГ (confidence).',
       'cameras_page30': CAMS, 'renders': []}
conf_map = {'медиум': 'medium'}
for pages, rid, cat, tod, conf, desc in TABLE:
    for p in pages:
        e = {'pdf_page': p, 'room_id': rid, 'gallery_category': cat, 'time_of_day': tod, 'confidence': conf, 'description': desc}
        if rid and rid in label:
            fl, xz, y = label[rid]
            e.update({'floor': fl, 'hotspot_xz': xz, 'hotspot_y': round(y + 1.2, 2), 'camera_xz': None, 'view_dir': None,
                      'position_source': 'ознака на просторијата (нема позиција на камера во проектот)'})
        else:
            e.update({'floor': None, 'hotspot_xz': None, 'camera_xz': None, 'view_dir': None, 'position_source': 'непознато — прашање до сопственикот'})
        out['renders'].append(e)
for lst, tod, cat in [(EXT_DAY, 'day', 'eksterier_den'), (EXT_NIGHT, 'night', 'eksterier_nok')]:
    for p, desc in lst:
        out['renders'].append({'pdf_page': p, 'room_id': 'exterior', 'gallery_category': cat, 'time_of_day': tod, 'confidence': 'medium',
                               'description': 'фасада, поглед: ' + desc, 'floor': None, 'hotspot_xz': None, 'camera_xz': None, 'view_dir': None,
                               'position_source': 'општ поглед на фасада; камерата не е обележана на стр. 30'})
for p, cam, arrow, conf, desc in YARD:
    e = {'pdf_page': p, 'room_id': 'yard', 'gallery_category': 'dvor', 'time_of_day': 'night', 'confidence': conf_map.get(conf, conf), 'description': desc, 'floor': 'site'}
    if cam:
        c = CAMS[cam]; tip = c['arrows_xz'][arrow]
        dx, dz = tip[0] - c['xz'][0], tip[1] - c['xz'][1]; L = (dx * dx + dz * dz) ** 0.5
        e.update({'camera_id': cam, 'camera_xz': c['xz'], 'hotspot_xz': c['xz'], 'view_dir': [round(dx / L, 3), round(dz / L, 3)],
                  'position_source': 'стр. 30, ' + c['where'] + ' (поврзувањето со стрелката е предлог)'})
    else:
        e.update({'camera_id': None, 'camera_xz': None, 'hotspot_xz': None, 'view_dir': None, 'position_source': 'не е сигурно која камера'})
    out['renders'].append(e)
out['renders'].sort(key=lambda r: r['pdf_page'])
assert sorted(r['pdf_page'] for r in out['renders']) == list(range(32, 126)), 'недостига страница'
out['other_sources'] = {
    'Проект верзија 5 (ФАСАДА И ДВОР).pdf': 'стр. 1-21 = истите надворешни рендери (2400x1600), стр. 20 е можеби дополнителен (жардиниера со палма кај влезот); стр. 22 = поглед одозгора на парцелата 11844x8375 (корисно како подлога за дворот)',
    'Јован визуелизација.pdf': '37 квадратни слики 1500x1500 — исечоци/варијанти на ентериерните рендери; дупликати ќе се отстранат во Фаза 2',
    'R1-R7.jpg': 'се проверуваат во Фаза 2',
    'predna realna.png, predna realna od daleko.png': 'реални фотографии на предната фасада',
}
json.dump(out, open(os.path.join(ROOT, 'data', 'renders.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
from collections import Counter
print('рендери:', len(out['renders']), Counter(r['gallery_category'] for r in out['renders']))
print('без просторија/позиција:', [r['pdf_page'] for r in out['renders'] if not r.get('hotspot_xz')])
print('ниска сигурност:', [r['pdf_page'] for r in out['renders'] if r['confidence'] == 'low'])
