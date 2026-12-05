/**
 * Внатре во куќата: ОСНОВА + СЛИКА.
 *  Лево: голема основа на катот (табови Сутерен / Приземје / Кат), нацртана од data/house.json.
 *        Просториите со рендери се кликаат; тековната е обоена. Име и m² точно од PDF-от.
 *  Десно: рендерите од избраната просторија, цели (не исечени), со сличиња и Ден / Вечер.
 *  На мобилен: основата горе, сликата под неа.
 * Се вчитува дури на клик на „ВЛЕЗИ“.
 */
import TOUR from '../data/tour.json';
import H from '../data/house.json';
import { CONFIG } from './config.js';
import { openLightbox } from './lightbox.js';
import './styles/interior.css';

const T = CONFIG.interior;
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const src = (p) => base + p;
const thumb = (p) => src(p.replace('/renders/', '/renders/thumbs/'));
const fmt = (a) => a.toLocaleString('mk-MK', { minimumFractionDigits: 1 });
const FLOORS = ['suteren', 'prizemje', 'kat'];

function planSvg(f, current) {
  const [X0, Z0, X1, Z1] = [-3.6, -2.5, 15.0, 13.3];
  const rooms = f.rooms.filter((r) => r.polygon).map((r) => {
    const has = !!TOUR.rooms[r.id];
    const cls = [has ? 'can' : 'no', r.id === current ? 'cur' : '', r.kind === 'terrace' ? 'ter' : ''].join(' ');
    return `<polygon class="${cls}" data-room="${r.id}" points="${r.polygon.map((p) => p.join(',')).join(' ')}"><title>${r.name} · ${fmt(r.area_m2)} m²${has ? '' : ' · ' + T.noRender}</title></polygon>`;
  }).join('');
  const walls = f.walls.map(([a, b, c, d]) => `<rect x="${a}" y="${b}" width="${(c - a).toFixed(2)}" height="${(d - b).toFixed(2)}"/>`).join('');
  // натписи: име + m² во поголемите простории, само m² во малите
  const labels = f.rooms.filter((r) => r.label_xz && r.polygon).map((r) => {
    const [x, z] = r.label_xz, big = r.area_m2 >= 12;
    const name = TOUR.rooms[r.id]?.name || r.name;
    return `<g class="lbl${r.id === current ? ' cur' : ''}" transform="translate(${x} ${z})">${big ? `<text class="n" y="-0.08">${name}</text><text class="a" y="0.48">${fmt(r.area_m2)} m²</text>` : `<text class="a" y="0.15">${fmt(r.area_m2)}</text>`}</g>`;
  }).join('');
  return `<svg viewBox="${X0} ${Z0} ${X1 - X0} ${Z1 - Z0}" role="img" aria-label="${T.plan} — ${f.name}">
    <g class="rooms">${rooms}</g><g class="walls">${walls}</g><g class="labels">${labels}</g></svg>`;
}

