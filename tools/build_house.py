"""Фаза 1: го гради data/house.json и data/renders.json од векторските цртежи во PDF-от.

Користење:
    python -P tools/build_house.py "materijali/Проект - Јован Поп-Петров - Finalen 2025.pdf"

Координатен систем (сите вредности во метри):
    x  = десно на основата  = кон ЈУГ
    z  = долу на основата   = кон ЗАПАД (улица, РЛ)
    y  = висина, 0.00 = готов под на приземје (котата ±0.00 од стр. 5)
    почеток (0, 0) = надворешен агол на столбот на оските 1/A (сутерен, стр. 4)
Размер на основите: 0.42896 pt/cm (котата 1340 cm = 574.8 pt на стр. 4).
Размер на ситуацијата (стр. 22, 30): 24.054 pt/m (столбовите 1/A и 4/A).
"""
import sys, json, re, os
import numpy as np, cv2, fitz
sys.path.insert(0, os.path.dirname(__file__))
from extract_walls import floor_mask, S, X0, Y0, RES
from extract_rooms import door_barriers, room_labels
import extract_openings as EO

PDF = sys.argv[1]
ROOT = os.path.join(os.path.dirname(__file__), '..')
OV = json.load(open(os.path.join(ROOT, 'tools', 'overrides_faza1.json'), encoding='utf-8'))
DBG = os.path.join(ROOT, 'work', 'masks')

FLOORS = [
    # id, страница, име, кота на под, кота на плафон (претпоставка, види 'assumptions')
    ('suteren',  4, 'Сутерен', -2.83, -0.25),
    ('prizemje', 5, 'Приземје', 0.00, 2.80),
    ('kat',      6, 'Кат',      3.05, 5.65),
]

# Имиња и m² точно како во табелите на стр. 4, 5, 6
ROOMS = {
    'suteren':  {'1': ('Ходник', 10.0), '2': ('Скалишно јадро', 6.8), '3': ('Помошна просторија', 24.0),
                 '4': ('Соба за забава', 54.2), '5': ('Бања', 5.3), '6': ('Сауна', 8.8)},
    'prizemje': {'1': ('Ходник', 15.2), '2': ('Скалишно јадро', 7.2), '3': ('Дневна соба', 26.0),
                 '3.1': ('Површина под камин', 1.3), '4': ('Трпезарија', 14.0), '5': ('Кујна', 22.8),
                 '6': ('Шпајз', 3.4), '7': ('Работна соба', 11.5), '8': ('Тоалет', 4.5), '9': ('Гаража', 37.0),
                 '10': ('Тераса', 32.0), '11': ('Тераса', 4.0)},
    'kat':      {'1': ('Ходник', 10.5), '2': ('Скалишно јадро', 6.8), '3': ('Спална соба', 19.3),
                 '4': ('Просторија за када', 12.0), '5': ('Гардеробер', 9.3), '6': ('Бања', 6.0),
                 '7': ('Детска соба', 11.8), '8': ('Детска соба', 12.4), '9': ('Бања', 4.8), '10': ('Утилити', 7.0),
                 '11': ('Тераса', 3.2), '12': ('Тераса', 12.0), '13': ('Тераса', 24.8)},
}
TOTALS = {'suteren': 109.1, 'prizemje': 178.9, 'kat': 139.9}
OUTDOOR = {('prizemje', '9'): 'garage', ('prizemje', '10'): 'terrace', ('prizemje', '11'): 'terrace',
           ('kat', '11'): 'terrace', ('kat', '12'): 'terrace', ('kat', '13'): 'terrace'}


def px(xm, zm, OFF):
    return int(round((xm * 100 + OFF) / RES)), int(round((zm * 100 + OFF) / RES))

def m(pxx, pxz, OFF):
    return round((pxx * RES - OFF) / 100, 3), round((pxz * RES - OFF) / 100, 3)

