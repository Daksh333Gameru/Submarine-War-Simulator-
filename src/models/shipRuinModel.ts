import * as THREE from 'three';
import { getWaveHeight } from '../game/ocean.js';
import { getVfxTierConfig } from '../fx/vfxQuality.ts';

const MAX_AFTERMATH_SLICKS = 6;
const MAX_FLOAT_DEBRIS = 30;
const MAX_BUBBLES = 36;
const AFTERMATH_DURATION = 14.0;

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _euler = new THREE.Euler();
const _vA = new THREE.Vector3(), _s3 = new THREE.Vector3();

function makeOilSlickTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ox = 64 + Math.cos(a) * (10 + (i % 3) * 7), oy = 64 + Math.sin(a) * (8 + (i % 2) * 9);
    const r = 24 + (i % 4) * 8;
    const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, r);
    g.addColorStop(0, 'rgba(6,8,12,0.72)');
    g.addColorStop(0.55, 'rgba(18,22,28,0.42)');
    g.addColorStop(1, 'rgba(10,14,18,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export interface WarshipRuinController {
  setRuined: (on: boolean, elapsed?: number, sinkProgress?: number) => void;
  reset: () => void;
}

/**
 * Adds jagged torn steel plates, dark inner hull ribs/bulkheads, matte-black soot zone,
 * and internal molten-orange glow planes (strictly inside the cavity, zero extra lights)
 * to a split-hull warship so sunk vessels look like genuine battle ruins.
 */
export function attachWarshipRuinDetails(
  bow: THREE.Group,
  stern: THREE.Group,
  track: <T extends { dispose: () => void }>(x: T) => T
): WarshipRuinController {
  const sootMat = track(new THREE.MeshStandardMaterial({ color: 0x101316, roughness: 0.96, metalness: 0.14 }));
  const ribMat = track(new THREE.MeshStandardMaterial({ color: 0x1c2229, roughness: 0.90, metalness: 0.34 }));
  const moltenMat = track(new THREE.MeshStandardMaterial({
    color: 0xff5a18, emissive: 0xff3b08, emissiveIntensity: 1.8,
    roughness: 0.38, metalness: 0.08, side: THREE.DoubleSide,
  }));

  const ruinGroupBow = new THREE.Group();
  const ruinGroupStern = new THREE.Group();
  const add = (parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    parent.add(m); return m;
  };

  // Exposed dark inner bulkhead ribs & molten cavity glow strictly inside the mid-hull break
  add(ruinGroupBow, new THREE.BoxGeometry(7.2, 3.0, 0.32), ribMat, 0, 1.4, -0.35);
  add(ruinGroupStern, new THREE.BoxGeometry(7.2, 3.0, 0.32), ribMat, 0, 1.4, 0.35);
  add(ruinGroupBow, new THREE.PlaneGeometry(5.6, 2.2), moltenMat, 0, 1.5, -0.16, 0, Math.PI, 0);
  add(ruinGroupStern, new THREE.PlaneGeometry(5.6, 2.2), moltenMat, 0, 1.5, 0.16, 0, 0, 0);
  add(ruinGroupBow, new THREE.BoxGeometry(8.2, 0.25, 3.4), sootMat, 0, 3.38, -2.0);
  add(ruinGroupStern, new THREE.BoxGeometry(8.2, 0.25, 3.4), sootMat, 0, 3.38, 2.0);

  // Jagged torn steel plating shards along both halves of the snapped keel
  for (let i = 0; i < 6; i++) {
    const x = -3.4 + i * 1.36;
    add(ruinGroupBow, new THREE.BoxGeometry(0.95, 0.32 + (i % 2) * 0.24, 1.85 + (i % 3) * 0.55), i % 2 === 0 ? sootMat : ribMat, x, 1.1 + (i % 3) * 0.85, 0.45, 0.22 * (i % 2 ? 1 : -1), (i - 2.5) * 0.14, (i - 2.5) * 0.18);
    add(ruinGroupStern, new THREE.BoxGeometry(0.95, 0.32 + (i % 2) * 0.24, 1.85 + (i % 3) * 0.55), i % 2 === 0 ? ribMat : sootMat, x, 1.0 + ((i + 1) % 3) * 0.85, -0.45, -0.20 * (i % 2 ? 1 : -1), (i - 2.5) * -0.12, (i - 2.5) * -0.16);
  }

  ruinGroupBow.visible = false;
  ruinGroupStern.visible = false;
  bow.add(ruinGroupBow);
  stern.add(ruinGroupStern);

  function setRuined(on: boolean, elapsed = 0, sinkProgress = 0) {
    ruinGroupBow.visible = on;
    ruinGroupStern.visible = on;
    if (!on) return;
    const cfg = getVfxTierConfig();
    const quench = Math.max(0.2, 1 - sinkProgress * 0.72);
    const flicker = 0.84 + Math.sin(elapsed * 19.0) * 0.16;
    moltenMat.emissiveIntensity = cfg.ruinBreachGlow * quench * flicker;
  }

  function reset() {
    ruinGroupBow.visible = false;
    ruinGroupStern.visible = false;
  }

  return { setRuined, reset };
}

