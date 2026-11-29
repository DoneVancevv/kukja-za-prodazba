"""Фаза 1: врати и прозорци од векторските основи.
Прозорец = кластер од сини линии (стакло). Врата = крило (сив правоаголник) + лак.
Ознаките: врати „81/212“ (ширина/висина cm), прозорци се два броја еден над друг (ширина над висина),
„П=xxx“ = парапет (висина на прагот) во cm."""
import sys, re, json, fitz, numpy as np, cv2
sys.path.insert(0, 'tools')
from extract_walls import S, X0, Y0

def M(x, y): return np.array([(x-X0)/S/100, (y-Y0)/S/100])

def words_m(page):
    out = []
    for w in page.get_text('words'):
        if w[0] > 900: continue
        out.append((w[4], M((w[0]+w[2])/2, (w[1]+w[3])/2), w))
    return out

def glass_clusters(page):
    segs = []
    for g in page.get_drawings():
        if not g.get('color') or g['rect'].x0 > 900: continue
        if tuple(round(x,2) for x in g['color']) != (0.06,0.34,0.54): continue
        for it in g['items']:
            if it[0] == 'l': segs.append((M(it[1].x,it[1].y), M(it[2].x,it[2].y)))
    # групирање: сегменти на растојание < 0.15 m
    n = len(segs); parent = list(range(n))
    def f(i):
        while parent[i] != i: parent[i] = parent[parent[i]]; i = parent[i]
        return i
    def near(a, b):
        ax0, ax1 = sorted([a[0][0], a[1][0]]); az0, az1 = sorted([a[0][1], a[1][1]])
        bx0, bx1 = sorted([b[0][0], b[1][0]]); bz0, bz1 = sorted([b[0][1], b[1][1]])
        return max(bx0-ax1, ax0-bx1) < 0.15 and max(bz0-az1, az0-bz1) < 0.15
    for i in range(n):
        for j in range(i+1, n):
            if near(segs[i], segs[j]): parent[f(i)] = f(j)
    groups = {}
    for i in range(n): groups.setdefault(f(i), []).append(segs[i])
    out = []
    for gs in groups.values():
        pts = np.array([p for s in gs for p in s])
        x0, z0 = pts.min(0); x1, z1 = pts.max(0)
        L = max(x1-x0, z1-z0)
        if L < 0.3: continue
        out.append({'x0':x0,'z0':z0,'x1':x1,'z1':z1,'axis':'x' if (x1-x0) >= (z1-z0) else 'z','len':L})
    return out

def doors_geom(page):
    leaves, arcs = [], []
    for g in page.get_drawings():
        if not g.get('color') or g['rect'].x0 > 900: continue
        col = tuple(round(x,2) for x in g['color'])
        for it in g['items']:
            if it[0] == 'qu' and col == (0.33,0.33,0.33):
                q = it[1]; pts = np.array([M(p.x,p.y) for p in (q.ul,q.ur,q.lr,q.ll)])
                d = pts.max(0)-pts.min(0)
                if 0.5 < max(d) < 1.2 and min(d) < 0.1: leaves.append(pts)
            elif it[0] == 'c' and col in ((0.39,0.39,0.4),(0.33,0.33,0.33)):
                arcs.append((M(it[1].x,it[1].y), M(it[4].x,it[4].y)))
    doors = []
    for lf in leaves:
        c0, c1 = lf.min(0), lf.max(0)
        long_axis = 0 if (c1-c0)[0] > (c1-c0)[1] else 1
        mid = (c0+c1)/2
        e1 = mid.copy(); e1[long_axis] = c0[long_axis]
        e2 = mid.copy(); e2[long_axis] = c1[long_axis]
        best = None
        for a in arcs:
            for tip in (e1, e2):
                for k in (0, 1):
                    dd = np.linalg.norm(a[k]-tip)
                    if dd < 0.08 and (best is None or dd < best[0]):
                        best = (dd, tip, a[1-k])
        if not best: continue
        _, tip, closed = best
        hinge = e2 if tip is e1 else e1
        doors.append({'hinge': hinge, 'closed': closed, 'tip': tip,
                      'center': (hinge+closed)/2, 'width': float(np.linalg.norm(closed-hinge)),
                      'axis': 'x' if abs(closed[0]-hinge[0]) > abs(closed[1]-hinge[1]) else 'z'})
    return doors

