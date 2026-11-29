/**
 * Водена тура: камерата полека оди од влезот низ секоја просторија (редослед во config.js),
 * по вистинските врати и скали (A* по маската за одење), и застанува со етикета: име, m², реченица.
 */
import * as THREE from 'three';
import { stairWaypoints } from './stairs.js';
import { CONFIG } from '../config.js';

export class Tour {
  constructor({ walker, H, defs, eye }) {
    this.walker = walker; this.defs = defs; this.eye = eye;
    this.floorY = Object.fromEntries(H.floors.map((f) => [f.id, f.floor_y]));
    this.order = H.floors.map((f) => f.id);
    const rooms = new Map(); for (const f of H.floors) for (const r of f.rooms) rooms.set(r.id, { ...r, floor: f.id });
    this.stops = CONFIG.tour.filter((s) => rooms.has(s.room)).map((s) => {
      const r = rooms.get(s.room);
      const p = walker.snapClear(r.floor, r.label_xz[0], r.label_xz[1]);
      // центар на просторијата (за насоката на погледот при скок)
      const c = r.polygon.reduce((a, q) => [a[0] + q[0] / r.polygon.length, a[1] + q[1] / r.polygon.length], [0, 0]);
      return { ...s, name: r.name, area: r.area_m2, floor: r.floor, xz: p, center: c };
    });
    this.routes = [];                       // routes[i] = патека од стоп i-1 до стоп i
    this.i = 0; this.phase = 'stop'; this.s = 0; this.wait = 0; this.paused = false; this.done = false;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.yaw = 0;
  }

  /** Густа 3D патека (x, y_стапала, z) меѓу две точки, можно на различни катови. */
  plan(fa, a, fb, b) {
    const pts = [];
    const pushPath = (fid, p, q) => {
      for (const xz of this.walker.path(fid, p, q)) pts.push([xz[0], xz[1]]);
    };
    let fid = fa, cur = a;
    while (fid !== fb) {
      const up = this.order.indexOf(fb) > this.order.indexOf(fid);
      const s = up ? this.defs.find((d) => d.from === fid) : this.defs.find((d) => d.to === fid);
      let wp = stairWaypoints(s); if (!up) wp = wp.slice().reverse();
      pushPath(fid, cur, this.walker.snap(fid, ...wp[0]));
      for (const p of wp.slice(1)) pts.push(p);
      fid = up ? s.to : s.from; cur = this.walker.snap(fid, ...wp[wp.length - 1]);
    }
    pushPath(fid, cur, b);
    // згуснување на 0.1 m и висина од подот/скалите
    const dense = []; let y = this.floorY[fa];
    for (let k = 0; k < pts.length - 1; k++) {
      const [x0, z0] = pts[k], [x1, z1] = pts[k + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 0.1));
      for (let j = 0; j < n; j++) {
        const x = x0 + ((x1 - x0) * j) / n, z = z0 + ((z1 - z0) * j) / n;
        const g = this.walker.groundAt(x, z, y); if (g !== null) y = g;
        dense.push(new THREE.Vector3(x, y, z));
      }
    }
    dense.push(new THREE.Vector3(pts[pts.length - 1][0], this.floorY[fb], pts[pts.length - 1][1]));
    // мазнење на аглите (подвижен просек)
    const sm = dense.map((p, i) => {
      if (i < 3 || i > dense.length - 4) return p.clone();
      const q = new THREE.Vector3(); for (let k = -3; k <= 3; k++) q.add(dense[i + k]); return q.multiplyScalar(1 / 7);
    });
    const cum = [0]; for (let k = 1; k < sm.length; k++) cum.push(cum[k - 1] + sm[k].distanceTo(sm[k - 1]));
    return { pts: sm, cum, length: cum[cum.length - 1] };
  }

  route(i) {
    if (i === 0) return null;
    if (!this.routes[i]) { const A = this.stops[i - 1], B = this.stops[i]; this.routes[i] = this.plan(A.floor, A.xz, B.floor, B.xz); }
    return this.routes[i];
  }

  at(route, s) {
    const { pts, cum } = route; s = THREE.MathUtils.clamp(s, 0, route.length);
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m; else hi = m; }
    const t = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    return pts[lo].clone().lerp(pts[hi], t);
  }

  start(camera) {
    this.i = 0; this.phase = 'stop'; this.wait = 0; this.done = false; this.paused = false;
    const st = this.stops[0];
    this.pos.set(st.xz[0], this.floorY[st.floor], st.xz[1]);
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir); this.yaw = Math.atan2(dir.x, dir.z);
    // ако камерата е надвор, гледај кон дневната
    this.yaw = Math.atan2(4.6 - st.xz[0], 1.9 - st.xz[1]);
    this.route(1);
  }

  jump(i) {
    this.i = THREE.MathUtils.clamp(i, 0, this.stops.length - 1);
    const st = this.stops[this.i];
    this.pos.set(st.xz[0], this.floorY[st.floor], st.xz[1]);
    const dx = st.center[0] - st.xz[0], dz = st.center[1] - st.xz[1];
    if (dx * dx + dz * dz > 0.5) this.yaw = Math.atan2(dx, dz);
    this.phase = 'stop'; this.wait = 0; this.done = false;
  }
  next() { if (this.i < this.stops.length - 1) this.jump(this.i + 1); else this.wait = 1e9; }
  prev() { this.jump(this.phase === 'move' ? this.i : this.i - 1); }

  get current() { return this.stops[this.i]; }

  /** @returns 'stop' | 'move' | 'end' */
  update(dt, camera) {
    if (this.paused) { this.apply(camera, dt); return this.phase; }
    if (this.phase === 'stop') {
      this.wait += dt;
      this.yaw += Math.sin(this.wait * 0.6) * dt * 0.12;            // лесно разгледување
      if (this.wait > CONFIG.tourStopSeconds) {
        if (this.i >= this.stops.length - 1) { this.done = true; return 'end'; }
        this.phase = 'move'; this.s = 0; this.cur = this.route(this.i + 1);
        this.route(this.i + 2);                                       // однапред
      }
    } else {
      this.s += CONFIG.tourWalkSpeed * dt;
      const p = this.at(this.cur, this.s);
      const ahead = this.at(this.cur, this.s + 1.4);
      this.pos.copy(p);
      const dx = ahead.x - p.x, dz = ahead.z - p.z;
      if (dx * dx + dz * dz > 1e-4) {
        const target = Math.atan2(dx, dz);
        let d = target - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        this.yaw += d * Math.min(1, dt * 2.5);
      }
      if (this.s >= this.cur.length) { this.i += 1; this.phase = 'stop'; this.wait = 0; }
    }
    this.apply(camera, dt);
    return this.phase;
  }

  apply(camera) {
    camera.position.set(this.pos.x, this.pos.y + this.eye, this.pos.z);
    this.look.set(this.pos.x + Math.sin(this.yaw), this.pos.y + this.eye - 0.08, this.pos.z + Math.cos(this.yaw));
    camera.lookAt(this.look);
  }
}
