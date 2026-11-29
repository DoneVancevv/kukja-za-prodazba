/**
 * Влезна точка на сајтот.
 *  1. Почетен поглед: куќата однадвор, со вртење (src/exterior.js) — лесно, без 3D.
 *  2. „ВЛЕЗИ“ -> тура низ рендерите внатре (src/interior.js), се вчитува на клик.
 *  3. „3D преглед“ од турата -> 3D моделот одозгора (src/three/viewer.js, three.js), се вчитува на клик.
 */
import { CONFIG } from './config.js';
import { initExterior } from './exterior.js';

let interior = null, viewer = null;

async function open3D() {
  if (viewer) return;
  const wrap = document.createElement('div');
  wrap.className = 'v3d';
  wrap.innerHTML = `<div class="v-loading" role="status" aria-live="polite"><div class="v-loading-box">
      <div class="v-loading-title">${CONFIG.viewer.loading}</div>
      <div class="v-loading-bar"><i></i></div><div class="v-loading-pct">0 %</div></div></div>`;
  document.body.appendChild(wrap);
  const bar = wrap.querySelector('.v-loading-bar i'), pct = wrap.querySelector('.v-loading-pct'), loading = wrap.querySelector('.v-loading');
  const set = (p) => { bar.style.width = `${Math.round(p * 100)}%`; pct.textContent = `${Math.round(p * 100)} %`; };
  set(0.05);
  try {
    const { createViewer } = await import('./three/viewer.js');   // посебен chunk
    set(0.35);
    const stage = document.createElement('div'); stage.className = 'v-stage'; stage.style.cssText = 'position:absolute;inset:0';
    wrap.appendChild(stage);
    viewer = await createViewer(stage, {
      onProgress: set,
      startMode: 'dollhouse',
      onClose: () => { wrap.remove(); viewer = null; },
    });
    loading.classList.add('done');
    setTimeout(() => loading.remove(), 600);
    if (import.meta.env.DEV) window.__viewer = viewer;
  } catch (err) {
    console.error(err);
    pct.textContent = 'Грешка при вчитување на 3D приказот.';
  }
}

async function enter() {
  if (interior) return;
  const { openInterior } = await import('./interior.js');
  interior = openInterior({ onClose: () => { interior = null; document.getElementById('kukja').focus(); }, open3D });
  if (import.meta.env.DEV) window.__interior = interior;
}

initExterior(document.getElementById('kukja'), { onEnter: enter });
