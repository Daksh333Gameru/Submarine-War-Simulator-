import * as THREE from 'three';
import { getWaveHeight } from './ocean.js';

const MAX_TRAIL_PTS = 160, SAMPLE_DIST = 1.6;
const MAX_PUFFS_HIGH = 180, MAX_PUFFS_LOW = 90, MAX_BOIL = 34;

const RIBBON_VERT = `attribute float aAlpha; attribute float aAcross; varying float vAlpha; varying float vAcross; void main() { vAlpha = aAlpha; vAcross = aAcross; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RIBBON_FRAG = `uniform vec3 uColor; uniform float uOpacity; varying float vAlpha; varying float vAcross; void main() { float c = sin(clamp(vAcross, 0.0, 1.0) * 3.14159265); float core = pow(c, 4.0); float edge = pow(c, 1.3); vec3 col = mix(uColor, vec3(1.0), core * 0.65); float a = clamp(vAlpha * (edge * 0.72 + core * 0.55) * uOpacity, 0.0, 0.94); if (a < 0.008) discard; gl_FragColor = vec4(col, a); }`;
const PUFF_VERT = `attribute float aAlpha; attribute float aSize; varying float vAlpha; void main() { vAlpha = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(aSize * (340.0 / max(8.0, -mv.z)), 2.5, 42.0); gl_Position = projectionMatrix * mv; }`;
const PUFF_FRAG = `uniform sampler2D uMap; uniform vec3 uColor; varying float vAlpha; void main() { float a = texture2D(uMap, gl_PointCoord).a * vAlpha; if (a < 0.008) discard; gl_FragColor = vec4(uColor, a); }`;

/**
 * Lightweight all-tier torpedo launch boil & travel wake visuals:
 * - Soft radial-gradient aqua-white launch boil puffs (no rings/donuts)
 * - Narrow soft-edged wave-tracking seafoam ribbon (~1.2–2.1m wide)
 * - Single-draw-call staggered surface foam puffs fading over ~4–6s
 * Properly cleans up & disposes all resources on hit, expiry, reset, or dispose.
 */
export function createTorpedoTrailSystem(scene, particleTex, initialQuality = 'high') {
  let maxPuffs = initialQuality === 'low' ? MAX_PUFFS_LOW : MAX_PUFFS_HIGH, puffCursor = 0;
  const trails = new Map(), boilPuffs = [];

  const pPos = new Float32Array(MAX_PUFFS_HIGH * 3), pAlpha = new Float32Array(MAX_PUFFS_HIGH);
  const pSize = new Float32Array(MAX_PUFFS_HIGH), pAge = new Float32Array(MAX_PUFFS_HIGH);
  const pMaxAge = new Float32Array(MAX_PUFFS_HIGH), pDriftX = new Float32Array(MAX_PUFFS_HIGH);
  const pDriftZ = new Float32Array(MAX_PUFFS_HIGH), pStartA = new Float32Array(MAX_PUFFS_HIGH);
  const pBaseSize = new Float32Array(MAX_PUFFS_HIGH);
  for (let i = 0; i < MAX_PUFFS_HIGH; i++) pPos[i * 3 + 1] = -9999;

  const puffGeo = new THREE.BufferGeometry();
  puffGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  puffGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1));
  puffGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
  const puffMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: particleTex }, uColor: { value: new THREE.Color(0xe4f7fa) } },
    vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, transparent: true, depthWrite: false,
  });
  const puffPoints = new THREE.Points(puffGeo, puffMat);
  puffPoints.frustumCulled = false; puffPoints.renderOrder = 3; scene.add(puffPoints);

  function setQuality(q) {
    maxPuffs = q === 'low' ? MAX_PUFFS_LOW : MAX_PUFFS_HIGH;
    puffCursor %= maxPuffs; puffGeo.setDrawRange(0, maxPuffs);
  }
  setQuality(initialQuality);

  function emitPuff(x, y, z, vx, vz, size, maxAge, startAlpha) {
    const i = puffCursor; puffCursor = (puffCursor + 1) % maxPuffs;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    pDriftX[i] = vx; pDriftZ[i] = vz; pBaseSize[i] = size; pSize[i] = size;
    pAge[i] = 0; pMaxAge[i] = maxAge; pStartA[i] = startAlpha; pAlpha[i] = startAlpha;
  }

  function spawnLaunchBoil(x, z, time) {
    const wy = getWaveHeight(x, z, time);
    // Bright crisp muzzle flash pop at bow launch
    const flashMat = new THREE.SpriteMaterial({
      map: particleTex, color: 0xffe8b0, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const flashSprite = new THREE.Sprite(flashMat);
    flashSprite.position.set(x, wy + 0.85, z);
    flashSprite.scale.setScalar(4.8);
    flashSprite.renderOrder = 4; scene.add(flashSprite);
    boilPuffs.push({ sprite: flashSprite, mat: flashMat, baseOpacity: 0.92, baseScale: 4.8, vx: 0, vy: 1.6, vz: 0, age: 0, maxAge: 0.24 });

    for (let i = 0; i < 12; i++) {
      if (boilPuffs.length >= MAX_BOIL) { const old = boilPuffs.shift(); scene.remove(old.sprite); old.mat.dispose(); }
      const ang = Math.random() * Math.PI * 2, rad = 0.2 + Math.random() * 1.2, spd = 1.4 + Math.random() * 2.8;
      const baseOpacity = 0.22 + Math.random() * 0.16;
      const mat = new THREE.SpriteMaterial({ map: particleTex, color: 0xe6f8fc, transparent: true, opacity: baseOpacity, depthWrite: false });
      const sprite = new THREE.Sprite(mat), scale = 1.35 + Math.random() * 1.25;
      sprite.position.set(x + Math.cos(ang) * rad, wy + 0.4 + Math.random() * 0.3, z + Math.sin(ang) * rad);
      sprite.scale.setScalar(scale); sprite.renderOrder = 3; scene.add(sprite);
      boilPuffs.push({
        sprite, mat, baseOpacity, baseScale: scale,
        vx: Math.cos(ang) * spd, vy: 0.9 + Math.random() * 1.6, vz: Math.sin(ang) * spd,
        age: 0, maxAge: 0.72 + Math.random() * 0.34,
      });
    }
  }

  function createRibbon(id) {
    const vertCount = MAX_TRAIL_PTS * 2;
    const positions = new Float32Array(vertCount * 3), alphas = new Float32Array(vertCount), across = new Float32Array(vertCount);
    const indices = [];
    for (let i = 0; i < MAX_TRAIL_PTS; i++) { across[i * 2] = 0; across[i * 2 + 1] = 1; }
    for (let i = 0; i < MAX_TRAIL_PTS - 1; i++) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aAcross', new THREE.BufferAttribute(across, 1));
    geo.setIndex(indices); geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xf6fdff) }, uOpacity: { value: 0.78 } },
      vertexShader: RIBBON_VERT, fragmentShader: RIBBON_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 3; scene.add(mesh);
    const rec = { id, mesh, geo, mat, positions, alphas, pts: [], puffTimer: 0, fadeOnly: false, fadeAge: 0 };
    trails.set(id, rec); return rec;
  }

  function rebuildRibbonGeometry(rec, time, globalFade) {
    const pts = rec.pts, n = pts.length;
    if (n < 2) { rec.geo.setDrawRange(0, 0); return; }
    for (let i = 0; i < n; i++) {
      const p = pts[i], frac = i / Math.max(1, n - 1);
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x, tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1; tx /= len; tz /= len;
      const nx = -tz, nz = tx, halfW = THREE.MathUtils.lerp(0.62, 1.85, Math.pow(frac, 0.85));
      const y = getWaveHeight(p.x, p.z, time) + 0.68;
      const vi = i * 2, pi = vi * 3;
      rec.positions[pi] = p.x + nx * halfW; rec.positions[pi + 1] = y; rec.positions[pi + 2] = p.z + nz * halfW;
      rec.positions[pi + 3] = p.x - nx * halfW; rec.positions[pi + 4] = y; rec.positions[pi + 5] = p.z - nz * halfW;
      const alpha = Math.pow(1 - frac, 0.82) * globalFade;
      rec.alphas[vi] = alpha; rec.alphas[vi + 1] = alpha;
    }
    rec.geo.attributes.position.needsUpdate = true; rec.geo.attributes.aAlpha.needsUpdate = true;
    rec.geo.setDrawRange(0, (n - 1) * 6);
  }

  function updateTorpTrail(torp, time, dt) {
    let rec = trails.get(torp.id) || createRibbon(torp.id);
    rec.fadeOnly = false; rec.fadeAge = 0;
    const bx = torp.pos.x + Math.sin(torp.heading) * 2.0, bz = torp.pos.z + Math.cos(torp.heading) * 2.0;
    if (rec.pts.length === 0) rec.pts.unshift({ x: bx, z: bz });
    else {
      const dist = Math.hypot(bx - rec.pts[0].x, bz - rec.pts[0].z);
      if (dist >= SAMPLE_DIST) {
        const steps = Math.min(4, Math.floor(dist / SAMPLE_DIST));
        for (let s = 1; s <= steps; s++) {
          const k = s / steps;
          rec.pts.unshift({ x: THREE.MathUtils.lerp(rec.pts[0].x, bx, k), z: THREE.MathUtils.lerp(rec.pts[0].z, bz, k) });
          if (rec.pts.length > MAX_TRAIL_PTS) rec.pts.pop();
        }
      } else { rec.pts[0].x = bx; rec.pts[0].z = bz; }
    }
    rebuildRibbonGeometry(rec, time, 1.0);
    rec.puffTimer -= dt;
    if (rec.puffTimer <= 0) {
      rec.puffTimer = 0.08;
      const sideX = Math.cos(torp.heading), sideZ = -Math.sin(torp.heading), jitter = (Math.random() - 0.5) * 0.45;
      const px = bx + sideX * jitter, pz = bz + sideZ * jitter;
      emitPuff(px, getWaveHeight(px, pz, time) + 0.62, pz, sideX * jitter * 0.25, sideZ * jitter * 0.25, 1.5 + Math.random() * 0.8, 2.8 + Math.random() * 1.1, 0.34);
    }
  }

  const releaseTrail = (torpId) => { const rec = trails.get(torpId); if (rec) { rec.fadeOnly = true; rec.fadeAge = 0; } };
  const removeTrailNow = (rec) => { scene.remove(rec.mesh); rec.geo.dispose(); rec.mat.dispose(); trails.delete(rec.id); };

  function update(dt, time) {
    for (const rec of Array.from(trails.values())) {
      if (!rec.fadeOnly) continue;
      rec.fadeAge += dt;
      const gFade = Math.max(0, 1 - rec.fadeAge / 4.8);
      if (gFade <= 0.01) removeTrailNow(rec); else rebuildRibbonGeometry(rec, time, gFade);
    }
    for (let i = boilPuffs.length - 1; i >= 0; i--) {
      const b = boilPuffs[i]; b.age += dt; const t = b.age / b.maxAge;
      if (t >= 1) { scene.remove(b.sprite); b.mat.dispose(); boilPuffs.splice(i, 1); continue; }
      b.sprite.position.x += b.vx * dt; b.sprite.position.y += b.vy * dt; b.sprite.position.z += b.vz * dt;
      b.vy *= Math.max(0, 1 - dt * 1.8); b.sprite.scale.setScalar(b.baseScale * (1 + t * 0.85));
      b.mat.opacity = b.baseOpacity * (1 - t) * (1 - t);
    }
    for (let i = 0; i < maxPuffs; i++) {
      if (pAge[i] >= pMaxAge[i]) continue;
      pAge[i] += dt; const t = pAge[i] / pMaxAge[i];
      if (t >= 1) { pAlpha[i] = 0; pPos[i * 3 + 1] = -9999; continue; }
      pPos[i * 3] += pDriftX[i] * dt; pPos[i * 3 + 2] += pDriftZ[i] * dt;
      pPos[i * 3 + 1] = getWaveHeight(pPos[i * 3], pPos[i * 3 + 2], time) + 0.48 + t * 0.25;
      pSize[i] = pBaseSize[i] * (1 + t * 1.05); pAlpha[i] = pStartA[i] * Math.pow(1 - t, 1.25);
    }
    puffGeo.attributes.position.needsUpdate = true; puffGeo.attributes.aAlpha.needsUpdate = true; puffGeo.attributes.aSize.needsUpdate = true;
  }

  function reset() {
    for (const rec of Array.from(trails.values())) removeTrailNow(rec);
    for (const b of boilPuffs) { scene.remove(b.sprite); b.mat.dispose(); }
    boilPuffs.length = 0; pAge.fill(99); pAlpha.fill(0);
    for (let i = 0; i < MAX_PUFFS_HIGH; i++) pPos[i * 3 + 1] = -9999;
    puffGeo.attributes.position.needsUpdate = true; puffGeo.attributes.aAlpha.needsUpdate = true;
  }

  function dispose() { reset(); scene.remove(puffPoints); puffGeo.dispose(); puffMat.dispose(); }

  return { setQuality, spawnLaunchBoil, updateTorpTrail, releaseTrail, update, reset, dispose };
}
