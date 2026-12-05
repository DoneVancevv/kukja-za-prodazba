"""360° панорами за веб: work/360-test/<извор> -> public/images/360/<име>.jpg (4096 px широко, за да работи и на телефони).
Употреба: python -P tools/build_pano.py <извор.png> <име>
Панорамите се AI визуелизации (Higgsfield), не се дел од проектот на архитектите."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src, name = sys.argv[1], sys.argv[2]
out = os.path.join(ROOT, 'public', 'images', '360')
os.makedirs(out, exist_ok=True)
im = Image.open(src).convert('RGB')


def soften_seam(im, band=0.035, k=6):
    """Ги изедначува левиот и десниот раб (каде панорамата се затвора во круг):
    разликата во боја на рабовите се распоредува постепено во појас од band*ширина од двете страни."""
    a = np.asarray(im).astype(np.float32)
    w = a.shape[1]; B = max(8, int(w * band))
    d = a[:, -k:].mean(1) - a[:, :k].mean(1)            # разлика по ред (H x 3)
    d = np.asarray(Image.fromarray(np.clip(d + 128, 0, 255).astype(np.uint8)[:, None, :]).filter(ImageFilter.GaussianBlur(3))).astype(np.float32)[:, 0] - 128
    t = (1 - np.arange(B) / B) ** 2                      # 1 на работ -> 0 навнатре
    a[:, :B] += d[:, None, :] / 2 * t[None, :, None]
    a[:, w - B:] -= d[:, None, :] / 2 * t[::-1][None, :, None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


im = soften_seam(im)
W = 4096
im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
p = os.path.join(out, name + '.jpg')
im.save(p, quality=84, optimize=True, progressive=True)
print(p, im.size, os.path.getsize(p) // 1024, 'KB')
