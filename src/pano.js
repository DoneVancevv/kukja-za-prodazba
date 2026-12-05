/**
 * 360° тура низ куќата (three.js, се вчитува дури на „ВЛЕЗИ“ или „360°“).
 *  - една панорама на цел екран; копчиња долу за другите простории со панорама
 *  - премин „влегување“: камерата зумира напред, бледнее, па новата соба се отвора од блиску
 *  - влечење / прст = вртење, тркалце / два прста = зум, стрелки, Esc = затвори
 * Панорамите се AI визуелизации -> секогаш со видлива ознака.
 */
import * as THREE from 'three';
import TOUR from '../data/tour.json';
import { CONFIG } from './config.js';
import './styles/pano.css';

const T = CONFIG.pano;
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const url = (p) => base + p;
const fmt = (a) => a.toLocaleString('mk-MK', { minimumFractionDigits: 1 });
const deg = THREE.MathUtils.degToRad;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Простории со панорама, по редот од турата. */
export const PANO_ROOMS = Object.keys(TOUR.rooms).filter((id) => TOUR.rooms[id].pano);

// текстури: една вчитана копија по панорама (за брз премин назад-напред)
const loader = new THREE.TextureLoader();
const cache = new Map();
function getTex(id, r) {
  if (!cache.has(id)) {
    cache.set(id, loader.loadAsync(url(TOUR.rooms[id].pano.src)).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = r.capabilities.getMaxAnisotropy();
      return t;
    }));
  }
  return cache.get(id);
}
/** Однапред вчитување (на пр. додека трае анимацијата на влезната врата). */
export function preloadPano(id) { const n = new Image(); n.src = url(TOUR.rooms[id].pano.src); }

