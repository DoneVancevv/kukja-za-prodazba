/**
 * 360° панорама на цел екран (three.js, се вчитува дури на клик на „360°“).
 * Влечење / прст = вртење, тркалце / два прста = зум, Esc = затвори.
 * Панорамите се AI визуелизации -> секогаш со видлива ознака.
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import './styles/pano.css';

const T = CONFIG.pano;

export function openPano({ src, title, coverage = 360, ai = true, onClose } = {}) {
  const el = document.createElement('div');
  el.className = 'pano';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `${title} · 360°`);
  el.innerHTML = `
    <canvas class="pano-c"></canvas>
    <div class="pano-top">
      <div class="pano-title"><strong>${title}</strong> · 360°</div>
      <button class="pano-close" aria-label="${T.close}">×</button>
    </div>
    ${ai ? `<p class="pano-ai">${T.aiLabel}</p>` : ''}
    <p class="pano-hint">${matchMedia('(pointer: coarse)').matches ? T.hintTouch : T.hint}</p>
    <div class="pano-load">${T.loading}</div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const cvs = $('.pano-c');

  const r = new THREE.WebGLRenderer({ canvas: cvs, antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
  let hCov = THREE.MathUtils.degToRad(coverage), vCov = Math.PI;
  let yaw = 0, pitch = 0, fov = 75, auto = true, mesh = null, tex = null, alive = true;

  new THREE.TextureLoader().load(src, (t) => {
    if (!alive) { t.dispose(); return; }
    tex = t; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy();
    // вертикалната покриеност следи од односот на сликата (equirectangular: ист агол по пиксел)
    vCov = Math.min(Math.PI * 0.98, hCov / (t.image.width / t.image.height));
    const g = new THREE.SphereGeometry(10, 96, 64, 1.5 * Math.PI - hCov / 2, hCov, (Math.PI - vCov) / 2, vCov);
    g.scale(-1, 1, 1);
    mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t }));
    scene.add(mesh);
    $('.pano-load').remove();
    clamp();
  });

  function clamp() {
    fov = Math.max(35, Math.min(90, fov));
    const vh = THREE.MathUtils.degToRad(fov) / 2, hh = Math.atan(Math.tan(vh) * cam.aspect);
    if (hCov < Math.PI * 2 - 0.01) { const ym = Math.max(0, hCov / 2 - hh); yaw = Math.max(-ym, Math.min(ym, yaw)); }
    const pm = Math.max(0, vCov / 2 - vh); pitch = Math.max(-pm, Math.min(pm, pitch));
  }

  // влечење, прст, два прста (зум)
  const pts = new Map();
  let drag = null, pinch = null;
  const stopAuto = () => { if (auto) { auto = false; $('.pano-hint')?.classList.add('gone'); } };
  cvs.addEventListener('pointerdown', (e) => {
    stopAuto(); cvs.setPointerCapture(e.pointerId); pts.set(e.pointerId, e);
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, yaw, pitch };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), fov }; drag = null; }
  });
  cvs.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, e);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; fov = pinch.fov * pinch.d / Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)); clamp(); return; }
    if (!drag) return;
    const k = THREE.MathUtils.degToRad(fov) / innerHeight;
    yaw = drag.yaw + (e.clientX - drag.x) * k; pitch = drag.pitch + (e.clientY - drag.y) * k; clamp();
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null; };
  cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
  cvs.addEventListener('wheel', (e) => { e.preventDefault(); stopAuto(); fov += e.deltaY * 0.03; clamp(); }, { passive: false });

  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    const s = 0.08;
    if (e.key === 'ArrowLeft') { stopAuto(); yaw += s; clamp(); }
    if (e.key === 'ArrowRight') { stopAuto(); yaw -= s; clamp(); }
    if (e.key === 'ArrowUp') { stopAuto(); pitch += s; clamp(); }
    if (e.key === 'ArrowDown') { stopAuto(); pitch -= s; clamp(); }
  };
  document.addEventListener('keydown', onKey, true);

  function size() { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); clamp(); }
  addEventListener('resize', size); size();

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  r.setAnimationLoop(() => {
    if (auto && !reduce && mesh) { yaw -= 0.0007; clamp(); }
    cam.fov = fov; cam.updateProjectionMatrix();
    cam.rotation.set(0, 0, 0); cam.rotateY(yaw); cam.rotateX(pitch);
    r.render(scene, cam);
  });

  function close() {
    if (!alive) return;
    alive = false;
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', size);
    el.classList.add('closing');
    setTimeout(() => {
      r.setAnimationLoop(null);
      if (mesh) { mesh.geometry.dispose(); mesh.material.dispose(); }
      if (tex) tex.dispose();
      r.dispose(); el.remove(); onClose && onClose();
    }, 250);
  }
  $('.pano-close').onclick = close;
  $('.pano-close').focus();
  return { close };
}
