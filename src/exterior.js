/**
 * Почетен поглед: куќата однадвор преку вистинските рендери, со „вртење“ околу неа.
 * Влечење / ‹ › / стрелки на тастатура = следен поглед. Ден / Зајдисонце / Ноќ.
 * На погледот од улица има копче „ВЛЕЗИ“ точно на влезната врата.
 * Погледите и нивните правци се во data/tour.json (tools/build_tour.py).
 */
import TOUR from '../data/tour.json';
import { CONFIG } from './config.js';
import { openLightbox } from './lightbox.js';
import './styles/exterior.css';

const T = CONFIG.exterior;
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const src = (p) => base + p;

export function initExterior(root, { onEnter }) {
  const views = TOUR.exterior;
  let i = 0, time = 'day', busy = false;

  root.innerHTML = `
    <div class="ex-stage">
      <img class="ex-img on" alt="" draggable="false">
      <img class="ex-img" alt="" draggable="false">
      <button class="ex-door" type="button" hidden><span class="ex-door-ring"></span><span class="ex-door-txt">${T.enter}</span></button>
    </div>
    <div class="ex-shade"></div>
    <div class="ex-bar">
      <div class="ex-compass" aria-hidden="true">
        <svg viewBox="-50 -50 100 100"><circle r="44" class="c"/><text y="-30" class="n">С</text>
          <rect class="h" x="-11" y="-14" width="22" height="28" rx="2"/><g class="cam"><circle cx="0" cy="-36" r="6"/><path d="M0 -29 L-6 -18 L6 -18Z"/></g></svg>
      </div>
      <div class="ex-nav">
        <button class="ex-arrow" data-d="-1" aria-label="${T.prev}">‹</button>
        <div class="ex-label" aria-live="polite"></div>
        <button class="ex-arrow" data-d="1" aria-label="${T.next}">›</button>
      </div>
      <div class="ex-time" role="group" aria-label="${T.timeLabel}">
        <button data-t="day">${T.day}</button><button data-t="sunset">${T.sunset}</button><button data-t="night">${T.night}</button>
      </div>
      <div class="ex-actions">
        <button class="ex-yard" type="button">${T.yard}</button>
        <button class="ex-front" type="button" hidden>${T.backToDoor}</button>
      </div>
    </div>
    <p class="ex-hint">${T.hint}</p>`;

  const $ = (s) => root.querySelector(s);
  const imgs = root.querySelectorAll('.ex-img');
  let front = 0;
  const door = $('.ex-door');

  const pick = (v, t) => v[t] || v.day;

  // копчето „ВЛЕЗИ“ следи каде е вратата на сликата (object-fit: cover)
  function placeDoor() {
    const v = views[i], img = imgs[front];
    if (!v.entrance || !img.naturalWidth) { door.hidden = true; return; }
    const W = root.clientWidth, Hh = root.clientHeight, iw = img.naturalWidth, ih = img.naturalHeight;
    const s = Math.max(W / iw, Hh / ih), dw = iw * s, dh = ih * s;
    door.style.left = `${(W - dw) / 2 + v.entrance.x * dw}px`;
    door.style.top = `${(Hh - dh) / 2 + v.entrance.y * dh}px`;
    door.hidden = false;
  }

  function updateUi() {
    const v = views[i];
    $('.ex-label').textContent = v.label;
    root.querySelectorAll('.ex-time button').forEach((b) => {
      b.classList.toggle('on', b.dataset.t === (v[time] ? time : 'day'));
      b.disabled = !v[b.dataset.t];
      b.title = v[b.dataset.t] ? '' : T.notAvailable;
    });
    $('.ex-front').hidden = !!v.entrance;
    // компас: точката е од страната од која гледаме (0 = север, горе)
    $('.ex-compass .cam').setAttribute('transform', `rotate(${v.bearing})`);
    // соседни слики однапред
    for (const d of [1, -1]) { const n = new Image(); n.src = src(pick(views[(i + d + views.length) % views.length], time)); }
  }

  function show(newI, dir = 1, newTime = time) {
    if (busy) return;
    const v = views[newI];
    const url = src(pick(v, newTime));
    busy = true; door.hidden = true;
    const back = imgs[1 - front], cur = imgs[front];
    back.style.setProperty('--from', `${dir * 6}%`);
    back.classList.remove('on', 'out');
    back.src = url;
    const go = () => {
      cur.style.setProperty('--to', `${-dir * 6}%`);
      cur.classList.add('out'); cur.classList.remove('on');
      back.classList.add('on');
      front = 1 - front; i = newI; time = newTime;
      updateUi();
      setTimeout(() => { cur.classList.remove('out'); busy = false; placeDoor(); }, 750);
    };
    if (back.complete && back.naturalWidth) requestAnimationFrame(go); else back.onload = go;
  }

  const step = (d) => show((i + d + views.length) % views.length, d);
  root.querySelectorAll('.ex-arrow').forEach((b) => (b.onclick = () => step(+b.dataset.d)));
  root.querySelectorAll('.ex-time button').forEach((b) => (b.onclick = () => { if (b.dataset.t !== time) show(i, 0, b.dataset.t); }));
  $('.ex-front').onclick = () => {
    // кратко „вртење“ до влезот по најкраткиот пат
    const target = views.findIndex((v) => v.entrance);
    const d = ((target - i + views.length) % views.length) <= views.length / 2 ? 1 : -1;
    const hop = () => { if (i === target) return; step(d); setTimeout(hop, 800); };
    hop();
  };
  door.onclick = () => { if (!busy) onEnter(); };
  $('.ex-yard').onclick = () => openLightbox([...TOUR.yard.sunset, ...TOUR.yard.night].map((p) => ({ src: src(p), caption: T.yardCaption })), 0);

  // влечење / swipe
  let sx = null;
  const stage = $('.ex-stage');
  stage.addEventListener('pointerdown', (e) => { if (e.target.closest('.ex-door')) return; sx = e.clientX; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointerup', (e) => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); });
  stage.addEventListener('pointercancel', () => (sx = null));
  root.tabIndex = 0;
  root.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); });
  addEventListener('resize', placeDoor);

  imgs[0].onload = () => { placeDoor(); imgs[0].onload = null; };
  imgs[0].src = src(pick(views[0], time));
  updateUi();

  return {
    /** „ВЛЕЗИ“: ако не сме на погледот со вратата, прво кон неа; потоа почнува зумот кон вратата
     *  (Promise се враќа веднаш штом зумот почне, за холот да се претопи врз него). */
    async zoomToDoor() {
      const target = views.findIndex((v) => v.entrance);
      if (i !== target) { show(target, 1); await new Promise((r) => setTimeout(r, 800)); }
      placeDoor();
      root.style.setProperty('--ox', door.style.left || '50%');
      root.style.setProperty('--oy', door.style.top || '60%');
      root.classList.add('entering');
    },
    /** Назад надвор (кога ќе се затвори турата): фасадата се одзумира додека турата бледнее. */
    reset() {
      root.classList.remove('entering');
      setTimeout(placeDoor, 800);
      root.focus({ preventScroll: true });
    },
  };
}
