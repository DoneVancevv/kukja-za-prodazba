/**
 * Време од денот: t = 0 утро, 0.5 зајдисонце, 1 ноќ (мазно меѓу нив).
 * Сонцето се движи; на зајдисонце светлото е топло и златно, ноќе се палат ламбите и LED-от.
 * Ориентација: -z = исток (двор), +z = запад (улица), +x = југ.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const KEYS = [
  // t, правец кон сонцето [x(југ), y, z(запад)], боја, јачина, небо горе, небо долу, хемисфера, изложеност, ламби
  { t: 0.0, dir: [0.55, 0.55, -1.0], sun: '#fff1dc', si: 3.0, top: '#7fa9d9', bot: '#dfe8ef', hemi: 0.7, env: 0.55, exp: 1.0, lamps: 0 },
  { t: 0.5, dir: [0.35, 0.16, 1.0], sun: '#ffb066', si: 2.6, top: '#8494c2', bot: '#f0c49c', hemi: 0.5, env: 0.35, exp: 1.05, lamps: 0.35 },
  { t: 1.0, dir: [0.2, 0.9, 0.3], sun: '#7f96c8', si: 0.12, top: '#0b1020', bot: '#1d2436', hemi: 0.12, env: 0.05, exp: 1.2, lamps: 1 },
];

function sample(t) {
  const i = t <= 0.5 ? 0 : 1, a = KEYS[i], b = KEYS[i + 1];
  const k = THREE.MathUtils.smoothstep((t - a.t) / (b.t - a.t), 0, 1);
  const lerp = (x, y) => x + (y - x) * k;
  const col = (x, y) => new THREE.Color(x).lerp(new THREE.Color(y), k);
  return {
    dir: new THREE.Vector3(...a.dir.map((v, j) => lerp(v, b.dir[j]))).normalize(),
    sun: col(a.sun, b.sun), si: lerp(a.si, b.si), top: col(a.top, b.top), bot: col(a.bot, b.bot),
    hemi: lerp(a.hemi, b.hemi), env: lerp(a.env, b.env), exp: lerp(a.exp, b.exp), lamps: lerp(a.lamps, b.lamps),
  };
}

export function createLighting(scene, renderer, mats, lampPoints, { mobile, center }) {
  const sun = new THREE.DirectionalLight('#ffffff', 3);
  sun.castShadow = !mobile;
  if (sun.castShadow) {
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera; s.left = -20; s.right = 20; s.top = 20; s.bottom = -20; s.near = 1; s.far = 80;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  }
  scene.add(sun, sun.target);
  sun.target.position.copy(center);

  // меко амбиентално осветлување (IBL) — многу подобри бои внатре без скапи светла
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const hemi = new THREE.HemisphereLight('#dfe8ef', '#d9d2c6', 1.2);
  scene.add(hemi);

  // небо: голема сфера со вертикален градиент
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying float h; void main(){ gl_FragColor = vec4(mix(bot, top, smoothstep(-0.05, 0.6, h)), 1.0); }',
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.Fog('#dfe8ef', 60, 260);

  // внатрешни ламби ноќе: неколку точкести светла во најголемите простории (без сенки)
  const maxLights = mobile ? 3 : 10;
  const chosen = [...lampPoints].sort((a, b) => (b.area || 6) - (a.area || 6)).slice(0, maxLights);
  const points = chosen.map((p) => {
    const l = new THREE.PointLight('#ffcf94', 0, 7, 1.6);
    l.position.set(p.x, p.y, p.z); l.userData.floor = p.floor;
    scene.add(l); return l;
  });

  let current = 0, visible = null;   // бројот на светла не се менува (без прекомпајлирање на шејдери)
  function setTime(t) {
    current = t;
    const s = sample(t);
    sun.position.copy(center).addScaledVector(s.dir, 40);
    sun.color.copy(s.sun); sun.intensity = s.si;
    hemi.intensity = s.hemi; hemi.color.copy(s.top).lerp(new THREE.Color('#ffffff'), 0.5); hemi.groundColor.set(t > 0.75 ? '#1a1a22' : '#d9d2c6');
    skyMat.uniforms.top.value.copy(s.top); skyMat.uniforms.bot.value.copy(s.bot);
    scene.fog.color.copy(s.bot);
    renderer.toneMappingExposure = s.exp;
    scene.environmentIntensity = s.env;
    mats.lamp.emissiveIntensity = 2.2 * s.lamps;
    mats.led.opacity = s.lamps;
    mats.glass.emissiveIntensity = 0.35 * Math.max(0, s.lamps - 0.3);
    for (const l of points) l.intensity = (!visible || visible.has(l.userData.floor)) ? 6 * s.lamps : 0;
  }
  /** во dollhouse/шетање се палат само светлата на видливите катови */
  function setVisibleFloors(set) { visible = set; setTime(current); }
  setTime(0);
  return { setTime, setVisibleFloors, get time() { return current; }, sun };
}
