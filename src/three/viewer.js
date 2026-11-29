/**
 * 3D прегледувач на куќата. Се вчитува ДУРИ кога корисникот ќе кликне „Влези во куќата“
 * (динамички import во src/main.js), за да не го успорува првото отворање на сајтот.
 *
 * Режими: walk (од соба во соба со стрелки на подот + влечење за гледање), dollhouse (одозгора, по кат),
 *         tour (водена тура, главен режим на мобилен). Рендер-точките работат во сите режими.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import H from '../../data/house.json';
import H3 from '../../data/house3d.json';
import FURN from '../../data/furniture.json';
import RENDERS from '../../data/renders.json';
import IMAGES from '../../data/images.json';
import { CONFIG } from '../config.js';
import { createMaterials } from './materials.js';
import { buildHouse } from './house.js';
import { buildSite, makeTerrainFn } from './site.js';
import { Walker } from './walker.js';
import { furnitureFootprints } from './furniture.js';
import { createLighting } from './lighting.js';
import { buildHotspots } from './hotspots.js';
import { Tour } from './tour.js';
import { Music } from './music.js';
import { RoomNav, ArrowLayer } from './nav.js';
import { openLightbox, isLightboxOpen } from '../lightbox.js';
import '../styles/viewer.css';

const T = CONFIG.viewer;
const EYE = CONFIG.model.eyeHeight;
const CENTER = new THREE.Vector3(7, 0, 5);

export async function createViewer(container, { onProgress = () => {}, onClose = () => {}, startMode = null } = {}) {
  const mobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  let progress = 0.35; const bump = (v) => { progress = Math.min(1, progress + v); onProgress(progress); };
  const tick = () => new Promise((r) => requestAnimationFrame(() => r()));

  // ---------- рендерер ----------
  const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'v-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.05, 600);

  // ---------- изградба ----------
  const mats = createMaterials({ mobile });
  const floorsY = Object.fromEntries(H.floors.map((f) => [f.id, f.floor_y]));
  const house = buildHouse(H, H3, FURN, mats, { mobile });
  scene.add(house.root);
  bump(0.15); await tick();

  const terrainY = makeTerrainFn(H, H3);
  const site = buildSite(H, H3, mats, terrainY, { mobile });
  scene.add(site.group);
  bump(0.1); await tick();

  const walker = new Walker(H3, floorsY, house.stairDefs);
  const base = import.meta.env.BASE_URL;
  await walker.loadMasks(Object.fromEntries(Object.entries(H3.floors).map(([k, v]) => [k, base + v.walk_png])), () => bump(0.05));
  walker.blockFootprints(furnitureFootprints(FURN.items));

  const lighting = createLighting(scene, renderer, mats, house.lampPoints, { mobile, center: CENTER });
  const extra = IMAGES.images.filter((i) => i.id.includes('zajdisonce'));
  const hot = buildHotspots(RENDERS, H, terrainY, extra);
  scene.add(hot.group);

  let composer = null, bloom = null;
  if (!mobile) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(container.clientWidth, container.clientHeight), 0.2, 0.6, 0.9);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  renderer.compile(scene, camera);
  bump(0.1); await tick();

  // ---------- UI ----------
  const ui = document.createElement('div');
  ui.className = 'v-ui';
  ui.innerHTML = `
    <div class="v-top">
      <div class="v-modes" role="group" aria-label="Режим">
        <button data-mode="walk">${T.modes.walk}</button>
        <button data-mode="dollhouse">${T.modes.dollhouse}</button>
        <button data-mode="tour">${T.modes.tour}</button>
      </div>
      <button class="v-close" aria-label="${T.close}">×</button>
    </div>
    <div class="v-room" hidden><b></b><span></span></div>
    <div class="v-floors" role="group" aria-label="Кат" hidden>
      ${['kat', 'prizemje', 'suteren', 'all'].map((f) => `<button data-floor="${f}">${T.floors[f]}</button>`).join('')}
    </div>
    <div class="v-time">
      <label for="v-time-r">${T.time.label}</label>
      <input id="v-time-r" type="range" min="0" max="1" step="0.01" value="0">
      <div class="v-time-ticks"><span>${T.time.morning}</span><span>${T.time.sunset}</span><span>${T.time.night}</span></div>
    </div>
    <div class="v-tourbar" hidden>
      <div class="v-card"><div class="v-card-name"></div><div class="v-card-area"></div><div class="v-card-text"></div></div>
      <div class="v-tour-btns">
        <button data-t="prev" aria-label="${T.tour.prev}">‹</button>
        <button data-t="pause">${T.tour.pause}</button>
        <button data-t="next" aria-label="${T.tour.next}">›</button>
        <button data-t="music" aria-pressed="false">♪ ${T.tour.music}</button>
      </div>
    </div>
    <div class="v-label" hidden></div>
    <div class="v-help">${mobile ? T.help.mobile : T.help.desktop}</div>
    <p class="v-disclaimer">${T.disclaimer}</p>`;
  container.appendChild(ui);
  const $ = (s) => ui.querySelector(s);

  // ---------- состојба ----------
  let mode = null, dollFloor = 'all', running = true;
  const look = { yaw: 0, pitch: -0.08 };
  const keys = new Set();
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true; orbit.maxPolarAngle = Math.PI * 0.47; orbit.minDistance = 6; orbit.maxDistance = 60;
  orbit.target.set(CENTER.x, 0, CENTER.z); orbit.enabled = false;
  const tour = new Tour({ walker, H, defs: house.stairDefs, eye: EYE });
  const nav = new RoomNav({ H, walker, tour, eye: EYE });
  nav.floorNames = T.floors;
  const arrows = new ArrowLayer(ui, (n) => goTo(n), T.nav);
  const music = new Music();
  let tween = null;
  let here = null;            // тековна просторија (јазол од nav)
  let glide = null;           // тековно лизгање кон друга соба
  let settle = null;          // благо свртување по пристигнување
  const pos = new THREE.Vector3();

  function setFloorsVisible(maxIndex, roof) {
    const vis = new Set();
    for (const [fid, f] of Object.entries(house.floors)) { f.group.visible = f.index <= maxIndex; if (f.group.visible) vis.add(fid); }
    house.roof.visible = roof;
    lighting.setVisibleFloors(vis);
    return vis;
  }

  function flyTo(p, target, dur = 1.0, done) {
    const p0 = camera.position.clone(), q0 = camera.quaternion.clone();
    const m = new THREE.Matrix4().lookAt(p, target, new THREE.Vector3(0, 1, 0));
    const q1 = new THREE.Quaternion().setFromRotationMatrix(m);
    tween = { t: 0, dur, p0, q0, p1: p.clone(), q1, done };
  }

  const yawTo = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]);

  /** Стоење во просторија: камера на ниво на очи, стрелки кон соседите. */
  function arrive(node, keepYaw = false) {
    here = node;
    pos.set(node.xz[0], floorsY[node.floor], node.xz[1]);
    if (!keepYaw) look.yaw = nav.openYaw(node);
    arrows.set(nav.neighbors(node.id));
    arrows.hide(false);
    $('.v-room').hidden = false;
    $('.v-room b').textContent = node.name;
    $('.v-room span').textContent = `${node.area.toLocaleString('mk-MK', { minimumFractionDigits: 1 })} m²`;
    hot.setVisibleFloors(new Set([node.floor]));
  }

  /** Ефект на преминување: мазно лизгање по патеката (низ вратата/скалите) + лесно „зумирање“. */
  function hideHelp() { $('.v-help').classList.add('gone'); }
  setTimeout(hideHelp, 9000);
  function goTo(n) {
    if (glide || mode !== 'walk') return;
    hideHelp();
    glide = { n, route: n.route, t: 0, dur: THREE.MathUtils.clamp(n.route.length / 3.4, 0.9, 3.6) };
    settle = null;
    arrows.hide(true);
    container.classList.add('v-moving');
  }

  function setMode(m) {
    if (m === mode) return;
    const prev = mode; mode = m;
    ui.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
    $('.v-floors').hidden = m !== 'dollhouse';
    $('.v-tourbar').hidden = m !== 'tour';
    $('.v-help').hidden = m !== 'walk';
    $('.v-room').hidden = m !== 'walk';
    $('.v-label').hidden = true;
    arrows.hide(m !== 'walk');
    orbit.enabled = false; glide = null; settle = null; container.classList.remove('v-moving');
    if (m !== 'tour' && music.on) { music.toggle(false); $('[data-t="music"]').setAttribute('aria-pressed', 'false'); }

    if (m === 'dollhouse') {
      camera.fov = 45; camera.updateProjectionMatrix();
      applyDollFloor(dollFloor);
      const target = new THREE.Vector3(CENTER.x, floorsY[dollFloor === 'all' ? 'prizemje' : dollFloor], CENTER.z);
      flyTo(new THREE.Vector3(CENTER.x + 16, target.y + 24, CENTER.z + 16), target, prev ? 1.2 : 0.01, () => { orbit.target.copy(target); orbit.enabled = true; orbit.update(); });
    } else {
      camera.fov = 70; camera.updateProjectionMatrix();
      const vis = setFloorsVisible(99, true);
      hot.setVisibleFloors(vis);
      if (m === 'walk') {
        let node = here || nav.nodes.get(tour.stops[0].room);
        if (prev === 'tour') {
          const r = nav.roomAt(walker.floorOf(tour.pos.y), tour.pos.x, tour.pos.z);
          if (r && nav.nodes.has(r.id)) node = nav.nodes.get(r.id);
        }
        arrive(node, false);
        look.pitch = -0.08;
        const p = new THREE.Vector3(pos.x, pos.y + EYE, pos.z);
        flyTo(p, p.clone().add(new THREE.Vector3(Math.sin(look.yaw), look.pitch, Math.cos(look.yaw))), prev ? 1.0 : 0.01);
      } else if (m === 'tour') {
        tour.start(camera);
        const st = tour.current; const p = new THREE.Vector3(st.xz[0], floorsY[st.floor] + EYE, st.xz[1]);
        flyTo(p, p.clone().add(new THREE.Vector3(Math.sin(tour.yaw), -0.08, Math.cos(tour.yaw))), prev ? 1.2 : 0.01);
        showCard(); $('[data-t="pause"]').textContent = T.tour.pause;
      }
    }
  }

  function applyDollFloor(f) {
    dollFloor = f;
    ui.querySelectorAll('[data-floor]').forEach((b) => b.classList.toggle('on', b.dataset.floor === f));
    const idx = f === 'all' ? 99 : house.floors[f].index;
    const vis = setFloorsVisible(idx, false);
    hot.setVisibleFloors(f === 'all' ? vis : new Set([f]), { showSite: f === 'all' });
    $('.v-label').hidden = true;
    if (mode === 'dollhouse' && orbit.enabled) {
      const y = floorsY[f === 'all' ? 'prizemje' : f];
      const dy = y - orbit.target.y; orbit.target.y = y; camera.position.y += dy;
    }
  }

  let shownStop = -1;
  function showCard() {
    const s = tour.current; shownStop = tour.i;
    $('.v-card-name').textContent = s.name;
    $('.v-card-area').textContent = `${s.area.toLocaleString('mk-MK', { minimumFractionDigits: 1 })} m²`;
    $('.v-card-text').textContent = s.text;
  }

  // ---------- настани ----------
  ui.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  ui.querySelectorAll('[data-floor]').forEach((b) => (b.onclick = () => applyDollFloor(b.dataset.floor)));
  $('.v-close').onclick = () => dispose();
  $('#v-time-r').oninput = (e) => { lighting.setTime(+e.target.value); if (bloom) bloom.strength = 0.15 + 0.6 * Math.max(0, +e.target.value - 0.4); };
  $('[data-t="prev"]').onclick = () => { tour.prev(); showCard(); };
  $('[data-t="next"]').onclick = () => { tour.next(); showCard(); };
  $('[data-t="pause"]').onclick = (e) => { tour.paused = !tour.paused; e.target.textContent = tour.paused ? T.tour.play : T.tour.pause; };
  $('[data-t="music"]').onclick = async (e) => { const btn = e.currentTarget; const on = await music.toggle(); btn.setAttribute('aria-pressed', String(on)); };

  // тастатура: само ← → за вртење (без одење)
  const kd = (e) => { if (!isLightboxOpen()) keys.add(e.code); };
  const ku = (e) => keys.delete(e.code);
  addEventListener('keydown', kd); addEventListener('keyup', ku);

  const canvas = renderer.domElement;
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect(); ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const sp = ray.intersectObjects(hot.sprites.filter((s) => s.visible), false)[0];
    return sp && sp.distance < (mode === 'dollhouse' ? 200 : 14) ? sp.object : null;
  }
  function openHotspot(s) {
    const wasPaused = tour.paused; tour.paused = true;
    openLightbox(s.userData.items, 0, () => { tour.paused = wasPaused; });
  }

  // влечење = гледање наоколу (глувче и прст); краток клик/тап = рендер-точка или просторија
  const drags = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (mode === 'walk') canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const d = drags.get(e.pointerId); if (!d || mode !== 'walk' || glide) return;
    const k = e.pointerType === 'touch' ? 0.005 : 0.0035;
    look.yaw += (e.clientX - d.x) * k; look.pitch = THREE.MathUtils.clamp(look.pitch + (e.clientY - d.y) * k, -1.1, 0.9);
    d.x = e.clientX; d.y = e.clientY; settle = null;
  });
  const up = (e) => {
    const d = drags.get(e.pointerId); drags.delete(e.pointerId);
    if (!d || e.type === 'pointercancel') return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8 || performance.now() - d.t > 450) return;   // тоа беше влечење
    const s = pick(e.clientX, e.clientY);
    if (s) return openHotspot(s);
    if (mode === 'dollhouse') roomLabel(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  // dollhouse: клик на просторија -> име, m² и „Влези“
  let labelAt = null;
  function roomLabel(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const meshes = []; for (const f of Object.values(house.floors)) if (f.group.visible) for (const x of f.rooms) meshes.push(x.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    const el = $('.v-label');
    if (!hit) { el.hidden = true; labelAt = null; return; }
    const room = hit.object.userData.room;
    const sub = room.id === 'prizemje-3' ? ' (+1.3 m² под камин)' : '';
    const node = nav.nodes.get(room.id) || [...nav.nodes.values()].find((n) => n.floor === hit.object.userData.floor.id && n.num === '1');
    el.innerHTML = `<b>${room.name}</b><span>${room.area_m2.toLocaleString('mk-MK', { minimumFractionDigits: 1 })} m²${sub}</span>${node ? `<button class="v-enter">${T.nav.enter}</button>` : ''}`;
    if (node) el.querySelector('.v-enter').onclick = () => { here = node; setMode('walk'); };
    labelAt = hit.point.clone().setY(hit.point.y + 0.3);
    el.hidden = false;
  }

  const onResize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); composer && composer.setSize(w, h);
  };
  addEventListener('resize', onResize);

  // ---------- автоматско намалување на квалитетот ако е бавно ----------
  let fpsAcc = 0, fpsN = 0, degraded = false;
  function adapt(dt) {
    if (degraded) return; fpsAcc += dt; fpsN++;
    if (fpsAcc > 4) {
      const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      if (fps < 32) {
        degraded = true; renderer.setPixelRatio(1); renderer.shadowMap.enabled = false; composer = null;
        scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
        onResize();
      }
    }
  }

  // ---------- главна јамка ----------
  const clock = new THREE.Clock();
  const fwd = new THREE.Vector3();
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function walkFrame(dt) {
    if (keys.has('ArrowLeft')) { look.yaw += dt * 1.4; settle = null; }
    if (keys.has('ArrowRight')) { look.yaw -= dt * 1.4; settle = null; }
    if (glide) {
      glide.t += dt / glide.dur;
      const k = ease(Math.min(1, glide.t)), s = glide.route.length * k;
      pos.copy(tour.at(glide.route, s));
      const ahead = tour.at(glide.route, s + 1.2);
      const dx = ahead.x - pos.x, dz = ahead.z - pos.z;
      if (dx * dx + dz * dz > 1e-4) {
        let d = Math.atan2(dx, dz) - look.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        look.yaw += d * Math.min(1, dt * 5);
      }
      look.pitch += (-0.05 - look.pitch) * Math.min(1, dt * 4);
      camera.fov = 70 + 8 * Math.sin(Math.PI * Math.min(1, glide.t)); camera.updateProjectionMatrix();
      if (glide.t >= 1) {
        const n = glide.n; glide = null; container.classList.remove('v-moving');
        camera.fov = 70; camera.updateProjectionMatrix();
        arrive(n.node, true);
        // по пристигнување: благо свртување кон најотворениот дел од собата
        settle = { yaw: nav.openYaw(n.node) };
      }
    } else if (settle) {
      let d = settle.yaw - look.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      look.yaw += d * Math.min(1, dt * 2.5); if (Math.abs(d) < 0.01) settle = null;
    }
    camera.position.set(pos.x, pos.y + EYE, pos.z);
    fwd.set(Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), Math.cos(look.yaw) * Math.cos(look.pitch));
    camera.lookAt(camera.position.clone().add(fwd));
    if (!glide) arrows.update(camera, container.clientWidth, container.clientHeight);
  }

  function frame() {
    if (!running) return;
    const dt = Math.min(0.05, clock.getDelta());
    if (tween) {
      tween.t += dt / tween.dur; const k = THREE.MathUtils.smootherstep(Math.min(1, tween.t), 0, 1);
      camera.position.lerpVectors(tween.p0, tween.p1, k); camera.quaternion.slerpQuaternions(tween.q0, tween.q1, k);
      if (tween.t >= 1) { const d = tween.done; tween = null; d && d(); }
    } else if (mode === 'walk' && !isLightboxOpen()) {
      walkFrame(dt);
    } else if (mode === 'tour') {
      const st = tour.update(dt, camera);
      if (tour.i !== shownStop) showCard();
      hot.setVisibleFloors(new Set([walker.floorOf(tour.pos.y)]));
      if (st === 'end') { setMode('dollhouse'); }
    } else if (mode === 'dollhouse') {
      orbit.update();
      if (labelAt) {
        const p = labelAt.clone().project(camera), el = $('.v-label');
        el.style.transform = `translate(${(p.x * 0.5 + 0.5) * container.clientWidth}px, ${(-p.y * 0.5 + 0.5) * container.clientHeight}px) translate(-50%, -120%)`;
      }
    }
    hot.update(dt, camera);
    adapt(dt);
    if (composer) composer.render(); else renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  function dispose() {
    running = false; music.dispose(); orbit.dispose();
    removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('resize', onResize);
    scene.traverse((o) => { o.geometry?.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.map?.dispose(); x.dispose(); }); });
    renderer.dispose(); container.innerHTML = '';
    onClose();
  }

  onProgress(1);
  setMode(startMode || (mobile ? 'tour' : 'walk'));
  frame();
  return { dispose, setMode, debug: { scene, camera, walker, tour, nav, house, look, lighting, renderer, goTo, get here() { return here; } } };
}
