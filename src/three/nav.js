/**
 * Шетање „од соба во соба“: во секоја просторија на подот има стрелки со името на соседните
 * простории. Клик на стрелка -> камерата мазно „лизга“ низ вратата (или по скалите) до другата соба.
 * Наоколу се гледа со влечење (глувче / прст). Нема WASD.
 *
 * Соседи = простории до кои патеката (A* по маската) не минува низ трета просторија
 * (скалишното јадро се смета за дел од ходникот). Ходниците се поврзани со скалите меѓу катовите.
 */
import * as THREE from 'three';
import { pointInPoly, polyCentroid } from './geom.js';

export class RoomNav {
  constructor({ H, walker, tour, eye }) {
    this.walker = walker; this.tour = tour; this.eye = eye;
    this.floorY = Object.fromEntries(H.floors.map((f) => [f.id, f.floor_y]));
    this.order = H.floors.map((f) => f.id);
    this.rooms = {};                                   // по кат: [{id, num, polygon}]
    this.nodes = new Map();
    for (const f of H.floors) {
      this.rooms[f.id] = f.rooms.filter((r) => r.polygon).map((r) => ({ id: r.id, num: r.num, polygon: r.polygon, open: r.boundary === 'approximate_open_plan' }));
      for (const r of f.rooms) {
        if (!r.polygon || r.num === '2' || r.part_of) continue;
        const xz = walker.snapClear(f.id, r.label_xz[0], r.label_xz[1]);
        this.nodes.set(r.id, { id: r.id, num: r.num, name: r.name, area: r.area_m2, kind: r.kind, floor: f.id, xz, center: polyCentroid(r.polygon) });
      }
    }
    this.cache = new Map();
  }

  /** Насока на погледот кон најотворениот дел од просторијата (не во ѕид). */
  openYaw(node) {
    let best = 0, bd = -1;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 16) {
      const dx = Math.sin(a), dz = Math.cos(a); let d = 0;
      while (d < 10 && this.walker.free(node.floor, node.xz[0] + dx * d, node.xz[1] + dz * d)) d += 0.1;
      const toC = Math.cos(a - Math.atan2(node.center[0] - node.xz[0], node.center[1] - node.xz[1]));
      const score = d + 0.8 * toC;                         // благо предност кон центарот на собата
      if (score > bd) { bd = score; best = a; }
    }
    return best;
  }

  roomById(fid, id) { return this.rooms[fid].find((r) => r.id === id); }

  roomAt(fid, x, z) {
    for (const r of this.rooms[fid]) if (pointInPoly(x, z, r.polygon)) return r;
    return null;
  }

  /** Соседи на просторијата: [{node, route, anchor:Vector3, dir:Vector3, stairs:'up'|'down'|null}] */
  neighbors(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const A = this.nodes.get(id), out = [];
    for (const B of this.nodes.values()) {
      if (B.id === id) continue;
      let stairs = null;
      if (B.floor !== A.floor) {
        const da = this.order.indexOf(B.floor) - this.order.indexOf(A.floor);
        if (Math.abs(da) !== 1 || A.num !== '1' || B.num !== '1') continue;   // скали: само ходник <-> ходник
        stairs = da > 0 ? 'up' : 'down';
      }
      const route = this.tour.plan(A.floor, A.xz, B.floor, B.xz);
      if (!stairs) {
        // дозволено е да се „закачи“ агол на трета просторија (до ~0.5 m), но не и да се мине низ неа
        // отворениот простор (дневна/трпезарија/кујна) нема ѕидови меѓу себе -> „проѕирен“
        const openAB = this.roomById(A.floor, A.id)?.open && this.roomById(A.floor, B.id)?.open;
        let other = 0;
        for (const p of route.pts) {
          const r = this.roomAt(A.floor, p.x, p.z);
          if (r && r.id !== A.id && r.id !== B.id && r.num !== '2' && !(openAB && r.open)) other++;
        }
        if (other > 5) continue;
      }
      // стрелката: на патеката, ~2.4 m пред посетителот (за да се гледа и на тесен екран)
      const s = Math.min(2.4, route.length * 0.55);
      const anchor = this.tour.at(route, s), ahead = this.tour.at(route, s + 0.4);
      const dir = ahead.clone().sub(anchor).setY(0);
      if (dir.lengthSq() < 1e-6) dir.set(B.center[0] - A.xz[0], 0, B.center[1] - A.xz[1]);
      dir.normalize();
      anchor.y = this.floorY[A.floor] + 0.35;
      out.push({ node: B, route, anchor, dir, stairs, floorName: this.floorNames?.[B.floor] });
    }
    this.cache.set(id, out);
    return out;
  }
}

/** Стрелки како HTML копчиња (пристапни, лесно се кликаат и на мобилен), поставени во 3D. */
export class ArrowLayer {
  constructor(parent, onGo, labels) {
    this.el = document.createElement('div');
    this.el.className = 'v-arrows';
    parent.appendChild(this.el);
    this.onGo = onGo; this.labels = labels; this.items = [];
  }
  set(neigh) {
    this.el.innerHTML = '';
    this.items = neigh.map((n) => {
      const b = document.createElement('button');
      b.className = 'v-arrow';
      const txt = n.stairs ? `${n.stairs === 'up' ? '↑' : '↓'} ${n.floorName}` : n.node.name;
      b.innerHTML = `<span class="v-arrow-chev" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 12h14M12 5.5l6.5 6.5-6.5 6.5" fill="none" stroke="#1d1c1a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="v-arrow-txt">${txt}</span>`;
      b.setAttribute('aria-label', `${this.labels.goTo} ${txt}`);
      b.onclick = (e) => { e.stopPropagation(); this.onGo(n); };
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.el.appendChild(b);
      return { n, b, chev: b.firstChild };
    });
  }
  hide(v) { this.el.classList.toggle('off', v); }
  update(camera, W, Hh) {
    const placed = [];
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    const M = 48;                                            // маргина од работ на екранот
    for (const it of this.items) {
      p.copy(it.n.anchor).project(camera);
      q.copy(it.n.anchor).addScaledVector(it.n.dir, 0.5).project(camera);
      const behind = p.z > 1;
      let x = (p.x * 0.5 + 0.5) * W, y = (-p.y * 0.5 + 0.5) * Hh;
      let ang = Math.atan2(-(q.y - p.y) * Hh, (q.x - p.x) * W);
      const out = behind || x < M || x > W - M || y < M || y > Hh - M;
      if (out) {
        // надвор од погледот: стрелката се лепи на работ и покажува кон собата
        let dx = x - W / 2, dy = y - Hh / 2;
        if (behind) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1) dy = 1; }
        const k = Math.min((W / 2 - M) / Math.max(1e-6, Math.abs(dx)), (Hh / 2 - M - 60) / Math.max(1e-6, Math.abs(dy)));
        x = W / 2 + dx * k; y = Hh / 2 + dy * k;
        ang = Math.atan2(dy, dx);
      }
      for (const o of placed) if (Math.abs(o[0] - x) < 100 && Math.abs(o[1] - y) < 38) y = o[1] - 44;
      placed.push([x, y]);
      it.b.classList.toggle('edge', out);
      it.b.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      it.chev.style.transform = `rotate(${ang}rad)`;
    }
  }
}
