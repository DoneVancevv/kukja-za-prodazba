/**
 * Каде може да се оди: маски по кат (public/3d/walk-*.png, од tools/build_3d.py) + рампи за скалите.
 * Ѕидовите, стаклото, рабовите на терасите и мебелот се непроодни — не може да се мине низ ѕид.
 */
import { stairPatches } from './stairs.js';

const STEP = 0.45;           // најголема разлика во висина што се „качува“ (m)

export class Walker {
  constructor(H3, floorsY, defs) {
    this.g = H3.grid;
    this.floorsY = floorsY;                     // {suteren:-2.83, ...}
    this.order = Object.keys(floorsY).sort((a, b) => floorsY[a] - floorsY[b]);
    this.patches = stairPatches(defs);
    this.masks = {};
    this.R = H3.grid.player_radius_m;
  }

  async loadMasks(urls, onEach) {
    await Promise.all(Object.entries(urls).map(async ([fid, url]) => {
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const m = new Uint8Array(c.width * c.height);
      for (let i = 0; i < m.length; i++) m[i] = d[i * 4] > 127 ? 1 : 0;
      this.masks[fid] = m;
      onEach && onEach();
    }));
  }

  /** Мебелот (ротирани правоаголници) станува непроoден, проширен за радиусот на посетителот. */
  blockFootprints(fps) {
    const { origin_xz: [X0, Z0], res_m: r, w: W, h: Hh } = this.g;
    for (const f of fps) {
      const m = this.masks[f.floor]; if (!m) continue;
      const hw = f.w / 2 + this.R * 0.8, hd = f.d / 2 + this.R * 0.8, c = Math.cos(f.rot), s = Math.sin(f.rot);
      const ext = Math.hypot(hw, hd);
      const i0 = Math.max(0, Math.floor((f.x - ext - X0) / r)), i1 = Math.min(W - 1, Math.ceil((f.x + ext - X0) / r));
      const j0 = Math.max(0, Math.floor((f.z - ext - Z0) / r)), j1 = Math.min(Hh - 1, Math.ceil((f.z + ext - Z0) / r));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = X0 + i * r - f.x, dz = Z0 + j * r - f.z;
        // во локални координати на предметот (инверзна ротација на rotateY(rot))
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) m[j * W + i] = 0;
      }
    }
  }

  free(fid, x, z) {
    const { origin_xz: [X0, Z0], res_m: r, w: W, h: Hh } = this.g;
    const i = Math.round((x - X0) / r), j = Math.round((z - Z0) / r);
    if (i < 0 || j < 0 || i >= W || j >= Hh) return false;
    return this.masks[fid][j * W + i] === 1;
  }

  /** Висина на подот под (x,z) најблиска до тековната висина y; null = непроодно. */
  groundAt(x, z, y) {
    let best = null, bd = STEP;
    for (const p of this.patches) {
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
      const py = p.y(x, z), d = Math.abs(py - y);
      if (d < bd) { bd = d; best = py; }
    }
    for (const fid of this.order) {
      const fy = this.floorsY[fid], d = Math.abs(fy - y);
      if (d < bd && this.free(fid, x, z)) { bd = d; best = fy; }
    }
    return best;
  }

  floorOf(y) {
    let best = this.order[0];
    for (const fid of this.order) if (y >= this.floorsY[fid] - 0.6) best = fid;
    return best;
  }

  /** Поместување со лизгање по ѕидовите. pos = {x, y, z} (y = стапала). */
  move(pos, dx, dz) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05));
    const sx = dx / n, sz = dz / n;
    for (let k = 0; k < n; k++) {
      let y = this.groundAt(pos.x + sx, pos.z + sz, pos.y);
      if (y !== null) { pos.x += sx; pos.z += sz; pos.y = y; continue; }
      y = this.groundAt(pos.x + sx, pos.z, pos.y);
      if (y !== null) { pos.x += sx; pos.y = y; continue; }
      y = this.groundAt(pos.x, pos.z + sz, pos.y);
      if (y !== null) { pos.z += sz; pos.y = y; continue; }
      break;
    }
    return pos;
  }

  /** Најблиска точка со „простор околу“ (за станиците на турата: не залепени до мебел). */
  snapClear(fid, x, z, clear = 0.45) {
    const roomy = (px, pz) => { if (!this.free(fid, px, pz)) return false; for (let a = 0; a < 6.28; a += 0.785) if (!this.free(fid, px + Math.cos(a) * clear, pz + Math.sin(a) * clear)) return false; return true; };
    if (roomy(x, z)) return [x, z];
    const r = this.g.res_m;
    for (let rad = r; rad < 2.0; rad += r) for (let a = 0; a < Math.PI * 2; a += r / rad) {
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad;
      if (roomy(px, pz)) return [px, pz];
    }
    return this.snap(fid, x, z);
  }

  /** Најблиска слободна точка на катот (спирала). */
  snap(fid, x, z) {
    if (this.free(fid, x, z)) return [x, z];
    const r = this.g.res_m;
    for (let rad = r; rad < 2.5; rad += r) {
      for (let a = 0; a < Math.PI * 2; a += r / rad) {
        const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad;
        if (this.free(fid, px, pz)) return [px, pz];
      }
    }
    return [x, z];
  }

  /** A* на ист кат (мрежа 8 cm), враќа исправена патека [[x,z],...]. */
  path(fid, a, b) {
    const { origin_xz: [X0, Z0], res_m: r0, w: W0, h: H0 } = this.g;
    const K = 2, r = r0 * K, W = Math.floor(W0 / K), Hh = Math.floor(H0 / K);
    const m = this.masks[fid];
    const toC = ([x, z]) => [Math.round((x - X0) / r), Math.round((z - Z0) / r)];
    const [si, sj] = toC(a), [ti, tj] = toC(b);
    // ќелија е слободна ако барем 3 од 4 под-ќелии се слободни (тесни врати), почеток/цел секогаш
    const ok = (i, j) => {
      if (i < 0 || j < 0 || i >= W || j >= Hh) return false;
      if ((i === si && j === sj) || (i === ti && j === tj)) return true;
      const o = j * K * W0 + i * K; return m[o] + m[o + 1] + m[o + W0] + m[o + W0 + 1] >= 3;
    };
    const N = W * Hh, g = new Float64Array(N).fill(Infinity), came = new Int32Array(N).fill(-1);
    const heap = [];                                     // бинарен heap [f, idx]
    const push = (f, idx) => { heap.push([f, idx]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, rr = l + 1; let s = c; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (rr < heap.length && heap[rr][0] < heap[s][0]) s = rr; if (s === c) break; [heap[s], heap[c]] = [heap[c], heap[s]]; c = s; } } return top; };
    const h = (i, j) => Math.hypot(i - ti, j - tj);
    const s0 = sj * W + si; g[s0] = 0; push(h(si, sj), s0);
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = false, it = 0;
    while (heap.length && it++ < 400000) {
      const [, cur] = pop(); const ci = cur % W, cj = (cur / W) | 0;
      if (ci === ti && cj === tj) { found = true; break; }
      for (const [di, dj, c] of D) {
        const ni = ci + di, nj = cj + dj; if (!ok(ni, nj)) continue;
        if (di && dj && (!ok(ci + di, cj) || !ok(ci, cj + dj))) continue;
        const ng = g[cur] + c, ni2 = nj * W + ni;
        if (ng < g[ni2]) { g[ni2] = ng; came[ni2] = cur; push(ng + h(ni, nj), ni2); }
      }
    }
    if (!found) { console.warn('A*: нема патека', fid, a, b); return [a, b]; }
    const cells = []; for (let c = tj * W + ti; c !== -1; c = came[c]) cells.push([X0 + (c % W) * r, Z0 + ((c / W) | 0) * r]);
    cells.reverse(); cells[0] = a; cells[cells.length - 1] = b;
    // исправување (видливост по права линија)
    const vis = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(L / (r0 * 1.5)); for (let k = 1; k < n; k++) { const t = k / n; if (!this.free(fid, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)) return false; } return true; };
    const out = [cells[0]]; let i = 0;
    while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !vis(cells[i], cells[j])) j--; out.push(cells[j]); i = j; }
    return out;
  }
}
