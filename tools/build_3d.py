"""Фаза 3: помошни податоци за 3D, изведени САМО од data/house.json (+ рабовите на терасите од overrides).

Излез:
  public/3d/walk-<кат>.png  — маска каде може да се оди (бело = слободно), 4 cm/px.
                              = внатрешност на просториите, минус ѕидови/стакло/рабови на тераси
                                проширени за радиусот на посетителот (0.22 m). Врати и стаклени
                                лизгачки врати (парапет 0) се проодни.
  data/house3d.json        — контура на плочите по кат (со отвор за скалите), контура на покривот,
                              параметри на мрежата.

Скалите не се во маската: тие се посебни „рампи“ во src/three/stairs.js (по стр. 4-6).
"""
import json, os
import numpy as np, cv2

ROOT = os.path.join(os.path.dirname(__file__), '..')
H = json.load(open(os.path.join(ROOT, 'data', 'house.json'), encoding='utf-8'))
OV = json.load(open(os.path.join(ROOT, 'tools', 'overrides_faza1.json'), encoding='utf-8'))
OUTP = os.path.join(ROOT, 'public', '3d'); os.makedirs(OUTP, exist_ok=True)

RES = 0.04                      # m по пиксел
X0, Z0 = -4.5, -3.5             # почеток на мрежата (m)
W, Hh = int(21.5 / RES), int(18.5 / RES)
R_PLAYER = 0.22
CORE = (6.30, 6.40, 8.55, 9.75)  # скалишно јадро (x0, z0, x1, z1) без горниот подест; види house.json → stairs
PASSABLE = {'door_window'}       # стаклени лизгачки врати кон тераса (парапет 0)


def P(x, z):
    return int(round((x - X0) / RES)), int(round((z - Z0) / RES))


def poly_px(poly):
    return np.array([P(x, z) for x, z in poly], np.int32)


def rect(mask, x0, z0, x1, z1, v=255):
    a, b = P(min(x0, x1), min(z0, z1)), P(max(x0, x1), max(z0, z1))
    cv2.rectangle(mask, a, b, v, -1)


def opening_rect(o, thick):
    cx, cz = o['center_xz']; hw = o['width_m'] / 2
    return (cx - hw, cz - thick, cx + hw, cz + thick) if o['along'] == 'x' else (cx - thick, cz - hw, cx + thick, cz + hw)


def contours(mask):
    cs, hier = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    out = []
    if hier is None: return out
    for i, c in enumerate(cs):
        if hier[0][i][3] != -1 or cv2.contourArea(c) < 50: continue
        def tom(cc):
            cc = cv2.approxPolyDP(cc, 1.0, True)
            return [[round(X0 + p[0][0] * RES, 3), round(Z0 + p[0][1] * RES, 3)] for p in cc]
        holes = []
        j = hier[0][i][2]
        while j != -1:
            if cv2.contourArea(cs[j]) > 50: holes.append(tom(cs[j]))
            j = hier[0][j][0]
        out.append({'outer': tom(c), 'holes': holes})
    return out


k = lambda m: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(m / RES) + 1, 2 * int(m / RES) + 1))
out = {'_note': 'Генерирано со tools/build_3d.py од data/house.json. Не менувај рачно.',
       'grid': {'origin_xz': [X0, Z0], 'res_m': RES, 'w': W, 'h': Hh, 'player_radius_m': R_PLAYER},
       'stair_core_xz': CORE, 'floors': {}}
