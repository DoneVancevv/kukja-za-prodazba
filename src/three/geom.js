/** Мали помошни функции за геометрија. Сите координати во метри, (x, y, z) како во data/house.json. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Собира геометрии по материјал и ги спојува во по една мрежа (многу помалку draw calls). */
export class Bucket {
  constructor() { this.map = new Map(); }
  add(material, geometry) {
    if (!this.map.has(material)) this.map.set(material, []);
    this.map.get(material).push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  /** @returns {THREE.Group} */
  build({ castShadow = true, receiveShadow = true } = {}) {
    const g = new THREE.Group();
    for (const [mat, list] of this.map) {
      if (!list.length) continue;
      const geo = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(geo, mat);
      const transparent = mat.transparent;
      mesh.castShadow = castShadow && !transparent;
      mesh.receiveShadow = receiveShadow && !transparent;
      g.add(mesh);
    }
    this.map.clear();
    return g;
  }
}

/** Кутија од (x0,y0,z0) до (x1,y1,z1). */
export function box(x0, y0, z0, x1, y1, z1) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** Кутија со центар (x, z), ширина w (по x), длабочина d (по z), ротирана rot степени, од y0 до y1. */
export function boxAt(x, z, w, d, y0, y1, rot = 0) {
  const g = new THREE.BoxGeometry(w, y1 - y0, d);
  g.translate(0, (y0 + y1) / 2, 0);
  g.rotateY(rot * Math.PI / 180);       // rot=90: предната страна (+z) гледа кон +x
  g.translate(x, 0, z);
  return g;
}

export function cylAt(x, z, r, y0, y1, seg = 24, rTop = r) {
  const g = new THREE.CylinderGeometry(rTop, r, y1 - y0, seg);
  g.translate(x, (y0 + y1) / 2, z);
  return g;
}

/** Полигон [[x,z],...] -> THREE.Shape во рамнината (x, -z), за rotateX(-PI/2). */
export function shapeFromPoly(outer, holes = []) {
  const s = new THREE.Shape(outer.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  return s;
}

/** Хоризонтална површина (под) на висина y. UV = метри. */
export function flatPoly(outer, y, holes = []) {
  const g = new THREE.ShapeGeometry(shapeFromPoly(outer, holes));
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/** Плоча (екструзија) од yBottom до yTop. */
export function slabPoly(outer, holes, yBottom, yTop) {
  const g = new THREE.ExtrudeGeometry(shapeFromPoly(outer, holes), { depth: yTop - yBottom, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, yBottom, 0);
  return g;
}

export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function polyArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(a / 2);
}

export function polyCentroid(poly) {
  let x = 0, z = 0;
  for (const p of poly) { x += p[0]; z += p[1]; }
  return [x / poly.length, z / poly.length];
}
