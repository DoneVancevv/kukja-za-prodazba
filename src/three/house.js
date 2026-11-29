/**
 * Ја гради куќата од data/house.json (+ data/house3d.json за плочите и исчистените ѕидови).
 * Ѕидовите се правоаголниците извадени од PDF-от (растер 2 cm), висина од под до плафон.
 * Отворите (врати/прозорци) се празнини во ѕидовите; тука се додаваат парапет, надвратник,
 * стакло, рамки и крила.
 */
import * as THREE from 'three';
import { Bucket, box, boxAt, flatPoly, slabPoly, polyCentroid } from './geom.js';
import { floorMaterialFor } from './materials.js';
import { buildFurniture } from './furniture.js';
import { stairDefs, buildStairs, buildStairRail } from './stairs.js';
import { CONFIG } from '../config.js';

const SLAB = 0.25;

/** Дебелина на ѕидот кај отворот: ги бара правоаголниците веднаш до краевите на отворот. */
function wallSpan(o, rects) {
  const along = o.along === 'x';
  const [cx, cz] = o.center_xz, hw = o.width_m / 2;
  let lo = Infinity, hi = -Infinity;
  for (const s of [-1, 1]) {
    const pa = (along ? cx : cz) + s * (hw + 0.06);
    for (let t = -0.45; t <= 0.45; t += 0.02) {
      const pp = (along ? cz : cx) + t;
      const px = along ? pa : pp, pz = along ? pp : pa;
      for (const r of rects) {
        if (px >= r[0] - 0.03 && px <= r[2] + 0.03 && pz >= r[1] - 0.03 && pz <= r[3] + 0.03) {
          lo = Math.min(lo, pp); hi = Math.max(hi, pp); break;
        }
      }
    }
  }
  const c = along ? cz : cx;
  if (!isFinite(lo) || hi - lo < 0.05 || hi - lo > 0.7) return [c - 0.1, c + 0.1];
  return [lo, hi];
}

/** Кутија во отворот: a0..a1 по должина, по дебелина t0..t1, висина y0..y1 */
function openingBox(o, a0, a1, t0, t1, y0, y1) {
  return o.along === 'x' ? box(a0, y0, t0, a1, y1, t1) : box(t0, y0, a0, t1, y1, a1);
}

