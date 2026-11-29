/**
 * Рендер-точки: светечка точка на секоја позиција од data/renders.json.
 * Клик -> вистинскиот рендер на цел екран (со листање низ сите рендери од таа точка).
 * Ентериер: точката е на ознаката на просторијата (во проектот нема позиции на камери).
 * Двор: позициите на камерите C1-C6 од стр. 30. Фасада: една точка пред куќата кон улицата.
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,236,200,1)');
  gr.addColorStop(0.4, 'rgba(255,196,120,0.55)'); gr.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 30, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildHotspots(RENDERS, H, terrainY, extraExterior = []) {
  const roomName = new Map(); const floorY = {};
  for (const f of H.floors) { floorY[f.id] = f.floor_y; for (const r of f.rooms) roomName.set(r.id, r); }
  const groups = new Map();
  const add = (key, pos, floor, title, r) => {
    if (!groups.has(key)) groups.set(key, { key, pos, floor, title, items: [] });
    const url = (f) => import.meta.env.BASE_URL + f.replace(/^public\//, '');
    groups.get(key).items.push({ src: url(r.image), thumb: r.thumb ? url(r.thumb) : null, caption: r.description || title });
  };
  for (const r of RENDERS.renders) {
    if (r.duplicate_of_page) continue;
    if (r.room_id === 'exterior') {
      add('exterior', new THREE.Vector3(6.6, 1.7, 15.6), 'site', CONFIG.viewer.exteriorHotspot, r);
    } else if (r.room_id === 'yard' && r.hotspot_xz) {
      const [x, z] = r.hotspot_xz;
      add('yard-' + r.camera_id, new THREE.Vector3(x, terrainY(x, z) + 1.6, z), 'site', 'Двор', r);
    } else if (r.hotspot_xz && r.floor) {
      const room = roomName.get(r.room_id); const [x, z] = r.hotspot_xz;
      add(r.room_id, new THREE.Vector3(x, floorY[r.floor] + 1.2, z), r.floor, room ? room.name : '', r);
    }
  }
  // R1-R7 (зајдисонце): нема позиција на камера -> кон точката „Фасада“
  const ex = groups.get('exterior');
  if (ex) for (const im of extraExterior) ex.items.push({ src: import.meta.env.BASE_URL + im.file.replace(/^public\//, ''), caption: im.description });
  const tex = glowTexture();
  const group = new THREE.Group(); group.name = 'hotspots';
  const sprites = [];
  for (const gr of groups.values()) {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffffff' });
    const s = new THREE.Sprite(mat);
    s.position.copy(gr.pos); s.scale.setScalar(0.42);
    s.userData = gr; s.renderOrder = 10;
    group.add(s); sprites.push(s);
  }
  let t = 0;
  function update(dt, camera) {
    t += dt;
    for (const s of sprites) {
      if (!s.visible) continue;
      const d = camera.position.distanceTo(s.position);
      const fp = camera.fov > 55;                                    // шетање/тура (прво лице)
      const base = fp ? THREE.MathUtils.clamp(d * 0.04, 0.14, 0.6) : THREE.MathUtils.clamp(d * 0.05, 0.28, 1.1);
      s.scale.setScalar(base * (1 + 0.12 * Math.sin(t * 3 + s.position.x)));
      // одблизу (во самата просторија) точката избледува за да не го попречува погледот
      s.material.opacity = fp ? THREE.MathUtils.smoothstep(d, 0.9, 2.2) : 1;
    }
  }
  function setVisibleFloors(set, { showSite = true } = {}) {
    for (const s of sprites) s.visible = s.userData.floor === 'site' ? showSite : set.has(s.userData.floor);
  }
  return { group, sprites, update, setVisibleFloors, count: sprites.length };
}