def labels(page):
    ws = words_m(page)
    fracs = []  # (w, h, pos)
    for t, p, w in ws:
        m = re.fullmatch(r'(\d{2,3})/(\d{2,3})', t)
        if m: fracs.append({'w':int(m[1]),'h':int(m[2]),'pos':p,'kind':'door'})
    nums = [(int(t), p, w) for t, p, w in ws if re.fullmatch(r'\d{2,3}', t)]
    for i, (a, pa, wa) in enumerate(nums):
        for b, pb, wb in nums[i+1:]:
            d = pb - pa
            # хоризонтален пар (ротиран текст): лево=ширина, десно=висина
            if abs(d[1]) < 0.03 and 0.15 < abs(d[0]) < 0.35:
                (w_, h_) = (a, b) if d[0] > 0 else (b, a)
                fracs.append({'w':w_,'h':h_,'pos':(pa+pb)/2,'kind':'win'})
            # вертикален пар: горе=ширина, долу=висина
            elif abs(d[0]) < 0.06 and 0.15 < abs(d[1]) < 0.35:
                (w_, h_) = (a, b) if d[1] > 0 else (b, a)
                fracs.append({'w':w_,'h':h_,'pos':(pa+pb)/2,'kind':'win'})
    sills = []
    for t, p, w in ws:
        m = re.fullmatch(r'П=(\d+)', t)
        if m: sills.append({'sill':int(m[1]),'pos':p})
    return fracs, sills

if __name__ == '__main__':
    d = fitz.open(sys.argv[1])
    out = {}
    for pno, name in [(4,'suteren'), (5,'prizemje'), (6,'kat')]:
        page = d[pno-1]
        glass = glass_clusters(page); doors = doors_geom(page); fracs, sills = labels(page)
        res = {'windows': [], 'doors': [], 'unmatched_labels': []}
        used = set()
        for gc in glass:
            c = np.array([(gc['x0']+gc['x1'])/2, (gc['z0']+gc['z1'])/2])
            cands = [(abs(f['w']/100-gc['len'])/max(gc['len'],0.5) + np.linalg.norm(f['pos']-c)/3, i)
                     for i, f in enumerate(fracs) if f['kind']=='win' and np.linalg.norm(f['pos']-c) < 2.5 and i not in used]
            lab = None
            if cands:
                sc, i = min(cands)
                if sc < 0.9: lab = fracs[i]; used.add(i)
            sl = min(sills, key=lambda s: np.linalg.norm(s['pos']-c)) if sills else None
            sill = sl['sill'] if sl and np.linalg.norm(sl['pos']-c) < 1.6 else 0
            res['windows'].append({'center':[round(float(c[0]),3),round(float(c[1]),3)], 'axis':gc['axis'],
                'glass_len_m':round(float(gc['len']),2), 'w_cm':lab['w'] if lab else None, 'h_cm':lab['h'] if lab else None,
                'sill_cm':sill, 'label_found': lab is not None})
        for dr in doors:
            cands = [(np.linalg.norm(f['pos']-dr['center']), i) for i, f in enumerate(fracs) if f['kind']=='door']
            lab = None
            if cands:
                dist, i = min(cands)
                if dist < 1.6: lab = fracs[i]; used.add(i)
            res['doors'].append({'center':[round(float(dr['center'][0]),3),round(float(dr['center'][1]),3)], 'axis':dr['axis'],
                'leaf_w_m':round(dr['width'],2), 'hinge':[round(float(v),3) for v in dr['hinge']],
                'w_cm':lab['w'] if lab else None,'h_cm':lab['h'] if lab else None})
        for i, f in enumerate(fracs):
            if i not in used and f['kind']=='door':
                res['unmatched_labels'].append({'w':f['w'],'h':f['h'],'pos':[round(float(v),2) for v in f['pos']]})
        out[name] = res
        print('==', name)
        for w in res['windows']: print(' WIN', w)
        for w in res['doors']: print(' DOOR', w)
        for w in res['unmatched_labels']: print(' UNMATCHED', w)
    json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