for f in H['floors']:
    fid = f['id']
    rooms = np.zeros((Hh, W), np.uint8); interior = np.zeros_like(rooms)
    for r in f['rooms']:
        if r.get('polygon'):
            cv2.fillPoly(rooms, [poly_px(r['polygon'])], 255)
            if r.get('kind') == 'room': cv2.fillPoly(interior, [poly_px(r['polygon'])], 255)
    # чистење: ситни парчиња „ѕид“ што паѓаат ВО отворот на врата (рамки/граничници од цртежот)
    def in_door(wr):
        cx, cz = (wr[0] + wr[2]) / 2, (wr[1] + wr[3]) / 2
        for d in f['doors']:
            if d['type'] in ('garage', 'fixed_glass'): continue
            dx, dz = cx - d['center_xz'][0], cz - d['center_xz'][1]
            a, p = (dx, dz) if d['along'] == 'x' else (dz, dx)
            if abs(a) < d['width_m'] / 2 - 0.04 and abs(p) < 0.3: return True
        return False
    walls_clean = [w for w in f['walls'] if not in_door(w)]
    walls = np.zeros_like(rooms)
    for x0, z0, x1, z1 in walls_clean: rect(walls, x0, z0, x1, z1)
    blocked = walls.copy()
    for w in f['windows']:
        if w['type'] not in PASSABLE: rect(blocked, *opening_rect(w, 0.06))
    for d in f['doors']:
        if d['type'] in ('garage', 'fixed_glass'): rect(blocked, *opening_rect(d, 0.06))
    for d in f['doors']:                                   # стаклена врата во стаклен ѕид (сауна) = проодна
        if d['type'] not in ('garage', 'fixed_glass'): rect(blocked, *opening_rect(d, 0.08), 0)
    for b in OV['room_barriers'].get(fid, []):
        pts = [P(x, z) for x, z in b['line']]
        for a, c in zip(pts, pts[1:]): cv2.line(blocked, a, c, 255, 3)
    # дополнителни делови од простории што не влегле во полигонот (пр. предпросторот на сауната,
    # overrides → room_seeds_extra): flood fill од точката до најблиските ѕидови/стакло
    for sd in OV['room_seeds_extra'].get(fid, []):
        closed = blocked.copy()
        for d in f['doors']: rect(closed, *opening_rect(d, 0.1))      # затворени врати за полнењето
        free = np.where(cv2.dilate(closed, k(0.04)) > 0, 0, 255).astype(np.uint8)
        mm = np.zeros((Hh + 2, W + 2), np.uint8)
        cv2.floodFill(free, mm, P(*sd['xy']), 128)
        part = (free == 128)
        if part.sum() * RES * RES < 8: rooms[part] = 255
    # ѕидот за рушење (кат) НЕ се црта и не блокира: прикажан е како срушен (види src/config.js)
    inside = cv2.dilate(rooms, k(0.30))
    walk = inside & ~cv2.dilate(blocked, k(R_PLAYER))
    c0, c1 = P(CORE[0] - 0.3, CORE[1]), P(CORE[2] + 0.3, CORE[3] + 0.3)
    walk[c0[1]:c1[1], c0[0]:c1[0]] = 0
    n, lab = cv2.connectedComponents(walk)
    # задржи само делот поврзан со ходникот (без островчиња во ѕидови)
    hall = next(r for r in f['rooms'] if r['num'] == '1')['label_xz']
    hx, hz = P(*hall)
    walk = np.where(lab == lab[hz, hx], 255, 0).astype(np.uint8)
    cv2.imwrite(os.path.join(OUTP, f'walk-{fid}.png'), walk)

    slab = cv2.morphologyEx(rooms | walls, cv2.MORPH_CLOSE, k(0.30))
    ff = slab.copy(); m2 = np.zeros((Hh + 2, W + 2), np.uint8); cv2.floodFill(ff, m2, (0, 0), 255)
    slab = slab | ~ff                                     # пополни дупки
    if fid != 'suteren':
        rect(slab, CORE[0], CORE[1], CORE[2], CORE[3], 0)
    roof = None
    if fid == 'kat':
        r2 = cv2.morphologyEx(cv2.dilate(interior, k(0.36)) & (cv2.dilate(rooms | walls, k(0.02))), cv2.MORPH_CLOSE, k(0.3))
        out['roof'] = contours(r2)
    out['floors'][fid] = {'walk_png': f'3d/walk-{fid}.png', 'walk_px': int((walk > 0).sum()),
                          'walls_clean': walls_clean, 'walls_removed_in_doors': len(f['walls']) - len(walls_clean),
                          'slab': contours(slab)}
    print(fid, 'walk m2 =', round((walk > 0).sum() * RES * RES, 1), '| slab parts', len(out['floors'][fid]['slab']))
json.dump(out, open(os.path.join(ROOT, 'data', 'house3d.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('roof parts', len(out['roof']))

# ---------- двор: летниковец и дрвја (од стр. 22/23) ----------
import fitz
DOC = os.path.join(ROOT, 'materijali', 'Проект - Јован Поп-Петров - Finalen 2025.pdf')
pg = fitz.open(DOC)[21]
SS, SX0, SY0 = 24.054, 268.3, 271.4          # размер на ситуацијата (види build_house.py)
perg = None
for g in pg.get_drawings():
    r = g['rect']; w, hh = r.width / SS, r.height / SS
    if abs(w - 4.70) < 0.05 and abs(hh - 5.90) < 0.05:
        perg = [round((r.x0 - SX0) / SS, 2), round((r.y0 - SY0) / SS, 2), round((r.x1 - SX0) / SS, 2), round((r.y1 - SY0) / SS, 2)]
trees = []
for poly in H['site']['surfaces_xz']['mulc']:
    p = np.array(poly); a = 0.5 * abs(np.dot(p[:, 0], np.roll(p[:, 1], 1)) - np.dot(p[:, 1], np.roll(p[:, 0], 1)))
    ext = p.max(0) - p.min(0)
    if 0.8 < a < 2.5 and abs(ext[0] - ext[1]) < 0.4:   # кругови R70 со мулч = дрвја
        trees.append([round(float(p[:, 0].mean()), 2), round(float(p[:, 1].mean()), 2)])
out['site'] = {'pergola_rect_xz': perg, 'pergola_source': 'стр. 22: правоаголник 470x590 cm (летниковец)',
               'trees_xz': trees, 'trees_source': 'стр. 23: R70 кругови со мулч'}
out['slab_edges'] = {fid: [b['line'] for b in OV['room_barriers'].get(fid, []) if 'гаражна' not in b['why']] for fid in ('prizemje', 'kat')}
json.dump(out, open(os.path.join(ROOT, 'data', 'house3d.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('pergola', perg, 'trees', trees)
