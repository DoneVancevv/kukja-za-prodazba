/**
 * Материјали во стилот на рендерите: бели ѕидови, светол мермер, топол даб, сив-беж текстил.
 * Текстурите се цртаат процедурално (canvas) — нема датотеки за симнување, мал товар на мобилен.
 * UV координатите на подовите се во метри, па repeat = 1 / големина на мотивот (m).
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const C = CONFIG.colors;

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvasTexture(size, metersPerTile, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / metersPerTile, 1 / metersPerTile);
  t.anisotropy = 8;
  return t;
}

/** Дабов паркет „рибина коска“ — мотив 1.2 m. */
function oakTexture() {
  return canvasTexture(512, 1.2, (g, S) => {
    const r = rng(7);
    g.fillStyle = C.oak; g.fillRect(0, 0, S, S);
    const L = S / 2, W = S / 8;                 // штица 0.6 x 0.15 m
    g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4); g.translate(-S, -S);
    for (let y = 0; y < 2 * S + W; y += W) {
      for (let x = -L; x < 2 * S + L; x += L) {
        const k = 0.86 + r() * 0.22;
        const base = new THREE.Color(C.oak).multiplyScalar(k);
        g.fillStyle = '#' + base.getHexString();
        const off = (Math.round(y / W) % 2) * (L / 2);
        g.fillRect(x + off, y, L - 2, W - 2);
        g.globalAlpha = 0.08; g.fillStyle = '#3b2a1a';
        for (let i = 0; i < 4; i++) g.fillRect(x + off + r() * L, y + r() * W, L * 0.4 * r(), 1);
        g.globalAlpha = 1;
      }
    }
    g.restore();
  });
}

/** Светол мермер, големи плочи 60x120 (мотив 1.2 m). */
function marbleTexture(base = C.marble, veins = 0.10, seed = 3) {
  return canvasTexture(512, 1.2, (g, S) => {
    const r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#8c857c';
    for (let i = 0; i < 14; i++) {
      g.globalAlpha = veins * (0.4 + r());
      g.lineWidth = 0.5 + r() * 1.6;
      g.beginPath();
      let x = r() * S, y = r() * S;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (r() - 0.3) * 120; y += (r() - 0.5) * 120; g.quadraticCurveTo(x - 30, y + 20, x, y); }
      g.stroke();
    }
    g.globalAlpha = 0.35; g.fillStyle = '#cfc8be';
    g.fillRect(0, 0, S, 1); g.fillRect(0, S / 2, S, 1); g.fillRect(0, 0, 1, S);   // фуги
    g.globalAlpha = 1;
  });
}

function plainTile(color, meters) {
  return canvasTexture(256, meters, (g, S) => {
    g.fillStyle = color; g.fillRect(0, 0, S, S);
    const r = rng(11);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.04})`; g.fillRect(r() * S, r() * S, 2, 2); }
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S);
  });
}

export function createMaterials({ mobile }) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const m = {
    wall: std({ color: C.wall, roughness: 0.92 }),
    facade: std({ color: C.facade, roughness: 0.85 }),
    ceiling: std({ color: C.ceiling, roughness: 0.95 }),
    oak: std({ color: '#ffffff', map: oakTexture(), roughness: 0.6 }),
    marble: std({ color: '#ffffff', map: marbleTexture(), roughness: 0.25, metalness: 0.0 }),
    tileOut: std({ color: '#ffffff', map: plainTile(C.tileOut, 0.6), roughness: 0.8 }),
    concrete: std({ color: '#ffffff', map: plainTile(C.concrete, 1.0), roughness: 0.9 }),
    glass: std({ color: C.glass, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22,
                 depthWrite: false, emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0 }),
    frame: std({ color: C.facadeDark, roughness: 0.5, metalness: 0.4 }),
    doorLeaf: std({ color: '#f1efea', roughness: 0.6 }),
    garage: std({ color: C.facadeDark, roughness: 0.55, metalness: 0.3 }),
    fabric: std({ color: C.fabric, roughness: 1 }),
    fabricDark: std({ color: C.fabricDark, roughness: 1 }),
    walnut: std({ color: C.walnut, roughness: 0.55 }),
    oakFurn: std({ color: C.oak, roughness: 0.55 }),
    whiteGloss: std({ color: '#f7f5f2', roughness: 0.3 }),
    stoneWhite: std({ color: '#ffffff', map: marbleTexture('#efebe5', 0.16, 9), roughness: 0.3 }),
    metal: std({ color: C.metal, roughness: 0.35, metalness: 0.7 }),
    green: std({ color: '#5e7a45', roughness: 0.9, flatShading: true }),
    felt: std({ color: '#4e7a52', roughness: 1 }),
    car: std({ color: '#2f3236', roughness: 0.3, metalness: 0.6 }),
    stone: std({ color: C.stone, roughness: 0.95 }),
    // ламби: emissive се пали ноќе (lighting.js)
    lamp: std({ color: '#fffaf0', emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0, roughness: 0.4 }),
    led: new THREE.MeshBasicMaterial({ color: '#ffd59a', transparent: true, opacity: 0 }),
    fire: new THREE.MeshBasicMaterial({ color: '#ff9a3c' }),
  };
  if (mobile) for (const k of ['oak', 'marble', 'tileOut', 'concrete', 'stoneWhite']) m[k].map.anisotropy = 2;
  return m;
}

/** Кој под во која просторија. На стр. 10-12 легендата има само „плочки“ и „таркет“ без шрафура по
 *  просторија, па изборот е според рендерите (ходници/бањи = мермер, собите = даб). Илустративно. */
export function floorMaterialFor(room, mats) {
  if (room.kind === 'terrace') return mats.tileOut;
  if (room.kind === 'garage') return mats.concrete;
  const tiles = ['Ходник', 'Скалишно јадро', 'Бања', 'Тоалет', 'Шпајз', 'Утилити', 'Сауна', 'Помошна просторија'];
  return tiles.includes(room.name) ? mats.marble : mats.oak;
}
