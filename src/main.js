/**
 * Влезна точка на сајтот.
 *  1. Почетен поглед: куќата однадвор, со вртење (src/exterior.js) — лесно, без 3D.
 *  2. „ВЛЕЗИ“ -> зум кон вратата -> 360° тура, почнува во влезниот хол (src/pano.js, three.js).
 *     Копчиња за другите простории; „Основа“ -> основа + рендери (src/interior.js).
 *  3. „3D преглед“ од основата -> 3D моделот одозгора (src/three/viewer.js), се вчитува на клик.
 */
import { CONFIG } from './config.js';
import { initExterior } from './exterior.js';

let interior = null, viewer = null, tour = null, exterior = null;
const START_ROOM = 'prizemje-1';   // влезен хол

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

const loadPano = () => import('./pano.js');

/** Основа + рендери. Над турата не се отвора: турата се затвора, основата останува. */
async function openPlan(room) {
  const { openInterior } = await import('./interior.js');
  if (!interior) {
    interior = openInterior({
      onClose: () => { interior = null; exterior.reset(); },
      open3D,
      open360: (id) => openTourAt(id, { fromPlan: true }),
      start: room,
    });
    if (import.meta.env.DEV) window.__interior = interior;
  } else interior.go(room);
  if (tour) { tour.close(true); tour = null; }
}

async function openTourAt(room, { intro = false, fromPlan = false } = {}) {
  if (tour) return;
  const { openTour } = await loadPano();
  tour = openTour({
    room, intro,
    onPlan: (id) => openPlan(id),
    // од основата: × враќа на основата; од „ВЛЕЗИ“: × враќа надвор
    onClose: () => { tour = null; if (!fromPlan && !interior) exterior.reset(); },
  });
  if (import.meta.env.DEV) window.__tour = tour;
}

let entering = false;
async function enter() {
  if (entering || tour || interior) return;
  entering = true;
  const mod = loadPano();                                   // three.js + холот се вчитуваат додека трае зумот
  mod.then((m) => m.preloadPano(START_ROOM));
  await exterior.zoomToDoor();                              // зумот кон вратата почнува
  await Promise.all([mod, new Promise((r) => setTimeout(r, 450))]);
  await openTourAt(START_ROOM, { intro: true });            // холот се претопува врз фасадата што уште зумира
  entering = false;
}

exterior = initExterior(document.getElementById('kukja'), { onEnter: enter });
