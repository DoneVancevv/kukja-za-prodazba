"""Фаза 2, чекор 2б: за секој кандидат-пар ја израмнува сликата A врз B (хомографија)
и мери пиксел-разлика. Мала разлика = ист рендер (или исечок). Голема = друга варијанта
(на пр. ден/ноќ од иста камера) -> се задржуваат двете."""
import cv2, json, os, numpy as np
ROOT = os.path.join(os.path.dirname(__file__), '..'); RAW = os.path.join(ROOT, 'work', 'raw')
D = json.load(open(os.path.join(ROOT, 'work', 'duplicates.json')))
def load(f, s=900):
    im = cv2.imdecode(np.fromfile(os.path.join(RAW, f), np.uint8), cv2.IMREAD_COLOR)
    k = s / max(im.shape[:2]); return cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
orb = cv2.ORB_create(4000); bf = cv2.BFMatcher(cv2.NORM_HAMMING)
for p in D['pairs']:
    A, B = load(p['a']), load(p['b'])
    ka, da = orb.detectAndCompute(cv2.cvtColor(A, 6), None); kb, db = orb.detectAndCompute(cv2.cvtColor(B, 6), None)
    m = [x[0] for x in bf.knnMatch(da, db, k=2) if len(x) == 2 and x[0].distance < .75 * x[1].distance]
    H, _ = cv2.findHomography(np.float32([ka[x.queryIdx].pt for x in m]), np.float32([kb[x.trainIdx].pt for x in m]), cv2.RANSAC, 3.0)
    W = cv2.warpPerspective(A, H, (B.shape[1], B.shape[0]))
    mask = cv2.warpPerspective(np.full(A.shape[:2], 255, np.uint8), H, (B.shape[1], B.shape[0])) > 0
    mask = cv2.erode(mask.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    cov_b = mask.mean()                                          # колку од B покрива A
    diff = float(np.abs(W.astype(int) - B.astype(int))[mask].mean()) if mask.any() else 999
    p['diff'] = round(diff, 1); p['cover_b'] = round(float(cov_b), 2)
    p['verdict'] = 'same' if diff < 12 else ('similar' if diff < 25 else 'variant')
json.dump(D, open(os.path.join(ROOT, 'work', 'duplicates.json'), 'w'), indent=1)
for p in D['pairs']: print(f"{p['a']:16} {p['b']:16} inl={p['inliers']:5} sc={p['scale_a_in_b']} diff={p['diff']:6} covB={p['cover_b']} {p['verdict']}")