export function openInterior({ onClose, open3D } = {}) {
  const el = document.createElement('div');
  el.className = 'it';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', T.title);
  el.innerHTML = `
    <header class="it-head">
      <div class="it-tabs" role="tablist">${FLOORS.map((f) => `<button role="tab" data-f="${f}">${H.floors.find((x) => x.id === f).name}</button>`).join('')}</div>
      <div class="it-tools">
        <button class="it-btn" data-a="3d">${T.view3d}</button>
        <button class="it-close" aria-label="${T.close}">×</button>
      </div>
    </header>
    <div class="it-body">
      <section class="it-planbox" aria-label="${T.plan}">
        <div class="it-plan"></div>
        <p class="it-hint">${T.hint}</p>
        <div class="it-extra"></div>
      </section>
      <section class="it-view" aria-live="polite">
        <div class="it-title"><h2></h2><span class="it-area"></span><div class="it-tod" role="group"></div></div>
        <div class="it-photo">
          <img class="it-img" alt="">
          <button class="it-side it-prev" aria-label="${T.prevView}">‹</button>
          <button class="it-side it-next" aria-label="${T.nextView}">›</button>
          <button class="it-zoom" aria-label="${T.fullscreen}">⤢</button>
          <button class="it-360" title="${T.panoTitle}" hidden><span class="it-360-ring"></span>${T.pano}</button>
          <span class="it-count"></span>
        </div>
        <div class="it-thumbs"></div>
        <p class="it-note"></p>
      </section>
    </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  const $ = (s) => el.querySelector(s);
  let floor = null, room = null, list = [], vi = 0, tod = 'day';

  function drawPlan() {
    const f = H.floors.find((x) => x.id === floor);
    $('.it-plan').innerHTML = planSvg(f, room);
    el.querySelectorAll('[data-f]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.f === floor)));
    $('.it-plan').querySelectorAll('polygon.can').forEach((p) => (p.onclick = () => go(p.dataset.room)));
    // бањите немаат позиција на основата -> посебно копче на катот
    const ex = $('.it-extra');
    ex.innerHTML = floor === 'kat' ? `<button class="it-chip${room === 'banji' ? ' on' : ''}">${T.bathrooms} · ${TOUR.rooms.banji.day.length}</button>` : '';
    if (ex.firstChild) ex.firstChild.onclick = () => go('banji');
  }

  function showImage(k) {
    vi = (k + list.length) % list.length;
    const img = $('.it-img');
    img.classList.add('fade');
    const n = new Image(); n.src = src(list[vi]);
    const done = () => { img.src = n.src; img.alt = TOUR.rooms[room].name; img.classList.remove('fade'); };
    if (n.complete) done(); else { n.onload = done; n.onerror = done; }
    $('.it-count').textContent = list.length > 1 ? `${vi + 1} / ${list.length}` : '';
    el.querySelectorAll('.it-thumbs button').forEach((b, i) => b.classList.toggle('on', i === vi));
    const on = el.querySelector('.it-thumbs button.on'); on && on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function renderRoom() {
    const r = TOUR.rooms[room];
    $('.it-title h2').textContent = r.name;
    $('.it-area').textContent = r.area_m2 ? `${fmt(r.area_m2)} m²` : '';
    $('.it-note').textContent = r.note || T.disclaimer;
    const t = $('.it-tod');
    t.innerHTML = r.evening.length ? `<button data-t="day" class="${tod === 'day' ? 'on' : ''}">${T.day}</button><button data-t="evening" class="${tod === 'evening' ? 'on' : ''}">${T.evening}</button>` : '';
    t.querySelectorAll('button').forEach((b) => (b.onclick = () => { tod = b.dataset.t; list = r[tod]; renderRoom(); showImage(0); }));
    $('.it-thumbs').innerHTML = list.map((p, i) => `<button aria-label="${r.name} ${i + 1}"><img src="${thumb(p)}" alt="" loading="lazy"></button>`).join('');
    el.querySelectorAll('.it-thumbs button').forEach((b, i) => (b.onclick = () => showImage(i)));
    el.querySelectorAll('.it-side').forEach((b) => (b.hidden = list.length < 2));
    $('.it-360').hidden = !r.pano;
  }

  function go(id) {
    const r = TOUR.rooms[id];
    room = id;
    if (r.floor) floor = r.floor;
    if (!r[tod].length) tod = 'day';
    list = r[tod];
    drawPlan(); renderRoom(); showImage(0);
  }

  function setFloor(f) {
    if (f === floor) return;
    // прва просторија со рендери на тој кат (ходник / скали)
    const first = { suteren: 'suteren-4', prizemje: 'prizemje-1', kat: 'kat-1' }[f];
    go(first);
  }

  el.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => setFloor(b.dataset.f)));
  $('.it-prev').onclick = () => showImage(vi - 1);
  $('.it-next').onclick = () => showImage(vi + 1);
  $('.it-zoom').onclick = () => openLightbox(list.map((p) => ({ src: src(p), caption: TOUR.rooms[room].name })), vi);
  $('.it-close').onclick = close;
  $('[data-a="3d"]').onclick = () => open3D && open3D();
  // 360° панорама (AI визуелизација), модулот со three.js се вчитува дури на клик
  $('.it-360').onclick = async () => {
    const r = TOUR.rooms[room], btn = $('.it-360');
    if (!r.pano) return;
    const { openPano } = await import('./pano.js');
    openPano({ src: src(r.pano.src), title: r.name, coverage: r.pano.coverage, ai: r.pano.ai, onClose: () => btn.focus() });
  };

  // swipe на сликата
  let sx = null;
  const photo = $('.it-photo');
  photo.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; sx = e.clientX; });
  photo.addEventListener('pointerup', (e) => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 45) showImage(vi + (dx < 0 ? 1 : -1)); });
  const onKey = (e) => {
    if (document.querySelector('.v3d, .lb.open, .pano')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') showImage(vi + 1);
    if (e.key === 'ArrowLeft') showImage(vi - 1);
  };
  document.addEventListener('keydown', onKey);

  function close() {
    document.removeEventListener('keydown', onKey);
    el.classList.add('closing');
    setTimeout(() => { el.remove(); document.body.style.overflow = ''; onClose && onClose(); }, 300);
  }

  go(TOUR.start_room);
  $('.it-close').focus();
  return { close, go };
}
