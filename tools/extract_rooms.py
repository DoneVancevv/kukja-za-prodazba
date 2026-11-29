"""Фаза 1: простории со flood-fill од бројот на просторијата.
Граници = ѕидови + стакло + крилата и луковите на вратите (тие ја затвораат вратата)."""
import sys, json, fitz, numpy as np, cv2
sys.path.insert(0, 'tools')
from extract_walls import floor_mask, S, X0, Y0, RES

def to_px(p, OFF): return (int(((p.x-X0)/S+OFF)/RES), int(((p.y-Y0)/S+OFF)/RES))

def door_barriers(page, shape, OFF):
    b = np.zeros(shape, np.uint8)
    for g in page.get_drawings():
        if not g.get('color') or g['rect'].x0 > 900: continue
        col = tuple(round(x,2) for x in g['color'])
        kinds = {it[0] for it in g['items']}
        if not (col == (0.33,0.33,0.33) or (col == (0.39,0.39,0.4) and 'c' in kinds)): continue
        for it in g['items']:
            if it[0] == 'l': pts = [it[1], it[2]]
            elif it[0] == 'c': pts = [it[1], it[2], it[3], it[4]]
            elif it[0] == 'qu': q = it[1]; pts = [q.ul, q.ur, q.lr, q.ll, q.ul]
            else: continue
            if it[0] == 'c':  # безие -> полилинија
                P0,P1,P2,P3 = [np.array([p.x,p.y]) for p in pts]
                ts = np.linspace(0,1,24)
                curve = [((1-t)**3)*P0+3*((1-t)**2)*t*P1+3*(1-t)*t*t*P2+t**3*P3 for t in ts]
                pts = [fitz.Point(*c) for c in curve]
            P = [to_px(p, OFF) for p in pts]
            for a, c in zip(P, P[1:]): cv2.line(b, a, c, 255, 2)
    return b

def room_labels(page):
    """Броеви во сиви кругови (полнеж 0.58)."""
    circles = [g['rect'] for g in page.get_drawings()
               if g.get('fill') and tuple(round(x,2) for x in g['fill']) == (0.58,0.58,0.6) and 8 < g['rect'].width < 20]
    out = []
    for w in page.get_text('words'):
        cx, cy = (w[0]+w[2])/2, (w[1]+w[3])/2
        if w[4].replace('.','').isdigit() and any(r.x0-1 <= cx <= r.x1+1 and r.y0-1 <= cy <= r.y1+1 for r in circles):
            out.append((w[4], fitz.Point(cx, cy)))
    return out

if __name__ == '__main__':
    d = fitz.open(sys.argv[1]); OUT = sys.argv[2]
    result = {}
    for pno, name in [(4,'suteren'), (5,'prizemje'), (6,'kat')]:
        page = d[pno-1]
        walls, glass, _, OFF = floor_mask(page)
        bar = walls | cv2.dilate(glass, np.ones((3,3),np.uint8)) | door_barriers(page, walls.shape, OFF)
        free = (bar == 0).astype(np.uint8)
        n, lab = cv2.connectedComponents(free, connectivity=4)
        labels = room_labels(page)
        rooms = []
        vis = cv2.cvtColor(bar, cv2.COLOR_GRAY2BGR)
        rng = np.random.default_rng(1)
        for num, pt in labels:
            x, y = to_px(pt, OFF)
            comp = lab[y, x]
            if comp == 0: print(name, num, 'на граница!'); continue
            region = (lab == comp)
            area = region.sum() * RES * RES / 1e4
            touches_edge = region[0].any() or region[-1].any() or region[:,0].any() or region[:,-1].any()
            # полигон во метри
            cs, _ = cv2.findContours(region.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            c = max(cs, key=cv2.contourArea)
            c = cv2.approxPolyDP(c, 1.5, True)
            poly = [[round((p[0][0]*RES-OFF)/100, 3), round((p[0][1]*RES-OFF)/100, 3)] for p in c]
            rooms.append({'num': num, 'area_mask': round(area,2), 'leak': bool(touches_edge or area > 80),
                          'comp': int(comp), 'label_xy': [round(((pt.x-X0)/S)/100,3), round(((pt.y-Y0)/S)/100,3)], 'poly': poly})
            vis[region] = rng.integers(60, 255, 3)
            cv2.putText(vis, num, (x-6, y+5), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0,0,0), 2)
        cv2.imwrite(f'{OUT}/rooms_{name}.png', vis)
        result[name] = rooms
        for r in rooms: print(name, r['num'], r['area_mask'], 'LEAK' if r['leak'] else '', 'comp', r['comp'])
    json.dump(result, open(f'{OUT}/rooms_raw.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)
