"""Фаза 2, чекор 2: наоѓа дупликати и исечоци меѓу сите извадени слики.
Метод: ORB карактеристики + RANSAC хомографија (наоѓа и исечоци/различна размера).
Пар со >= MIN_INL совпаднати точки = иста слика (или исечок од неа)."""
import cv2, json, os, numpy as np, itertools
ROOT = os.path.join(os.path.dirname(__file__), '..')
RAW = os.path.join(ROOT, 'work', 'raw')
inv = [i for i in json.load(open(os.path.join(ROOT, 'work', 'raw_inventory.json'), encoding='utf-8')) if i['file']]
orb = cv2.ORB_create(1500)
feat = {}
for i in inv:
    if i['w'] > 5000: continue                      # ситуација 11844px, посебно
    im = cv2.imdecode(np.fromfile(os.path.join(RAW, i['file']), np.uint8), cv2.IMREAD_GRAYSCALE)
    s = 900 / max(im.shape); im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    i['std'] = float(im.std()); i['mean'] = float(im.mean())
    kp, des = orb.detectAndCompute(im, None)
    feat[i['file']] = (kp, des, im.shape)
bf = cv2.BFMatcher(cv2.NORM_HAMMING)
def inliers(a, b):
    ka, da, _ = feat[a]; kb, db, _ = feat[b]
    if da is None or db is None or len(ka) < 20 or len(kb) < 20: return 0, None
    m = [p[0] for p in bf.knnMatch(da, db, k=2) if len(p) == 2 and p[0].distance < 0.75 * p[1].distance]
    if len(m) < 12: return len(m), None
    A = np.float32([ka[x.queryIdx].pt for x in m]); B = np.float32([kb[x.trainIdx].pt for x in m])
    H, mask = cv2.findHomography(A, B, cv2.RANSAC, 4.0)
    return (int(mask.sum()) if mask is not None else 0), H
names = list(feat)
pairs = []
for a, b in itertools.combinations(names, 2):
    n, H = inliers(a, b)
    if n >= 40:
        # размерен фактор од хомографијата (колкав дел е A во B)
        sc = float(np.sqrt(abs(np.linalg.det(H[:2, :2])))) if H is not None else None
        pairs.append({'a': a, 'b': b, 'inliers': n, 'scale_a_in_b': round(sc, 3) if sc else None})
json.dump({'pairs': pairs, 'stats': {i['file']: {'std': round(i.get('std', 0), 1), 'mean': round(i.get('mean', 0), 1)} for i in inv}},
          open(os.path.join(ROOT, 'work', 'duplicates.json'), 'w', encoding='utf-8'), indent=1)
print('пара:', len(pairs))
for p in sorted(pairs, key=lambda p: p['a']): print(p)
print('ниска варијанса (празни?):', [(k, round(v[2][0])) for k, v in []])
print([ (i['file'], round(i['std'],1)) for i in inv if i.get('std', 99) < 25])
