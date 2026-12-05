"""360° панорами за веб: work/360-test/<извор> -> public/images/360/<име>.jpg (4096 px широко, за да работи и на телефони).
Употреба: python -P tools/build_pano.py <извор.png> <име>
Панорамите се AI визуелизации (Higgsfield), не се дел од проектот на архитектите."""
import os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src, name = sys.argv[1], sys.argv[2]
out = os.path.join(ROOT, 'public', 'images', '360')
os.makedirs(out, exist_ok=True)
im = Image.open(src).convert('RGB')
W = 4096
im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
p = os.path.join(out, name + '.jpg')
im.save(p, quality=84, optimize=True, progressive=True)
print(p, im.size, os.path.getsize(p) // 1024, 'KB')