def rects_from_mask(mask, OFF, min_px=4):
    """Греди разложување на бинарна маска во правоаголници (ѕидовите се ортогонални)."""
    mk = (mask > 0).copy()
    H, W = mk.shape
    out = []
    ys, xs = np.nonzero(mk)
    order = np.lexsort((xs, ys))
    for i in order:
        y, x = ys[i], xs[i]
        if not mk[y, x]: continue
        x1 = x
        while x1 + 1 < W and mk[y, x1 + 1]: x1 += 1
        y1 = y
        while y1 + 1 < H and mk[y1 + 1, x:x1 + 1].all(): y1 += 1
        mk[y:y1 + 1, x:x1 + 1] = False
        if (x1 - x + 1) * (y1 - y + 1) < min_px: continue
        a = m(x, y, OFF); b = m(x1 + 1, y1 + 1, OFF)
        out.append([a[0], a[1], b[0], b[1]])
    return out

def red_mask(page, shape, OFF):
    """Само ѕидот за рушење (црвена шрафура, стр. 6)."""
    r = np.zeros(shape, np.uint8)
    for g in page.get_drawings():
        if not g.get('color') or g['rect'].x0 > 900: continue
        c = g['color']
        if not (c[0] > 0.8 and c[1] < 0.3 and c[2] < 0.3): continue
        for it in g['items']:
            if it[0] == 'l':
                a = px((it[1].x - X0) / S / 100, (it[1].y - Y0) / S / 100, OFF)
                b = px((it[2].x - X0) / S / 100, (it[2].y - Y0) / S / 100, OFF)
                cv2.line(r, a, b, 255, 2)
    return cv2.morphologyEx(r, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8), iterations=2)


