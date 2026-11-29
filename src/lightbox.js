/**
 * Lightbox на цел екран: листање со стрелки/тастатура, swipe на мобилен.
 * Се користи од 3D рендер-точките, а во Фаза 4 и од галеријата.
 * items: [{ src, thumb, caption }]
 */
import './styles/lightbox.css';

let el = null, items = [], idx = 0, onCloseCb = null;

function build() {
  el = document.createElement('div');
  el.className = 'lb';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `
    <button class="lb-close" aria-label="Затвори">×</button>
    <button class="lb-nav lb-prev" aria-label="Претходна">‹</button>
    <figure class="lb-fig"><img class="lb-img" alt=""><figcaption class="lb-cap"></figcaption></figure>
    <button class="lb-nav lb-next" aria-label="Следна">›</button>
    <div class="lb-count"></div>`;
  document.body.appendChild(el);
  el.querySelector('.lb-close').onclick = close;
  el.querySelector('.lb-prev').onclick = () => go(-1);
  el.querySelector('.lb-next').onclick = () => go(1);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  let sx = null, sy = null;
  el.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    else if (dy > 90) close();
    sx = null;
  });
  document.addEventListener('keydown', (e) => {
    if (!el.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  });
}

function show() {
  const it = items[idx], img = el.querySelector('.lb-img');
  img.classList.add('loading');
  img.onload = () => img.classList.remove('loading');
  img.src = it.src; img.alt = it.caption || '';
  el.querySelector('.lb-cap').textContent = it.caption || '';
  el.querySelector('.lb-count').textContent = items.length > 1 ? `${idx + 1} / ${items.length}` : '';
  el.querySelectorAll('.lb-nav').forEach((b) => (b.hidden = items.length < 2));
  // однапред вчитај ја следната
  if (items.length > 1) { const n = new Image(); n.src = items[(idx + 1) % items.length].src; }
}

function go(d) { idx = (idx + d + items.length) % items.length; show(); }

export function openLightbox(list, start = 0, onClose) {
  if (!el) build();
  items = list; idx = start; onCloseCb = onClose || null;
  show();
  el.classList.add('open');
  el.querySelector('.lb-close').focus();
}

export function close() {
  if (!el) return;
  el.classList.remove('open');
  const cb = onCloseCb; onCloseCb = null;
  cb && cb();
}

export const isLightboxOpen = () => !!el && el.classList.contains('open');
