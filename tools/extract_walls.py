"""Фаза 1: вадење ѕидови од векторските основи (стр. 4, 5, 6).
Ѕидовите се цртаат со: црна (тула), виолетова (АБ столбови), зелена (гипс картон) контура + шрафура.
Ги растеризираме само тие линии во маска со 2 cm/px, па ја затвораме маската и ја претвораме во правоаголници."""
import sys, json, fitz, numpy as np, cv2


S = 0.42896          # pt по cm (калибрирано: котата 1340 = 574.8 pt)
X0, Y0 = 269.28, 202.64   # надворешен раб на столбот 1/A (сутерен) = почеток (0,0)
RES = 2.0            # cm по пиксел

WALL_COLORS = {(0.0,0.0,0.0):'brick', (0.66,0.33,0.63):'concrete', (0.35,0.73,0.28):'gypsum', (0.43,0.87,0.43):'insul', (0.84,0.1,0.1):'demolish'}

def cm(px, py): return ((px-X0)/S, (py-Y0)/S)

def floor_mask(page):
    W, H = 2400//int(RES), 2000//int(RES)   # 24 x 20 m покриеност (со маргина)
    OFF = 450  # cm маргина лево/горе (гаражата е лево од оската 1)
    m = np.zeros((int(H/1), int(W/1)), np.uint8)
    glass = np.zeros_like(m)
    cols = {}
    for g in page.get_drawings():
        if not g.get('color'): continue
        col = tuple(round(x,2) for x in g['color'])
        w = round(g.get('width') or 0, 2)
        tgt = None
        if col == (0.06,0.34,0.54): tgt = glass
        elif col in WALL_COLORS or (col[0]>0.75 and col[1]<0.3 and col[2]<0.3):
            cols[col] = cols.get(col,0)+1
            tgt = m
        if tgt is None: continue
        if g['rect'].x0 > 900: continue  # легенда/насловен блок
        for it in g['items']:
            if it[0] == 'l': pts = [it[1], it[2]]
            elif it[0] == 'qu': q = it[1]; pts = [q.ul, q.ur, q.lr, q.ll, q.ul]
            elif it[0] == 're': r = it[1]; pts = [r.tl, r.tr, r.br, r.bl, r.tl]
            else: continue
            P = [(int((cm(p.x,p.y)[0]+OFF)/RES), int((cm(p.x,p.y)[1]+OFF)/RES)) for p in pts]
            for (a, b), (pa, pb) in zip(zip(P, P[1:]), zip(pts, pts[1:])):
                dx, dy = abs(pa.x-pb.x), abs(pa.y-pb.y)
                ortho = dx < 0.2 or dy < 0.2
                # црни тенки ортогонални линии = котни линии, скали, оски -> не се ѕид
                if tgt is m and col == (0.0,0.0,0.0) and w < 0.8 and ortho: continue
                if max(dx, dy) > 700: continue   # рамка на листот
                cv2.line(tgt, a, b, 255, 2 if tgt is m else 1)
    # затворање на шрафурата во полна маса
    k = np.ones((3,3), np.uint8)
    closed = cv2.morphologyEx(m, cv2.MORPH_CLOSE, k, iterations=2)
    # пополни ги затворените контури на ѕидовите (мали дупки), не просториите
    inv = 255 - closed
    n, lab, st, _ = cv2.connectedComponentsWithStats(inv, 4)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < 60:   # < 0.024 m² = дупка во ѕид
            closed[lab == i] = 255
    # отворање: брише тенки линии (< 6 cm) како стрелки, коси ознаки на коти, рамки на врати
    closed = cv2.morphologyEx(closed, cv2.MORPH_OPEN, k, iterations=1)
    # отстрани ситни делови (стрелки, ознаки на коти)
    n, lab, st, _ = cv2.connectedComponentsWithStats(closed, 8)
    clean = np.zeros_like(closed)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= 60: clean[lab == i] = 255
    return clean, glass, cols, OFF

if __name__ == "__main__":
    PDF = sys.argv[1]; OUT = sys.argv[2]
    d = fitz.open(PDF)
    for pno, name in [(4,'suteren'), (5,'prizemje'), (6,'kat')]:
        mask, glass, cols, OFF = floor_mask(d[pno-1])
        vis = cv2.cvtColor(mask//2, cv2.COLOR_GRAY2BGR); vis[glass>0] = (200,120,0)
        cv2.imwrite(f'{OUT}/mask_{name}.png', vis)
        np.save(f'{OUT}/mask_{name}.npy', mask); np.save(f'{OUT}/glass_{name}.npy', glass)
        print(name, cols)