def build_floor(doc, fid, pno, fname, y_floor, y_ceil):
    page = doc[pno - 1]
    walls, glass, _, OFF = floor_mask(page)
    red = red_mask(page, walls.shape, OFF) if fid == 'kat' else np.zeros_like(walls)
    red &= walls

    # ---------- простории ----------
    bar = walls | cv2.dilate(glass, np.ones((3, 3), np.uint8)) | door_barriers(page, walls.shape, OFF)
    for b in OV['room_barriers'].get(fid, []):
        pts = [px(x, z, OFF) for x, z in b['line']]
        for a, c in zip(pts, pts[1:]): cv2.line(bar, a, c, 255, 2)
    free = (bar == 0).astype(np.uint8)
    n, lab = cv2.connectedComponents(free, connectivity=4)

    seeds = []
    for num, pt in room_labels(page):
        if num not in ROOMS[fid]: continue           # пр. „305“ е кота, не просторија
        seeds.append((num, ((pt.x - X0) / S / 100, (pt.y - Y0) / S / 100)))
    for s in OV['room_seeds_extra'].get(fid, []):
        seeds.append((s['num'], tuple(s['xy'])))

    # ознака 3.1 (камин) нема круг на основата -> дел од дневната (табелата ја дава посебно)
    comp_of = {}
    for num, (x, z) in seeds:
        X, Z = px(x, z, OFF)
        comp_of.setdefault(num, set()).add(int(lab[Z, X]))
    by_comp = {}
    for num, comps in comp_of.items():
        for c in comps: by_comp.setdefault(c, set()).add(num)

    region_of = {num: np.zeros(walls.shape, bool) for num in comp_of}
    yy, xx = np.mgrid[0:walls.shape[0], 0:walls.shape[1]]
    for c, nums in by_comp.items():
        if c == 0: continue
        comp = lab == c
        if len(nums) == 1:
            region_of[next(iter(nums))] |= comp
            continue
        # отворен простор (пр. дневна+трпезарија+кујна): нема ѕид меѓу нив.
        # Поделба со тежински Voronoi (power diagram) така што односот на површините = односот од табелата.
        # Границата е ПРИБЛИЖНА и така е означена во JSON.
        nums_l = sorted(nums)
        target = {}
        for num in nums_l:
            a = ROOMS[fid][num][1] + (ROOMS[fid]['3.1'][1] if (fid == 'prizemje' and num == '3') else 0)
            target[num] = a
        tot_t = sum(target.values()); comp_px = comp.sum()
        dists = {}
        for num in nums_l:
            X, Z = [px(x, z, OFF) for nn, (x, z) in seeds if nn == num][0]
            dists[num] = ((xx - X) ** 2 + (yy - Z) ** 2).astype(np.float64)
        wts = {num: 0.0 for num in nums_l}
        for _ in range(300):
            stack = np.stack([dists[nm] - wts[nm] for nm in nums_l])
            owner_i = np.argmin(stack, 0)
            err = 0
            for k, nm in enumerate(nums_l):
                got = (comp & (owner_i == k)).sum() / comp_px
                want = target[nm] / tot_t
                wts[nm] += (want - got) * 4000
                err = max(err, abs(want - got))
            if err < 0.005: break
        for k, nm in enumerate(nums_l): region_of[nm] |= comp & (owner_i == k)

    rooms = []
    for num, (name, area) in ROOMS[fid].items():
        if num == '3.1':
            rooms.append({'id': f'{fid}-3.1', 'num': '3.1', 'name': name, 'area_m2': area, 'part_of': f'{fid}-3',
                          'polygon': None, 'note': 'површина под камин; во табелата посебно, на основата нема граница'})
            continue
        reg = region_of.get(num)
        shared = any(len(by_comp[c]) > 1 for c in comp_of.get(num, []) if c in by_comp)
        entry = {'id': f'{fid}-{num}', 'num': num, 'name': name, 'area_m2': area,
                 'kind': OUTDOOR.get((fid, num), 'room')}
        if reg is None or not reg.any():
            entry.update({'polygon': None, 'note': 'не е најдена на основата'}); rooms.append(entry); continue
        leak = reg[0].any() or reg[-1].any() or reg[:, 0].any() or reg[:, -1].any()
        cs, _ = cv2.findContours(reg.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cnt = cv2.approxPolyDP(max(cs, key=cv2.contourArea), 2.0, True)
        poly = [list(m(p[0][0], p[0][1], OFF)) for p in cnt]
        mpoly = round(reg.sum() * RES * RES / 1e4, 2)
        lx, lz = [(x, z) for nn, (x, z) in seeds if nn == num][0]
        entry.update({'polygon': poly, 'area_polygon_m2': mpoly, 'label_xz': [round(lx, 2), round(lz, 2)],
                      'boundary': 'approximate_open_plan' if shared else ('approximate_slab_edge' if (fid, num) in OUTDOOR and OUTDOOR[(fid, num)] == 'terrace' else 'walls'),
                      'leak': bool(leak)})
        rooms.append(entry)

    # ---------- ѕидови ----------
    wall_rects = rects_from_mask(walls & ~red, OFF)
    demo_rects = rects_from_mask(red, OFF) if red.any() else []

    # ---------- врати и прозорци ----------
    glassc = EO.glass_clusters(page); doorsg = EO.doors_geom(page); fracs, sills = EO.labels(page)
    fixes = OV['openings_fix'].get(fid, {})
    windows, doors = [], []
    used = set()
    for gc in glassc:
        c = np.array([(gc['x0'] + gc['x1']) / 2, (gc['z0'] + gc['z1']) / 2])
        w = {'center_xz': [round(float(c[0]), 3), round(float(c[1]), 3)], 'along': gc['axis'],
             'width_m': round(float(gc['len']), 2), 'height_m': None, 'sill_m': None, 'source': 'auto'}
        cands = [(abs(f['w'] / 100 - gc['len']) / max(gc['len'], 0.5) + np.linalg.norm(f['pos'] - c) / 3, i)
                 for i, f in enumerate(fracs) if f['kind'] == 'win' and np.linalg.norm(f['pos'] - c) < 2.5 and i not in used]
        if cands:
            sc, i = min(cands)
            if sc < 0.9:
                used.add(i); w['width_m'] = fracs[i]['w'] / 100; w['height_m'] = fracs[i]['h'] / 100
        sl = min(sills, key=lambda s: np.linalg.norm(s['pos'] - c)) if sills else None
        w['sill_m'] = sl['sill'] / 100 if sl and np.linalg.norm(sl['pos'] - c) < 1.6 else 0.0
        skip = False
        for fx in fixes.get('windows', []):
            if np.linalg.norm(np.array(fx['match_center']) - c) < 0.05:
                if fx.get('type') == 'not_window': skip = True; break
                if fx.get('type'): w['type'] = fx['type']
                if fx.get('w_cm') is not None: w['width_m'] = fx['w_cm'] / 100
                # клуч присутен со null = намерно „непознато“ (не се погодува)
                if 'h_cm' in fx: w['height_m'] = None if fx['h_cm'] is None else fx['h_cm'] / 100
                if 'sill_cm' in fx: w['sill_m'] = None if fx['sill_cm'] is None else fx['sill_cm'] / 100
                if fx.get('label_conflict'): w['label_conflict'] = fx['label_conflict']
                if fx.get('merge_with'):
                    o = np.array(fx['merge_with']); w['center_xz'] = [round(float((c[0] + o[0]) / 2), 3), w['center_xz'][1]]
                    w['note'] = 'две крила по 295/240 (стр. 6), споени'
                w['source'] = 'manual: ' + fx['why']
        if any(np.linalg.norm(np.array(fx['merge_with']) - c) < 0.05 for fx in fixes.get('windows', []) if fx.get('merge_with')):
            skip = True
        if w['height_m'] is None and w.get('type') != 'glass_partition':
            w['unclear'] = 'висината/парапетот не се котирани на основата'
        if not skip:
            w['type'] = w.get('type', 'door_window' if w['sill_m'] == 0 else 'window')
            windows.append(w)
    for dg in doorsg:
        cands = [(np.linalg.norm(f['pos'] - dg['center']), i) for i, f in enumerate(fracs) if f['kind'] == 'door']
        d = {'center_xz': [round(float(dg['center'][0]), 3), round(float(dg['center'][1]), 3)], 'along': dg['axis'],
             'width_m': None, 'height_m': None, 'hinge_xz': [round(float(v), 3) for v in dg['hinge']],
             'swing_to_xz': [round(float(v), 3) for v in dg['tip']], 'type': 'door', 'source': 'auto'}
        if cands:
            dist, i = min(cands)
            if dist < 1.6: d['width_m'] = fracs[i]['w'] / 100; d['height_m'] = fracs[i]['h'] / 100
        if d['width_m'] is None: d['width_m'] = round(dg['width'] + 0.1, 2); d['unclear'] = 'нема ознака, ширина од крилото'
        doors.append(d)
    # двокрилни врати: две крила со иста ознака една до друга -> една врата
    merged, skipi = [], set()
    for i, a in enumerate(doors):
        if i in skipi: continue
        for j in range(i + 1, len(doors)):
            b = doors[j]
            if j in skipi or a['along'] != b['along'] or a['width_m'] != b['width_m']: continue
            if np.linalg.norm(np.array(a['center_xz']) - np.array(b['center_xz'])) < a['width_m'] * 0.6 and a['width_m'] > 1.2:
                a = dict(a); a['center_xz'] = [round((a['center_xz'][0] + b['center_xz'][0]) / 2, 3), round((a['center_xz'][1] + b['center_xz'][1]) / 2, 3)]
                a['type'] = 'double_door'; a.pop('hinge_xz'); a.pop('swing_to_xz'); skipi.add(j); break
        merged.append(a)
    doors = merged
    for ad in fixes.get('doors_add', []):
        doors.append({'center_xz': ad['center'], 'along': ad['axis'], 'width_m': ad['w_cm'] / 100, 'height_m': ad['h_cm'] / 100,
                      'type': ad['type'], 'source': 'manual: ' + ad['why']})

    # ---------- слика за проверка ----------
    vis = np.full((*walls.shape, 3), 255, np.uint8)
    rng = np.random.default_rng(7)
    for num, reg in region_of.items():
        vis[reg] = rng.integers(150, 250, 3)
    vis[walls > 0] = (60, 60, 60); vis[red > 0] = (40, 40, 220); vis[glass > 0] = (220, 140, 0)
    for r in rooms:
        if r.get('label_xz'):
            X, Z = px(*r['label_xz'], OFF)
            cv2.putText(vis, f"{r['num']} {r['area_m2']}", (X - 30, Z + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1)
    for d in doors:
        X, Z = px(*d['center_xz'], OFF); cv2.circle(vis, (X, Z), 6, (0, 160, 0), 2)
    for w in windows:
        X, Z = px(*w['center_xz'], OFF); cv2.circle(vis, (X, Z), 6, (200, 0, 200), 2)
    cv2.imwrite(os.path.join(DBG, f'check_{fid}.png'), vis)

    return {'id': fid, 'name': fname, 'source_page': pno, 'floor_y': y_floor, 'ceiling_y': y_ceil,
            'total_useful_m2': TOTALS[fid], 'rooms': rooms, 'walls': wall_rects,
            'walls_to_demolish': demo_rects, 'windows': windows, 'doors': doors}


def build_site(doc):
    """Ситуација од стр. 22 (размер 24.054 pt/m, исто како стр. 30)."""
    SS, SX0, SY0 = 24.054, 268.3, 271.4
    page = doc[21]
    cls = {(0.39, 0.39, 0.4): 'ograda', (0.84, 0.92, 0.82): 'treva', (0.76, 0.63, 0.46): 'mulc', (0.78, 0.78, 0.79): 'betonski_ploci'}
    OFF = 1500; R = 5.0  # cm/px
    masks = {k: np.zeros((1200, 1200), np.uint8) for k in cls.values()}
    fence_pts = []
    for g in page.get_drawings():
        if g['rect'].x0 > 900 or not g.get('fill'): continue
        f = tuple(round(x, 2) for x in g['fill'])
        if f not in cls: continue
        poly = []
        for it in g['items']:
            if it[0] == 'l':
                for p in (it[1], it[2]):
                    xm, zm = (p.x - SX0) / SS, (p.y - SY0) / SS
                    poly.append((int((xm * 100 + OFF) / R), int((zm * 100 + OFF) / R)))
                    if cls[f] == 'ograda': fence_pts.append((xm, zm))
        if len(poly) >= 3: cv2.fillPoly(masks[cls[f]], [np.array(poly, np.int32)], 255)
    out = {}
    for k, mk in masks.items():
        mk = cv2.morphologyEx(mk, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        cs, _ = cv2.findContours(mk, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        polys = []
        for c in cs:
            if cv2.contourArea(c) < 8: continue
            c = cv2.approxPolyDP(c, 1.0, True)
            polys.append([[round((p[0][0] * R - OFF) / 100, 2), round((p[0][1] * R - OFF) / 100, 2)] for p in c])
        out[k] = polys
    hull = cv2.convexHull(np.array(fence_pts, np.float32)).reshape(-1, 2)
    hull = cv2.approxPolyDP(hull.reshape(-1, 1, 2), 0.15, True).reshape(-1, 2)
    return {
        'source_pages': [22, 23],
        'plot_total_m2': 685.2,
        'areas_m2_page22': {'ograda': 29.6, 'mulc': 111.3, 'plocki': 77.2, 'cakal': 14.6, 'cakal_dodatno': 4.1, 'treva': 195.6, 'betonski_ploci': 87.9, 'pod_kuka': 169.0},
        'areas_m2_page23': {'ograda': 29.6, 'mulc': 111.3, 'plocki': 77.2, 'cakal': 30.2, 'cakal_dodatno': 4.1, 'treva': 180.0, 'betonski_ploci': 87.9, 'pod_kuka': 169.0},
        'areas_conflict': 'чакал и трева се различни на стр. 22 и 23 (двата збира даваат 685.2 m²)',
        'plot_outline_xz': [[round(float(x), 2), round(float(z), 2)] for x, z in hull],
        'surfaces_xz': out,
        'features': {
            'tiled_terrace_basement': {'note': 'плочки, тераса пред соба за забава, ширина 1575 cm (стр. 23)'},
            'pergola_letnikovec': {'size_cm': [470, 590], 'note': 'летниковец со трпезарија и летна кујна (стр. 22, 23; детали стр. 128)'},
            'trees': 'R70 кругови со мулч, 4 парчиња (стр. 23)',
            'street_side': 'РЛ = регулациона линија, долу на основата (запад)',
            'neighbours': 'ГГП = граница на градежна парцела',
        },
    }


def main():
    doc = fitz.open(PDF)
    floors = [build_floor(doc, *f) for f in FLOORS]
    house = {
        'meta': {
            'source': 'Проект - Јован Поп-Петров - Finalen 2025.pdf (Studio Aura)',
            'units': 'm',
            'axes': {'x': 'десно на основата = југ', 'z': 'долу на основата = запад (улица)', 'y': 'височина, 0 = под на приземје'},
            'origin': 'надворешен агол на столбот 1/A (сутерен, стр. 4)',
            'orientation_source': 'наслови на фасадите стр. 26-29 (западна = улична со гаража); на основите нема стрелка за север',
            'plan_scale_pt_per_cm': S, 'site_scale_pt_per_m': 24.054,
            'extraction': 'автоматски од векторите во PDF (ѕидови = црна/виолетова/зелена шрафура), растер 2 cm; видете tools/',
            'wall_tolerance': 'ѕидовите се ~2 cm подебели од цртежот поради растерот; површините на полигоните се 2-5 % помали од табелите',
        },
        'levels': {
            'suteren_floor': -2.83, 'prizemje_floor': 0.00, 'kat_floor': 3.05,
            'roof_slab_top_approx': 5.90, 'parapet_top': 7.10, 'facade_terrain_east': -2.85,
            'source': 'коти -2.83 (стр. 4), ±0.00 (стр. 5), +3.05 (стр. 6); фасади стр. 27-28: +2.85 / +5.90 / +8.75 / +9.95 од терен на сутерен = -2.85 / 0.00 / +3.05 / +5.90 / +7.10 во нашиот систем',
        },
        'assumptions': [
            'дебелина на меѓукатна плоча 0.25 m (не е котирана) -> плафони: сутерен -0.25, приземје +2.80, кат +5.65',
            'кота на под на гаража = 0.00 (не е котирана на основата)',
            'полигоните на отворениот простор (дневна/трпезарија/кујна, ходник/скали) се поделени по најблиска ознака, границата е приближна',
            'полигоните на терасите се затворени со рабови на плоча прочитани од основата, приближни',
        ],
        'floors': floors,
        'stairs': [
            {'id': 'stair-suteren-prizemje', 'from': 'suteren', 'to': 'prizemje', 'core_xz': [[6.30, 4.80], [8.55, 9.75]],
             'rise_total_m': 2.83, 'flights': [
                 {'label': '7x18 / 6x30', 'x_range': [6.30, 7.28], 'direction': '+z (кон запад)', 'risers': 7, 'tread_m': 0.30},
                 {'label': '6x18 / 5x30', 'x_range': [7.57, 8.55], 'direction': '-z (кон исток)', 'risers': 6, 'tread_m': 0.30}],
             'landing': 'долу (z ≈ 8.2-9.75), со завојни скалила',
             'unclear': '7+6 = 13 скалила x 18 cm = 2.34 m, а висината е 2.83 m. Најверојатно има 3 завојни скалила на подестот (на стр. 4 се гледаат коси линии), но не се котирани.',
             'start': 'точката на почеток е горе на левиот крак (стр. 4, 5)'},
            {'id': 'stair-prizemje-kat', 'from': 'prizemje', 'to': 'kat', 'core_xz': [[6.30, 4.80], [8.55, 9.75]],
             'rise_total_m': 3.05, 'flights': [
                 {'label': '9x18 / 8x30', 'x_range': [6.30, 7.28], 'direction': '+z (кон запад)', 'risers': 9, 'tread_m': 0.30},
                 {'label': '8x18 / 7x30', 'x_range': [7.57, 8.55], 'direction': '-z (кон исток)', 'risers': 8, 'tread_m': 0.30}],
             'landing': 'долу (z ≈ 8.8-9.75), под прозорецот 200/230 П=145',
             'check': '9+8 = 17 x 18 cm = 3.06 m ≈ 3.05 m, се совпаѓа'},
        ],
        'site': build_site(doc),
        'finishes_from_plans': {
            'floors_legend_pages_10_12': ['плочки', 'таркет'],
            'note': 'по просторија се читаат од шрафурата на стр. 10-12 (Фаза 4, спецификации)',
        },
    }
    os.makedirs(os.path.join(ROOT, 'data'), exist_ok=True)
    json.dump(house, open(os.path.join(ROOT, 'data', 'house.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for f in floors:
        print(f"{f['name']}: {len(f['walls'])} ѕидни правоаголници, {len(f['doors'])} врати, {len(f['windows'])} прозорци, ѕид за рушење: {len(f['walls_to_demolish'])}")
        for r in f['rooms']:
            print(f"   {r['num']:>4} {r['name']:<22} {r['area_m2']:>5}  полигон {r.get('area_polygon_m2')}  {r.get('boundary','')}{'  LEAK' if r.get('leak') else ''}")
    s = house['site']
    print('Парцела, темиња:', len(s['plot_outline_xz']), {k: len(v) for k, v in s['surfaces_xz'].items()})

if __name__ == '__main__':
    main()
