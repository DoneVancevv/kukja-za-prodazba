/**
 * Двокраки скали во скалишното јадро (стр. 4-6), x 6.30-8.55, z 6.40-9.75.
 *   Лев крак (x 6.30-7.28) оди кон +z (запад), подест долу, десен крак (x 7.57-8.55) се враќа кон -z.
 *   Приземје -> кат: 9 + 8 скалила, газиште 30 cm -> 17 x 17.9 cm = 3.05 m (се совпаѓа со котите).
 *   Сутерен -> приземје: котирани 7 + 6 скалила; висината 2.83 m бара уште 3 завојни скалила на
 *   подестот (на основата има коси линии, но не се котирани) -> 16 x 17.7 cm. ПРЕТПОСТАВКА.
 * Почеток на левиот крак z = 6.40 (точката „почеток“ на основите).
 *
 * „Рампи“ (patches) се користат за одење: висината е мазна функција на позицијата.
 */
const Z0 = 6.4, TREAD = 0.3;
const XL = [6.30, 7.28], XR = [7.57, 8.55], ZEND = 9.75;
const PAD = 0.15;                    // растојание од ѕид за посетителот

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function stairDefs(levels) {
  const yS = levels.suteren_floor, yP = levels.prizemje_floor, yK = levels.kat_floor;
  const hA = (yP - yS) / 16, hB = (yK - yP) / 17;
  const A = { id: 'A', from: 'suteren', to: 'prizemje', y0: yS, h: hA, left: 7, winders: 3, right: 6 };
  const B = { id: 'B', from: 'prizemje', to: 'kat', y0: yP, h: hB, left: 9, winders: 0, right: 8 };
  for (const s of [A, B]) {
    s.zLand = Z0 + (s.left - 1) * TREAD;                 // A: 8.20, B: 8.80
    s.yLand = s.y0 + s.left * s.h;
    s.yLandEnd = s.yLand + s.winders * s.h;
    s.zTop = s.zLand - (s.right - 1) * TREAD;            // 6.70
    s.y1 = s.y0 + (s.left + s.winders + s.right) * s.h;
  }
  return [A, B];
}

/** Рампи за одење: {x0,x1,z0,z1,y(x,z)} */
export function stairPatches(defs) {
  const P = [];
  for (const s of defs) {
    P.push({ stair: s.id, x0: XL[0] + PAD, x1: XL[1] - PAD, z0: Z0 - 0.45, z1: s.zLand,
             y: (x, z) => s.y0 + clamp01((z - Z0) / (s.zLand - Z0)) * (s.yLand - s.y0) });
    P.push({ stair: s.id, x0: XL[0] + PAD, x1: XR[1] - PAD, z0: s.zLand, z1: ZEND - PAD,
             y: (x) => s.yLand + clamp01((x - 6.86) / (7.99 - 6.86)) * (s.yLandEnd - s.yLand) });
    P.push({ stair: s.id, x0: XR[0] + PAD, x1: XR[1] - PAD, z0: Z0 - 0.45, z1: s.zLand,
             y: (x, z) => s.yLandEnd + clamp01((s.zLand - z) / (s.zLand - s.zTop)) * (s.y1 - s.yLandEnd) });
  }
  return P;
}

/** Точки за турата: од подот на долниот кат до горниот (нагоре). */
export function stairWaypoints(s) {
  const xl = (XL[0] + XL[1]) / 2, xr = (XR[0] + XR[1]) / 2;
  return [[xl, Z0 - 0.25], [xl, s.zLand - 0.3], [xl + 0.15, s.zLand + 0.55], [xr - 0.15, s.zLand + 0.55], [xr, s.zLand - 0.3], [xr, 6.2]];
}

/** Геометрија: дабови газишта (како на рендерите), подест, стаклена ограда. */
export function buildStairs(s, bucket, mats, { box }) {
  const T = 0.06;                                   // дебелина на газиште
  for (let i = 1; i < s.left; i++) {
    const y = s.y0 + i * s.h;
    bucket.add(mats.oakFurn, box(XL[0], y - T, Z0 + (i - 1) * TREAD, XL[1], y, Z0 + i * TREAD));
  }
  // подест (со завојни скалила како ленти по x)
  const n = s.winders + 1, w = (XR[1] - XL[0]) / n;
  for (let k = 0; k < n; k++) {
    const y = s.yLand + k * s.h;
    bucket.add(mats.oakFurn, box(XL[0] + k * w, y - 0.2, s.zLand, XL[0] + (k + 1) * w, y, ZEND));
  }
  for (let j = 1; j < s.right; j++) {
    const y = s.yLandEnd + j * s.h;
    bucket.add(mats.oakFurn, box(XR[0], y - T, s.zLand - j * TREAD, XR[1], y, s.zLand - (j - 1) * TREAD));
  }
  // ѕид меѓу краците (x 7.28-7.57) до висина на подестот + стаклена ограда над него
  bucket.add(mats.wall, box(XL[1], s.y0, Z0, XR[0], s.yLand - 0.2, s.zLand));
  bucket.add(mats.glass, box(XL[1] + 0.12, s.y0 + 0.9, Z0, XR[0] - 0.12, s.y1 + 0.95, s.zLand));
}

/** Ограда околу отворот за скалите на горниот кат (z = 6.40, лево). */
export function buildStairRail(yFloor, bucket, mats, { box }) {
  bucket.add(mats.glass, box(XL[0], yFloor, Z0 - 0.03, XR[0], yFloor + 1.0, Z0 + 0.03));
}

export const STAIR_CORE = { XL, XR, Z0, ZEND };