interface AftermathSlick { x: number; z: number; age: number; max: number; scale: number; active: boolean; }
interface FloatDebris { x: number; z: number; vx: number; vz: number; age: number; max: number; sz: number; yaw: number; phase: number; active: boolean; }
interface Bubble { x: number; y: number; z: number; age: number; max: number; active: boolean; }

/**
 * Pooled ~14s sinking aftermath system: drifting oil slick patches, charred bobbing
 * debris riding getWaveHeight(), and rising air-bubble columns from flooded hulls.
 */
export function createRuinAftermath(scene: THREE.Scene) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const slickTex = trk(makeOilSlickTex());
  const slickGeo = trk(new THREE.PlaneGeometry(18, 18)); slickGeo.rotateX(-Math.PI / 2);
  const slickMat = trk(new THREE.ShaderMaterial({
    uniforms: { uMap: { value: slickTex } },
    vertexShader: `attribute float aAlpha; varying vec2 vUv; varying float vAlpha;
      void main(){ vUv=uv; vAlpha=aAlpha; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying float vAlpha;
      void main(){ vec4 t=texture2D(uMap,vUv); float a=t.a*vAlpha; if(a<0.01) discard; gl_FragColor=vec4(t.rgb,a); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  const slickAlphas = new Float32Array(MAX_AFTERMATH_SLICKS);
  const slickAttr = new THREE.InstancedBufferAttribute(slickAlphas, 1);
  slickGeo.setAttribute('aAlpha', slickAttr);
  const slickMesh = new THREE.InstancedMesh(slickGeo, slickMat, MAX_AFTERMATH_SLICKS); slickMesh.frustumCulled = false; scene.add(slickMesh);

  const debGeo = trk(new THREE.BoxGeometry(1.15, 0.24, 0.85));
  const debMat = trk(new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.90, metalness: 0.28 }));
  const debMesh = new THREE.InstancedMesh(debGeo, debMat, MAX_FLOAT_DEBRIS); debMesh.frustumCulled = false; scene.add(debMesh);

  const bubGeo = trk(new THREE.SphereGeometry(0.32, 6, 5));
  const bubMat = trk(new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.52, depthWrite: false }));
  const bubMesh = new THREE.InstancedMesh(bubGeo, bubMat, MAX_BUBBLES); bubMesh.frustumCulled = false; scene.add(bubMesh);

  const slicks: AftermathSlick[] = Array.from({ length: MAX_AFTERMATH_SLICKS }, () => ({ x: 0, z: 0, age: 99, max: AFTERMATH_DURATION, scale: 1, active: false }));
  const debris: FloatDebris[] = Array.from({ length: MAX_FLOAT_DEBRIS }, () => ({ x: 0, z: 0, vx: 0, vz: 0, age: 99, max: AFTERMATH_DURATION, sz: 1, yaw: 0, phase: 0, active: false }));
  const bubbles: Bubble[] = Array.from({ length: MAX_BUBBLES }, () => ({ x: 0, y: 0, z: 0, age: 99, max: 1.5, active: false }));
  let sCur = 0, dCur = 0, bCur = 0;

  function spawnAftermath(x: number, z: number) {
    const cfg = getVfxTierConfig();
    if (cfg.ruinOilSlick) {
      const s = slicks[sCur]; sCur = (sCur + 1) % MAX_AFTERMATH_SLICKS;
      s.x = x; s.z = z; s.age = 0; s.max = AFTERMATH_DURATION; s.scale = 0.7; s.active = true;
    }
    const count = cfg.ruinDebrisCount;
    for (let i = 0; i < count; i++) {
      const d = debris[dCur]; dCur = (dCur + 1) % MAX_FLOAT_DEBRIS;
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 8;
      d.x = x + Math.cos(a) * r; d.z = z + Math.sin(a) * r;
      d.vx = Math.cos(a) * (0.2 + Math.random() * 0.45); d.vz = Math.sin(a) * (0.2 + Math.random() * 0.45);
      d.age = 0; d.max = AFTERMATH_DURATION * (0.85 + Math.random() * 0.25);
      d.sz = 0.75 + Math.random() * 0.75; d.yaw = Math.random() * Math.PI * 2; d.phase = Math.random() * 6.28; d.active = true;
    }
  }

  function spawnBubbles(x: number, z: number, count = 2) {
    for (let i = 0; i < count; i++) {
      const b = bubbles[bCur]; bCur = (bCur + 1) % MAX_BUBBLES;
      b.x = x + (Math.random() - 0.5) * 7.5; b.y = -3.8 - Math.random() * 2.5; b.z = z + (Math.random() - 0.5) * 7.5;
      b.age = 0; b.max = 1.2 + Math.random() * 0.7; b.active = true;
    }
  }

  function update(dt: number, elapsed: number) {
    _q.identity();
    for (let i = 0; i < MAX_AFTERMATH_SLICKS; i++) {
      const s = slicks[i];
      if (s.active) {
        s.age += dt; const t = s.age / s.max;
        if (t >= 1) s.active = false;
        const sc = 0.8 + t * 1.45;
        _vA.set(s.x + t * 3.5, getWaveHeight(s.x, s.z, elapsed) + 0.14, s.z);
        _s3.set(sc, 1, sc); _m4.compose(_vA, _q, _s3);
        slickAlphas[i] = t < 0.12 ? (t / 0.12) * 0.78 : Math.max(0, (1 - (t - 0.12) / 0.88) * 0.78);
      } else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); slickAlphas[i] = 0; }
      slickMesh.setMatrixAt(i, _m4);
    }
    slickMesh.instanceMatrix.needsUpdate = true; slickAttr.needsUpdate = true;

    for (let i = 0; i < MAX_FLOAT_DEBRIS; i++) {
      const d = debris[i];
      if (d.active) {
        d.age += dt; const t = d.age / d.max;
        if (t >= 1) d.active = false;
        d.x += d.vx * dt; d.z += d.vz * dt;
        const wy = getWaveHeight(d.x, d.z, elapsed);
        const fade = t > 0.75 ? Math.max(0.01, (1 - t) / 0.25) : 1.0;
        _vA.set(d.x, wy + 0.04, d.z);
        _euler.set(Math.sin(elapsed * 2.1 + d.phase) * 0.16, d.yaw, Math.cos(elapsed * 1.7 + d.phase) * 0.18);
        _q.setFromEuler(_euler); _s3.setScalar(d.sz * fade); _m4.compose(_vA, _q, _s3);
      } else { _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      debMesh.setMatrixAt(i, _m4);
    }
    debMesh.instanceMatrix.needsUpdate = true;

    _q.identity();
    for (let i = 0; i < MAX_BUBBLES; i++) {
      const b = bubbles[i];
      if (b.active) {
        b.age += dt; const t = b.age / b.max;
        if (t >= 1) b.active = false;
        b.y += 3.6 * dt;
        _vA.set(b.x, Math.min(0.15, b.y), b.z); _s3.setScalar(0.5 + t * 1.2); _m4.compose(_vA, _q, _s3);
      } else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      bubMesh.setMatrixAt(i, _m4);
    }
    bubMesh.instanceMatrix.needsUpdate = true;
  }

  function reset() {
    for (const s of slicks) s.active = false;
    for (const d of debris) d.active = false;
    for (const b of bubbles) b.active = false;
    _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3);
    for (let i = 0; i < MAX_AFTERMATH_SLICKS; i++) slickMesh.setMatrixAt(i, _m4);
    for (let i = 0; i < MAX_FLOAT_DEBRIS; i++) debMesh.setMatrixAt(i, _m4);
    for (let i = 0; i < MAX_BUBBLES; i++) bubMesh.setMatrixAt(i, _m4);
    slickMesh.instanceMatrix.needsUpdate = true; debMesh.instanceMatrix.needsUpdate = true; bubMesh.instanceMatrix.needsUpdate = true;
    slickAlphas.fill(0); slickAttr.needsUpdate = true;
  }
  reset();

  function dispose() {
    for (const m of [slickMesh, debMesh, bubMesh]) { scene.remove(m); m.dispose(); }
    for (const d of disposables) d.dispose();
  }

  return { spawnAftermath, spawnBubbles, update, reset, dispose };
}
