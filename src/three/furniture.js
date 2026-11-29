/**
 * Едноставен, елегантен мебел (без фотореализам) според data/furniture.json.
 * Секој предмет се црта во локални координати: центар (0,0), предна страна кон +z, под на y=0.
 * Потоа се ротира (rot) и се поместува на (x, y_под, z).
 */
import * as THREE from 'three';
import { box, cylAt } from './geom.js';

const NO_BLOCK = new Set(['rug', 'pendant']);

export function buildFurniture(items, y0, yCeil, bucket, M, lampPoints) {
  for (const it of items) {
    const parts = [];
    const P = (mat, geo) => parts.push([mat, geo]);
    const w = it.w ?? 0.6, d = it.d ?? 0.6, hw = w / 2, hd = d / 2;
    const H = yCeil - y0;
    switch (it.type) {
      case 'rug': P(M.fabric, box(-hw, 0.004, -hd, hw, 0.014, hd)); break;
      case 'sofa':
      case 'sofa_l':
        P(M.fabric, box(-hw, 0.1, -hd, hw, 0.42, hd));                    // седиште
        P(M.fabric, box(-hw, 0.1, -hd, hw, 0.78, -hd + 0.22));            // наслон (назад = -z)
        P(M.fabric, box(-hw, 0.1, -hd, -hw + 0.2, 0.6, hd));
        P(M.fabric, box(hw - 0.2, 0.1, -hd, hw, 0.6, hd));
        P(M.metal, box(-hw + 0.05, 0, -hd + 0.05, hw - 0.05, 0.1, hd - 0.05));
        if (it.type === 'sofa_l') P(M.fabric, box(hw - 0.95, 0.1, hd, hw, 0.42, hd + 0.9));
        break;
      case 'armchair':
        P(M.fabric, box(-hw, 0.1, -hd, hw, 0.42, hd));
        P(M.fabric, box(-hw, 0.1, -hd, hw, 0.8, -hd + 0.18));
        P(M.walnut, box(-hw + 0.05, 0, -hd + 0.05, hw - 0.05, 0.1, hd - 0.05));
        break;
      case 'tv_wall':
        P(M.oakFurn, box(-hw, 0, -hd, hw, H, -hd + 0.08));                // дабов панел до плафон
        P(M.whiteGloss, box(-hw + 0.1, 0.18, -hd + 0.08, hw - 0.1, 0.5, hd));
        P(M.metal, box(-0.75, 1.05, -hd + 0.08, 0.75, 1.9, -hd + 0.12));  // ТВ
        break;
      case 'coffee_round': P(M.stoneWhite, cylAt(0, 0, hw, 0.32, 0.38, 32)); P(M.oakFurn, cylAt(0, 0, hw * 0.4, 0, 0.32, 20)); break;
      case 'fire_table': P(M.stone, cylAt(0, 0, hw, 0, 0.4, 32)); P(M.fire, cylAt(0, 0, hw * 0.5, 0.4, 0.44, 24)); break;
      case 'fireplace':
        P(M.stoneWhite, box(-hw, 0, -hd, hw, H, hd));                     // мермерен столб
        P(M.metal, box(-hw * 0.7, 0.35, hd - 0.02, hw * 0.7, 0.85, hd + 0.005));
        P(M.fire, box(-hw * 0.6, 0.4, hd, hw * 0.6, 0.58, hd + 0.01));
        break;
      case 'plant':
        P(M.stone, cylAt(0, 0, 0.22, 0, 0.45, 16, 0.26));
        P(M.green, new THREE.IcosahedronGeometry(0.42, 0).translate(0, 1.05, 0));
        P(M.green, new THREE.IcosahedronGeometry(0.3, 0).translate(0.12, 1.45, 0.05));
        P(M.walnut, cylAt(0, 0, 0.03, 0.45, 0.9, 6));
        break;
      case 'dining': {
        P(M.oakFurn, box(-hw, 0.72, -hd, hw, 0.76, hd));
        P(M.metal, box(-0.05, 0, -hd + 0.3, 0.05, 0.72, -hd + 0.4));
        P(M.metal, box(-0.05, 0, hd - 0.4, 0.05, 0.72, hd - 0.3));
        const n = Math.max(2, Math.round(d / 0.7));
        for (let k = 0; k < n; k++) {
          const zz = -hd + (k + 0.5) * (d / n);
          for (const s of [-1, 1]) chair(P, M, s * (hw + 0.3), zz, s > 0 ? -Math.PI / 2 : Math.PI / 2);
        }
        break;
      }
      case 'chair': chair(P, M, 0, 0, 0); break;
      case 'pendant':
        P(M.metal, box(-0.005, H - 0.55, -0.005, 0.005, H, 0.005));
        P(M.lamp, cylAt(0, 0, 0.25, H - 0.65, H - 0.55, 24, 0.12));
        lampPoints.push({ floor: it.floor, room: it.room, x: it.x, y: y0 + H - 0.75, z: it.z, area: 0, pendant: true });
        break;
      case 'island':
        P(M.stoneWhite, box(-hw, 0, -hd, hw, 0.9, hd));
        P(M.stoneWhite, box(-hw - 0.05, 0.9, -hd - 0.05, hw + 0.05, 0.94, hd + 0.3));
        break;
      case 'stools': {
        const n = Math.max(2, Math.round(w / 0.6));
        for (let k = 0; k < n; k++) { const xx = -hw + (k + 0.5) * (w / n); P(M.fabric, cylAt(xx, 0, 0.19, 0.62, 0.7, 16)); P(M.metal, cylAt(xx, 0, 0.02, 0, 0.62, 6)); }
        break;
      }
      case 'counter':
        P(M.whiteGloss, box(-hw, 0.1, -hd, hw, 0.88, hd));
        P(M.stoneWhite, box(-hw, 0.88, -hd, hw, 0.92, hd + 0.02));
        P(M.whiteGloss, box(-hw, 1.5, -hd, hw, 2.3, -hd + 0.35));
        break;
      case 'tall_units': P(M.oakFurn, box(-hw, 0, -hd, hw, Math.min(2.6, H - 0.05), hd)); P(M.metal, box(-0.45, 0.05, hd, 0.45, 2.0, hd + 0.01)); break;
      case 'shelves':
        for (let y = 0.35; y < 2.3; y += 0.42) P(M.oakFurn, box(-hw, y, -hd, hw, y + 0.03, hd));
        P(M.whiteGloss, box(-hw, 0, -hd, hw, 2.3, -hd + 0.02));
        break;
      case 'desk': P(M.oakFurn, box(-hw, 0.72, -hd, hw, 0.76, hd)); P(M.whiteGloss, box(hw - 0.45, 0, -hd, hw, 0.72, hd)); P(M.metal, box(-hw, 0, -0.02, -hw + 0.04, 0.72, 0.02)); break;
      case 'wc': P(M.whiteGloss, box(-0.18, 0.2, -0.28, 0.18, 0.42, 0.28)); P(M.whiteGloss, box(-0.25, 0.3, -0.36, 0.25, 1.1, -0.26)); break;
      case 'vanity': P(M.oakFurn, box(-hw, 0.45, -hd, hw, 0.8, hd)); P(M.stoneWhite, box(-hw, 0.8, -hd, hw, 0.85, hd)); P(M.glass, box(-hw + 0.05, 1.0, -hd, hw - 0.05, 1.9, -hd + 0.02)); break;
      case 'shower': P(M.stoneWhite, box(-hw, 0, -hd, hw, 0.03, hd)); P(M.glass, box(-hw, 0.03, hd - 0.02, hw - 0.1, 2.0, hd)); P(M.metal, cylAt(0, -hd + 0.1, 0.12, 2.05, 2.07, 16)); break;
      case 'bathtub':
        P(M.whiteGloss, box(-hw, 0, -hd, hw, 0.55, hd));
        P(M.marble, box(-hw + 0.08, 0.5, -hd + 0.08, hw - 0.08, 0.551, hd - 0.08));
        break;
      case 'wood_wall':
        P(M.oakFurn, box(-hw, 0, -hd, hw, H, hd));
        P(M.fire, box(-0.5, 0.75, hd, 0.5, 0.85, hd + 0.01));                  // камин во ѕидот (рендер 79)
        break;
      case 'billiard':
        P(M.walnut, box(-hw, 0.1, -hd, hw, 0.76, hd));
        P(M.felt, box(-hw + 0.1, 0.76, -hd + 0.1, hw - 0.1, 0.8, hd - 0.1));
        P(M.walnut, box(-hw, 0, -hd, -hw + 0.25, 0.1, hd)); P(M.walnut, box(hw - 0.25, 0, -hd, hw, 0.1, hd));
        break;
      case 'bar':
        P(M.stoneWhite, box(-hw, 0, -hd, hw, 1.05, hd));
        P(M.oakFurn, box(-hw - 0.05, 1.05, -hd, hw + 0.05, 1.09, hd + 0.2));
        break;
      case 'wine_wall':
        P(M.stoneWhite, box(-hw, 0, -hd, hw, H, -hd + 0.05));
        for (let y = 0.9; y < 2.4; y += 0.38) { P(M.oakFurn, box(-hw + 0.2, y, -hd, hw - 0.2, y + 0.04, hd)); P(M.led, box(-hw + 0.2, y - 0.01, -hd + 0.05, hw - 0.2, y, hd - 0.05)); }
        break;
      case 'sauna_bench':
        P(M.oakFurn, box(-hw, 0, -hd, hw, 0.45, hd));
        P(M.oakFurn, box(-hw, 0.45, -hd, hw, 0.9, -hd + 0.4));
        P(M.led, box(-hw, 0.43, hd, hw, 0.45, hd + 0.01));
        break;
      case 'bed':
        P(M.fabricDark, box(-hw, 0, -hd, hw, 0.3, hd));
        P(M.whiteGloss, box(-hw + 0.03, 0.3, -hd + 0.03, hw - 0.03, 0.5, hd - 0.03));
        P(M.fabric, box(-hw + 0.03, 0.5, -hd + 0.6, hw - 0.03, 0.53, hd - 0.03));
        P(M.fabricDark, box(-hw - 0.05, 0, -hd - 0.1, hw + 0.05, 1.15, -hd));
        break;
      case 'loft_bed':
        P(M.whiteGloss, box(-hw, 1.35, -hd, hw, 1.5, hd));
        P(M.fabric, box(-hw + 0.05, 1.5, -hd + 0.05, hw - 0.05, 1.68, hd - 0.05));
        P(M.whiteGloss, box(-hw, 1.5, hd - 0.03, hw, 2.0, hd));
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P(M.whiteGloss, box(sx * hw - 0.04 * sx - 0.02, 0, sz * hd - 0.02, sx * hw - 0.04 * sx + 0.02, 1.35, sz * hd + 0.02));
        P(M.fabric, box(-hw, 0, -hd, hw, 0.4, hd));
        break;
      case 'nightstand': P(M.oakFurn, box(-0.25, 0.15, -0.2, 0.25, 0.55, 0.2)); P(M.lamp, cylAt(0, 0, 0.1, 0.55, 0.85, 16, 0.07)); break;
      case 'wardrobe':
        P(M.glass, box(-hw, 0.02, hd - 0.02, hw, Math.min(2.6, H - 0.05), hd));
        P(M.walnut, box(-hw, 0, -hd, hw, Math.min(2.6, H - 0.05), hd - 0.04));
        P(M.led, box(-hw, 2.4, hd - 0.05, hw, 2.42, hd - 0.03));
        break;
      case 'pouf': P(M.fabric, cylAt(0, 0, 0.35, 0, 0.42, 24)); break;
      case 'laundry': P(M.whiteGloss, box(-hw, 0, -hd, hw, 1.75, hd)); P(M.metal, new THREE.CylinderGeometry(0.2, 0.2, 0.02, 20).rotateX(Math.PI / 2).translate(0, 0.45, hd + 0.01)); break;
      case 'lounger': P(M.fabric, box(-hw, 0.2, -hd, hw, 0.32, hd)); P(M.fabric, box(-hw, 0.32, -hd, hw, 0.75, -hd + 0.15)); P(M.metal, box(-hw, 0, -hd, hw, 0.2, hd)); break;
      case 'car':
        P(M.car, box(-hw, 0.3, -hd, hw, 0.85, hd));
        P(M.car, box(-hw + 0.1, 0.85, -hd + 1.0, hw - 0.1, 1.35, hd - 1.2));
        P(M.glass, box(-hw + 0.12, 0.88, -hd + 0.98, hw - 0.12, 1.33, hd - 1.18));
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P(M.metal, new THREE.CylinderGeometry(0.33, 0.33, 0.22, 16).rotateZ(Math.PI / 2).translate(sx * (hw - 0.1), 0.33, sz * (hd - 0.75)));
        break;
      default:
        console.warn('непознат мебел', it.type);
    }
    const rot = ((it.rot || 0) * Math.PI) / 180;
    for (const [mat, g] of parts) { g.rotateY(rot); g.translate(it.x, y0, it.z); bucket.add(mat, g); }
  }
}