export function openTour({ room = PANO_ROOMS[0], intro = false, onClose, onPlan } = {}) {
  const el = document.createElement('div');
  el.className = 'pano';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', T.title);
  el.innerHTML = `
    <canvas class="pano-c"></canvas>
    <header class="pano-top">
      <div class="pano-title" aria-live="polite"><h2></h2><span class="pano-area"></span></div>
      <button class="pano-close" aria-label="${T.close}">×</button>
    </header>
    <p class="pano-ai">${T.aiLabel}</p>
    <p class="pano-hint">${matchMedia('(pointer: coarse)').matches ? T.hintTouch : T.hint}</p>
    <nav class="pano-bar" aria-label="${T.rooms}">
      ${onPlan ? `<button class="pano-plan" data-plan><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v16H3zM3 11h7M10 4v10M14 11h7M14 11v9"/></svg><span>${T.plan}</span></button>` : ''}
      <div class="pano-rooms">${PANO_ROOMS.map((id) => `<button data-room="${id}">${TOUR.rooms[id].name}</button>`).join('')}</div>
    </nav>`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  const $ = (s) => el.querySelector(s);
  const cvs = $('.pano-c');

  // провиден canvas: при влегување панорамата се претопува врз она што е под неа (фасадата / основата)
  const r = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
  // најодзумиран поглед (со него се влегува во секоја соба); на исправен телефон повеќе, за да се гледа поголем дел од собата
  const FOV = () => (innerWidth < innerHeight ? 100 : 90);
  const STEP = 3.6;                                          // колку „чекори“ камерата при премин (радиус на сферата = 10)
  let hCov = Math.PI * 2, vCov = Math.PI, yaw = 0, pitch = 0, fov = FOV();
  let auto = true, mesh = null, current = null, busy = false, alive = true, anim = null;

  function clamp() {
    fov = Math.max(35, Math.min(FOV(), fov));
    const vh = deg(fov) / 2, hh = Math.atan(Math.tan(vh) * cam.aspect);
    if (mesh && hCov < Math.PI * 2 - 0.01) {
      const off = mesh.rotation.y, ym = Math.max(0, hCov / 2 - hh);
      yaw = off + Math.max(-ym, Math.min(ym, yaw - off));
    }
    const pm = Math.max(0, vCov / 2 - vh); pitch = Math.max(-pm, Math.min(pm, pitch));
  }

  // нова сфера за просторијата; свртена така што нејзиниот почетен поглед е таму каде што гледа камерата сега
  function makeMesh(id, tex) {
    const p = TOUR.rooms[id].pano;
    const hc = deg(p.coverage || 360);
    const vc = Math.min(Math.PI * 0.98, hc / (tex.image.width / tex.image.height));
    const g = new THREE.SphereGeometry(10, 96, 64, 1.5 * Math.PI - hc / 2, hc, (Math.PI - vc) / 2, vc);
    g.scale(-1, 1, 1);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    m.userData = { hc, vc };
    return m;
  }

  function label(id) {
    current = id;
    const rm = TOUR.rooms[id];
    $('.pano-title h2').textContent = rm.name;
    $('.pano-area').textContent = rm.area_m2 ? `${fmt(rm.area_m2)} m²` : '';
    el.querySelectorAll('[data-room]').forEach((b) => {
      const on = b.dataset.room === id;
      b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'true' : 'false');
      if (on) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' });
    });
  }

  function tween(ms, fn) {
    return new Promise((res) => {
      if (reduce) { fn(1); res(); return; }
      const t0 = performance.now();
      anim = (now) => { const t = Math.min(1, (now - t0) / ms); fn(t); if (t >= 1) { anim = null; res(); } };
    });
  }
  const smooth = (a, b, t) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };

  async function go(id, { first = false } = {}) {
    if (busy || (id === current && !first)) return;
    busy = true; if (!first) stopAuto(false);
    const chip = el.querySelector(`[data-room="${id}"]`);
    chip?.classList.add('loading');
    let tex;
    try { tex = await getTex(id, r); } catch { chip?.classList.remove('loading'); busy = false; return; }
    chip?.classList.remove('loading');
    if (!alive) return;

    const p = TOUR.rooms[id].pano;
    const next = makeMesh(id, tex);
    const startYaw = (0.5 - (p.start ?? 0.5)) * next.userData.hc;
    if (first) yaw = startYaw;
    next.rotation.y = yaw - startYaw;                // почетниот поглед на новата соба = каде гледаме сега
    pitch = first ? 0 : pitch;
    // правец „напред“ (хоризонтално), по него чекориме
    const dir = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const old = mesh;
    next.renderOrder = 0; if (old) old.renderOrder = 1;   // старата соба се црта над новата и бледнее
    next.material.opacity = old ? 1 : 0;
    scene.add(next);
    label(id);

    const f0 = fov;                                   // при влегување: најодзумирано
    await tween(first ? 1300 : 1150, (t) => {
      const e = ease(t);
      fov = f0 + (FOV() - f0) * e;
      // новата соба: камерата доаѓа од позади кон нејзиниот центар
      next.position.copy(dir).multiplyScalar(STEP * (1 - e));
      if (!old) next.material.opacity = smooth(0, 0.7, t);
      // старата соба: камерата чекори напред и таа постепено исчезнува
      if (old) { old.position.copy(dir).multiplyScalar(-STEP * e); old.material.opacity = 1 - smooth(0.12, 0.88, t); }
      pitch *= 0.96;
    });
    if (old) { scene.remove(old); old.geometry.dispose(); old.material.dispose(); }
    next.position.set(0, 0, 0); next.material.opacity = 1;
    mesh = next; hCov = next.userData.hc; vCov = next.userData.vc;
    clamp(); busy = false;
    el.classList.add('ready');
    // останатите панорами однапред, за премините да бидат веднаш
    PANO_ROOMS.forEach((x) => getTex(x, r));
  }

  // влечење, прст, два прста (зум)
  const pts = new Map();
  let drag = null, pinch = null;
  function stopAuto(hint = true) { if (auto) { auto = false; } if (hint) $('.pano-hint')?.classList.add('gone'); }
  cvs.addEventListener('pointerdown', (e) => {
    stopAuto(); cvs.setPointerCapture(e.pointerId); pts.set(e.pointerId, e);
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, yaw, pitch };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), fov }; drag = null; }
  });
  cvs.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, e);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; fov = pinch.fov * pinch.d / Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)); clamp(); return; }
    if (!drag || busy) return;
    const k = deg(fov) / innerHeight;
    yaw = drag.yaw + (e.clientX - drag.x) * k; pitch = drag.pitch + (e.clientY - drag.y) * k; clamp();
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null; };
  cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
  cvs.addEventListener('wheel', (e) => { e.preventDefault(); if (busy) return; stopAuto(); fov += e.deltaY * 0.03; clamp(); }, { passive: false });

  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    const s = 0.08, map = { ArrowLeft: [s, 0], ArrowRight: [-s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] };
    if (map[e.key] && !e.target.closest?.('.pano-bar')) { e.preventDefault(); e.stopPropagation(); stopAuto(); yaw += map[e.key][0]; pitch += map[e.key][1]; clamp(); }
  };
  document.addEventListener('keydown', onKey, true);

  function size() { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); clamp(); }
  addEventListener('resize', size); size();

  r.setAnimationLoop((now) => {
    if (anim) anim(now);
    if (auto && !busy && !reduce && mesh) { yaw -= 0.0006; clamp(); }
    cam.fov = fov; cam.updateProjectionMatrix();
    cam.rotation.set(0, 0, 0); cam.rotateY(yaw); cam.rotateX(pitch);
    r.render(scene, cam);
  });

  el.querySelectorAll('[data-room]').forEach((b) => (b.onclick = () => go(b.dataset.room)));
  const planBtn = $('[data-plan]');
  if (planBtn) planBtn.onclick = () => onPlan(current);
  $('.pano-close').onclick = () => close();

  function close(silent = false) {
    if (!alive) return;
    alive = false;
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', size);
    el.classList.add('closing');
    if (!silent && onClose) onClose();            // под неа веднаш почнува враќањето (на пр. фасадата се одзумира)
    setTimeout(() => {
      r.setAnimationLoop(null);
      scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      r.dispose(); el.remove();
      if (!document.querySelector('.it, .pano')) document.body.style.overflow = '';
    }, 450);
  }

  go(room, { first: true });
  setTimeout(() => $('.pano-hint')?.classList.add('gone'), 6000);
  $('.pano-close').focus({ preventScroll: true });
  return { close, go, get room() { return current; } };
}
