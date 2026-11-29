/**
 * Двор според стр. 22/23: контура на парцелата, трева, мулч, бетонски плочи, ограда,
 * летниковец 470x590 и дрвја (R70 кругови).
 * Теренот: фасадите даваат терен кај сутеренот (исток) = -2.85, а гаражата/улицата (запад) е на ±0.00.
 * Помеѓу нив е земен рамномерен наклон — ПРЕТПОСТАВКА (точниот терен не е котиран на основите).
 */
import * as THREE from 'three';
import { Bucket, box, boxAt, cylAt, pointInPoly } from './geom.js';
import { CONFIG } from '../config.js';

const C = CONFIG.colors;
const EXT = { x0: -22, x1: 44, z0: -22, z1: 38 };   // опсег на теренот (m)

export function makeTerrainFn(H, H3) {
  const yE = H.levels.facade_terrain_east, yW = H.levels.prizemje_floor;
  const base = H3.floors.suteren.slab[0].outer;
  const za = 3.5, zb = 10.5;
  return (x, z) => {
    let y = z <= za ? yE : z >= zb ? yW - 0.02 : yE + ((z - za) / (zb - za)) * (yW - 0.02 - yE);
    if (pointInPoly(x, z, base)) y = Math.min(y, yE - 0.3);     // под сутеренот теренот не смее да влезе во куќата
    return y;
  };
}

function surfaceTexture(site) {
  const PX = 12, W = (EXT.x1 - EXT.x0) * PX, Hh = (EXT.z1 - EXT.z0) * PX;
  const c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const g = c.getContext('2d');
  const P = ([x, z]) => [(x - EXT.x0) * PX, (z - EXT.z0) * PX];
  const poly = (pts, fill) => { g.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.fillStyle = fill; g.fill(); };
  g.fillStyle = '#8d9a7c'; g.fillRect(0, 0, W, Hh);                         // околина (не е дел од парцелата)
  g.fillStyle = '#5d5f62'; const [, sz] = P([0, 17.6]); g.fillRect(0, sz, W, 7 * PX);   // улица (запад)
  g.fillStyle = '#b9b5ad'; const [, sw] = P([0, 17.0]); g.fillRect(0, sw, W, 0.6 * PX); // тротоар
  poly(site.plot_outline_xz, '#d6d1c8');                                  // основа на парцелата: плочки/бетон
  const S = site.surfaces_xz;
  for (const p of S.treva || []) poly(p, C.grass);
  for (const p of S.mulc || []) poly(p, C.mulch);
  for (const p of S.betonski_ploci || []) poly(p, C.plates);
  // ситен шум за поприроден изглед
  const img = g.getImageData(0, 0, W, Hh), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildSite(H, H3, mats, terrainY, { mobile }) {
  const site = H.site;
  const group = new THREE.Group(); group.name = 'site';

  // --- терен ---
  const nx = mobile ? 90 : 160, nz = mobile ? 80 : 140;
  const geo = new THREE.PlaneGeometry(EXT.x1 - EXT.x0, EXT.z1 - EXT.z0, nx, nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((EXT.x0 + EXT.x1) / 2, 0, (EXT.z0 + EXT.z1) / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainY(x, z));
    uv.setXY(i, (x - EXT.x0) / (EXT.x1 - EXT.x0), 1 - (z - EXT.z0) / (EXT.z1 - EXT.z0));
  }
  geo.computeVertexNormals();
  const tex = surfaceTexture(site); tex.flipY = true;
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  ground.receiveShadow = !mobile;
  group.add(ground);

  const b = new Bucket();
  // --- ограда (стр. 22 „ограда“): темни летви 1.3 m по контурата на површините за ограда ---
  for (const p of (site.surfaces_xz.ograda || [])) {
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length];
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.4) continue;
      const ang = Math.atan2(bz - az, bx - ax);
      for (let s = 0.05; s < L; s += 0.12) {
        const x = ax + Math.cos(ang) * s, z = az + Math.sin(ang) * s, y = terrainY(x, z);
        b.add(mats.frame, boxAt(x, z, 0.04, 0.04, y, y + 1.3, (-ang * 180) / Math.PI));
      }
    }
  }
  // --- летниковец (стр. 22: 470 x 590) ---
  const pr = H3.site.pergola_rect_xz;
  if (pr) {
    const [x0, z0, x1, z1] = pr, y = terrainY((x0 + x1) / 2, (z0 + z1) / 2), h = 2.8;
    b.add(mats.marble, box(x0, y, z0, x1, y + 0.05, z1));
    for (const [x, z] of [[x0, z0], [x1 - 0.45, z0], [x0, z1 - 0.45], [x1 - 0.45, z1 - 0.45]]) b.add(mats.stone, box(x, y, z, x + 0.45, y + h, z + 0.45));
    b.add(mats.frame, box(x0, y + h, z0, x1, y + h + 0.25, z1).scale(1, 1, 1));
    for (let z = z0 + 0.3; z < z1 - 0.2; z += 0.35) b.add(mats.frame, box(x0 + 0.2, y + h - 0.08, z, x1 - 0.2, y + h, z + 0.12));
    // маса со столици (рендери 120, R4-R5)
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    b.add(mats.oakFurn, boxAt(cx, cz, 1.0, 2.6, y + 0.72, y + 0.77));
    b.add(mats.metal, boxAt(cx, cz, 0.8, 2.2, y, y + 0.72));
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) b.add(mats.fabricDark, boxAt(cx + s * 0.8, cz - 0.95 + k * 0.63, 0.45, 0.45, y, y + 0.48));
    b.add(mats.lamp, box(x0 + 0.5, y + h - 0.12, z0 + 0.5, x1 - 0.5, y + h - 0.1, z0 + 0.6));
  }
  // --- дрвја ---
  for (const [x, z] of H3.site.trees_xz) {
    const y = terrainY(x, z);
    b.add(mats.walnut, cylAt(x, z, 0.12, y, y + 2.0, 8, 0.08));
    b.add(mats.green, new THREE.IcosahedronGeometry(1.2, 1).translate(x, y + 2.7, z));
    b.add(mats.green, new THREE.IcosahedronGeometry(0.85, 1).translate(x + 0.4, y + 3.5, z - 0.2));
  }
  group.add(b.build({ castShadow: !mobile, receiveShadow: !mobile }));
  return { group, ground };
}