export function buildHouse(H, H3, FURN, mats, { mobile }) {
  const root = new THREE.Group();
  const floors = {};
  const lampPoints = [];
  const defs = stairDefs(H.levels);
  const floorIds = H.floors.map((f) => f.id);

  H.floors.forEach((f, fi) => {
    const g = new THREE.Group(); g.name = f.id;
    const b = new Bucket();
    const y0 = f.floor_y, y1 = f.ceiling_y;
    const d3 = H3.floors[f.id];
    const rects = d3.walls_clean;

    // --- плоча (под од долу = плафон на долниот кат) ---
    const below = fi === 0 ? 0.35 : SLAB;
    for (const p of d3.slab) b.add(mats.ceiling, slabPoly(p.outer, p.holes, y0 - below, y0 - 0.002));

    // --- подови по просторија (посебни мрежи за кликање во dollhouse) ---
    const rooms = [];
    for (const r of f.rooms) {
      if (!r.polygon) continue;
      const mesh = new THREE.Mesh(flatPoly(r.polygon, y0 + 0.002), floorMaterialFor(r, mats));
      mesh.receiveShadow = true;
      mesh.userData = { room: r, floor: f };
      g.add(mesh);
      rooms.push({ room: r, mesh });
      // светилка на плафон (ноќе свети) во секоја внатрешна просторија
      if (r.kind === 'room' && r.label_xz) {
        const [lx, lz] = r.label_xz;
        b.add(mats.lamp, new THREE.CylinderGeometry(0.16, 0.16, 0.02, 20).translate(lx, y1 - 0.012, lz));
        lampPoints.push({ floor: f.id, room: r.id, x: lx, y: y1 - 0.25, z: lz, area: r.area_m2 });
      }
    }

    // --- ѕидови ---
    for (const [x0, z0, x1, z1] of rects) b.add(mats.wall, box(x0, y0, z0, x1, y1, z1));
    if (!CONFIG.model.demolishWallRemoved) for (const [x0, z0, x1, z1] of f.walls_to_demolish) b.add(mats.wall, box(x0, y0, z0, x1, y1, z1));

    // --- прозорци ---
    for (const w of f.windows) {
      const [t0, t1] = wallSpan(w, rects);
      const tm = (t0 + t1) / 2;
      const c = w.along === 'x' ? w.center_xz[0] : w.center_xz[1];
      const a0 = c - w.width_m / 2, a1 = c + w.width_m / 2;
      let sill = w.sill_m, hgt = w.height_m;
      if (w.type === 'glass_partition') { sill = 0; hgt = y1 - y0; }
      if (sill == null || hgt == null) { sill = CONFIG.model.unknownWindow.sill; hgt = CONFIG.model.unknownWindow.height; }
      const top = Math.min(y0 + sill + hgt, y1);
      if (sill > 0) b.add(mats.wall, openingBox(w, a0, a1, t0, t1, y0, y0 + sill));
      if (top < y1 - 0.01) b.add(mats.wall, openingBox(w, a0, a1, t0, t1, top, y1));
      b.add(mats.glass, openingBox(w, a0, a1, tm - 0.012, tm + 0.012, y0 + sill, top));
      // рамка (темна, како на фасадите)
      const F = 0.05;
      b.add(mats.frame, openingBox(w, a0, a1, tm - 0.035, tm + 0.035, top - F, top));
      b.add(mats.frame, openingBox(w, a0, a1, tm - 0.035, tm + 0.035, y0 + sill, y0 + sill + F));
      b.add(mats.frame, openingBox(w, a0, a0 + F, tm - 0.035, tm + 0.035, y0 + sill, top));
      b.add(mats.frame, openingBox(w, a1 - F, a1, tm - 0.035, tm + 0.035, y0 + sill, top));
      if (w.width_m > 2.2) {                               // поделба на големите стакла
        const n = Math.round(w.width_m / 1.4);
        for (let k = 1; k < n; k++) { const a = a0 + (k * (a1 - a0)) / n; b.add(mats.frame, openingBox(w, a - 0.025, a + 0.025, tm - 0.03, tm + 0.03, y0 + sill, top)); }
      }
    }

    // --- врати ---
    for (const d of f.doors) {
      const [t0, t1] = wallSpan(d, rects);
      const tm = (t0 + t1) / 2;
      const c = d.along === 'x' ? d.center_xz[0] : d.center_xz[1];
      const a0 = c - d.width_m / 2, a1 = c + d.width_m / 2;
      const top = Math.min(y0 + (d.height_m || 2.12), y1);
      if (top < y1 - 0.01) b.add(mats.wall, openingBox(d, a0 - 0.05, a1 + 0.05, t0, t1, top, y1));
      if (d.type === 'garage') {
        b.add(mats.garage, openingBox(d, a0, a1, tm - 0.04, tm + 0.04, y0, top));
      } else if (d.type === 'fixed_glass' || d.type === 'glass') {
        if (d.type === 'fixed_glass') b.add(mats.glass, openingBox(d, a0, a1, tm - 0.012, tm + 0.012, y0, top));
        b.add(mats.frame, openingBox(d, a0, a1, tm - 0.03, tm + 0.03, top - 0.04, top));
      } else if (d.hinge_xz && d.swing_to_xz) {
        // крило во отворена положба, како што е нацртано на основата
        const [hx, hz] = d.hinge_xz, [sx, sz] = d.swing_to_xz;
        const L = Math.hypot(sx - hx, sz - hz), ang = Math.atan2(sz - hz, sx - hx);
        const leaf = new THREE.BoxGeometry(L, top - y0 - 0.01, 0.04);
        leaf.translate(L / 2, (top + y0) / 2, 0); leaf.rotateY(-ang); leaf.translate(hx, 0, hz);
        b.add(mats.doorLeaf, leaf);
      }
    }

    // --- рабови на тераси: стаклена ограда ---
    for (const line of (H3.slab_edges[f.id] || [])) {
      for (let i = 0; i < line.length - 1; i++) {
        const [ax, az] = line[i], [bx, bz] = line[i + 1];
        const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
        const pane = new THREE.BoxGeometry(L, 1.0, 0.02); pane.translate(L / 2, y0 + 0.5, 0); pane.rotateY(-ang); pane.translate(ax, 0, az);
        b.add(mats.glass, pane);
        const rail = new THREE.BoxGeometry(L, 0.04, 0.05); rail.translate(L / 2, y0 + 1.0, 0); rail.rotateY(-ang); rail.translate(ax, 0, az);
        b.add(mats.frame, rail);
      }
    }

    // --- скали (припаѓаат на долниот кат) ---
    for (const s of defs) if (s.from === f.id) buildStairs(s, b, mats, { box });
    if (f.id !== 'suteren') buildStairRail(y0, b, mats, { box });

    // --- мебел ---
    buildFurniture(FURN.items.filter((it) => it.floor === f.id), y0, y1, b, mats, lampPoints);

    g.add(b.build({ castShadow: !mobile, receiveShadow: !mobile }));
    root.add(g);
    floors[f.id] = { group: g, index: fi, y: y0, ceilY: y1, rooms, data: f };
  });

  // --- покрив: плоча над катот + атика (фасади: +5.90 / +7.10) ---
  const roof = new THREE.Group(); roof.name = 'roof';
  const rb = new Bucket();
  const kat = H.floors[H.floors.length - 1];
  const roofTop = H.levels.roof_slab_top_approx, parTop = H.levels.parapet_top;
  for (const p of H3.roof) {
    rb.add(mats.ceiling, slabPoly(p.outer, p.holes, kat.ceiling_y, roofTop));
    const o = p.outer;
    for (let i = 0; i < o.length; i++) {
      const [ax, az] = o[i], [bx, bz] = o[(i + 1) % o.length];
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
      const ang = Math.atan2(bz - az, bx - ax);
      const wall = new THREE.BoxGeometry(L + 0.2, parTop - roofTop, 0.2);
      wall.translate(L / 2, (parTop + roofTop) / 2, 0); wall.rotateY(-ang); wall.translate(ax, 0, az);
      rb.add(mats.facade, wall);
    }
  }
  roof.add(rb.build({ castShadow: !mobile, receiveShadow: false }));
  root.add(roof);

  return { root, floors, roof, lampPoints, floorIds, stairDefs: defs };
}

export { polyCentroid };