function chair(P, M, x, z, rot) {
  const parts = [box(-0.24, 0.42, -0.24, 0.24, 0.48, 0.24), box(-0.24, 0.48, -0.24, 0.24, 0.9, -0.18)];
  const legs = [box(-0.2, 0, -0.2, -0.17, 0.42, -0.17), box(0.17, 0, -0.2, 0.2, 0.42, -0.17), box(-0.2, 0, 0.17, -0.17, 0.42, 0.2), box(0.17, 0, 0.17, 0.2, 0.42, 0.2)];
  for (const g of parts) { g.rotateY(rot); g.translate(x, 0, z); P(M.fabric, g); }
  for (const g of legs) { g.rotateY(rot); g.translate(x, 0, z); P(M.oakFurn, g); }
}

/** Отпечатоци за судир (ротирани правоаголници) — мебелот не може да се мине. */
export function furnitureFootprints(items) {
  const out = [];
  for (const it of items) {
    if (NO_BLOCK.has(it.type)) continue;
    let w = it.w ?? 0.6, d = it.d ?? 0.6;
    if (it.type === 'plant') { w = d = 0.5; }
    if (it.type === 'dining') { w += 1.0; }
    if (it.type === 'wc') { w = 0.5; d = 0.7; }
    if (it.type === 'nightstand') { w = 0.5; d = 0.4; }
    if (it.type === 'sofa_l') { d += 0.9; }
    out.push({ floor: it.floor, x: it.x, z: it.z, w, d, rot: ((it.rot || 0) * Math.PI) / 180 });
  }
  return out;
}
