import * as THREE from 'three';
import { HULL_WAKE_VERT, HULL_WAKE_FRAG, WAKE_VERT, WAKE_FRAG } from './wakeShaders.js';

const SEGMENTS = 96, CROSS_DIVS = 6, ROW_VERTS = CROSS_DIVS + 1;
const NODE_STEP_M = 1.8, MAX_AGE_SEC = 10.5;

/**
 * Physically wave-conforming, speed-advected 2-part submarine wake system:
 * breaking bow wave/stern boil + 173m world-locked curving stern Kelvin wake.
 */
export function createSurfaceWakeSystem(scene, particleTex, initialQuality = 'high') {
  let quality = initialQuality;
  const wakeGroup = new THREE.Group();
  scene.add(wakeGroup);
  const neutralRipple = new THREE.DataTexture(new Uint8Array([128, 0, 128, 255]), 1, 1);
  neutralRipple.needsUpdate = true;

  const sharedWaveUniforms = () => ({
    uTime: { value: 0 }, uWaveDetail: { value: 1.0 }, uDetail: { value: 1.0 }, uHdrLinear: { value: 0.0 },
    uRippleTex: { value: neutralRipple }, uRippleCenter: { value: new THREE.Vector2() },
    uRippleSpan: { value: 144.0 }, uUseRipple: { value: 0.0 },
    uFogColor: { value: new THREE.Color(0xc2e4f6) }, uFogDensity: { value: 0.001 },
  });

  // 1. Subdivided hull-attached breaking bow wave & stern boil mesh
  const hullGeo = new THREE.PlaneGeometry(19.0, 50.0, 12, 26);
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.translate(0, 0, -1.0); // Z = -26m (bow) to +24m (stern)
  const hullMat = new THREE.ShaderMaterial({
    uniforms: { ...sharedWaveUniforms(), uFlow: { value: 0 }, uIntensity: { value: 0 } },
    vertexShader: HULL_WAKE_VERT, fragmentShader: HULL_WAKE_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const hullWakeMesh = new THREE.Mesh(hullGeo, hullMat);
  hullWakeMesh.renderOrder = 3;
  wakeGroup.add(hullWakeMesh);

  // 2. Cross-subdivided world-space curved stern wake ribbon
  const vertCount = (SEGMENTS + 1) * ROW_VERTS;
  const positions = new Float32Array(vertCount * 3), uvs = new Float32Array(vertCount * 2);
  const ages = new Float32Array(vertCount), strengths = new Float32Array(vertCount), arcs = new Float32Array(vertCount);
  const indices = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const v = i / SEGMENTS;
    for (let j = 0; j < ROW_VERTS; j++) {
      const vi = i * ROW_VERTS + j;
      uvs[vi * 2] = j / CROSS_DIVS; uvs[vi * 2 + 1] = v;
    }
    if (i < SEGMENTS) {
      for (let j = 0; j < CROSS_DIVS; j++) {
        const a = i * ROW_VERTS + j, b = a + 1, c = (i + 1) * ROW_VERTS + j, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  wakeGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  wakeGeo.setAttribute('aAge', new THREE.BufferAttribute(ages, 1));
  wakeGeo.setAttribute('aStrength', new THREE.BufferAttribute(strengths, 1));
  wakeGeo.setAttribute('aArc', new THREE.BufferAttribute(arcs, 1));
  wakeGeo.setIndex(indices);

  const wakeMat = new THREE.ShaderMaterial({
    uniforms: { ...sharedWaveUniforms(), uHeadArc: { value: 0 } },
    vertexShader: WAKE_VERT, fragmentShader: WAKE_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const ribbonMesh = new THREE.Mesh(wakeGeo, wakeMat);
  ribbonMesh.frustumCulled = false;
  ribbonMesh.renderOrder = 3;
  wakeGroup.add(ribbonMesh);

  const trail = Array.from({ length: SEGMENTS + 1 }, () => ({ x: 0, z: 0, age: MAX_AGE_SEC, str: 0, arc: 0 }));
  let trailAlive = false, hullStr = 0, flowDist = 0, headArc = 0, prevSX = 0, prevSZ = 0, hasPrevS = false;

  // Bow-shoulder sea spray mist (High & Ultra only)
  const MAX_SPRAY = 96;
  const sPos = new Float32Array(MAX_SPRAY * 3), sVel = new Float32Array(MAX_SPRAY * 3), sLife = new Float32Array(MAX_SPRAY);
  for (let i = 0; i < MAX_SPRAY; i++) sPos[i * 3 + 1] = -9999;
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sprayMat = new THREE.PointsMaterial({ map: particleTex, color: 0xf2faff, size: 1.35, transparent: true, opacity: 0.28, depthWrite: false });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false; sprayPoints.renderOrder = 4;
  scene.add(sprayPoints);

  let cursor = 0, carry = 0;

  function setQuality(nextQuality) {
    quality = nextQuality;
    const detailed = quality !== 'low', wDet = detailed ? 1.0 : 0.25;
    hullMat.uniforms.uDetail.value = detailed ? 1.0 : 0.0;
    wakeMat.uniforms.uDetail.value = detailed ? 1.0 : 0.0;
    hullMat.uniforms.uWaveDetail.value = wDet;
    wakeMat.uniforms.uWaveDetail.value = wDet;
    sprayPoints.visible = detailed;
  }
  setQuality(initialQuality);

  function syncUniforms(mat, opts, time, fogColor, fogDensity, hdrLinear) {
    const u = mat.uniforms;
    u.uTime.value = time; u.uHdrLinear.value = hdrLinear ? 1.0 : 0.0;
    if (fogColor) u.uFogColor.value.copy(fogColor);
    if (typeof fogDensity === 'number') u.uFogDensity.value = fogDensity;
    if (opts) {
      u.uUseRipple.value = opts.useRipple ? 1.0 : 0.0;
      if (opts.rippleTex) u.uRippleTex.value = opts.rippleTex;
      if (opts.rippleCenter) u.uRippleCenter.value.copy(opts.rippleCenter);
      if (opts.rippleSpan) u.uRippleSpan.value = opts.rippleSpan;
    }
  }

  function seedTrailAt(sx, sz, fx, fz) {
    for (let i = 0; i <= SEGMENTS; i++) {
      trail[i].x = sx - fx * (i * 0.08); trail[i].z = sz - fz * (i * 0.08);
      trail[i].age = MAX_AGE_SEC; trail[i].str = 0; trail[i].arc = headArc;
    }
  }

  function reset() {
    hullStr = 0; trailAlive = false; hasPrevS = false; carry = 0; hullWakeMesh.visible = false; ribbonMesh.visible = false;
    for (let i = 0; i < MAX_SPRAY; i++) { sLife[i] = 0; sPos[i * 3 + 1] = -9999; } sprayGeo.attributes.position.needsUpdate = true;
  }
  function update(dt, time, subState, fogColor, fogDensity, hdrLinear = false, rippleOpts = null) {
    if (!subState || subState.abandoned) { reset(); return; }
    const sp = subState.position;
    const sinH = Math.sin(subState.heading), cosH = Math.cos(subState.heading);
    const fwdX = -sinH, fwdZ = -cosH, sideX = cosH, sideZ = -sinH;
    const sternX = sp.x - fwdX * 17.5, sternZ = sp.z - fwdZ * 17.5;
    const bowX = sp.x + fwdX * 22.0, bowZ = sp.z + fwdZ * 22.0;

    const surfaceFactor = THREE.MathUtils.clamp(1 - subState.depth / 3.8, 0, 1);
    const speedAbs = Math.abs(subState.speed);
    const moveFactor = THREE.MathUtils.smoothstep(speedAbs, 0.25, 2.8) * (0.42 + 0.58 * THREE.MathUtils.clamp(speedAbs / 12.0, 0, 1));
    const curStrength = surfaceFactor * moveFactor;

    flowDist += subState.speed * dt;
    hullStr += (curStrength - hullStr) * Math.min(1, dt * (curStrength > hullStr ? 3.8 : 1.35));

    hullWakeMesh.visible = hullStr > 0.012;
    if (hullWakeMesh.visible) {
      hullWakeMesh.position.set(sp.x, 0, sp.z); hullWakeMesh.rotation.y = subState.heading;
      hullMat.uniforms.uFlow.value = flowDist; hullMat.uniforms.uIntensity.value = hullStr;
      syncUniforms(hullMat, rippleOpts, time, fogColor, fogDensity, hdrLinear);
    }

    if (!hasPrevS) { prevSX = sternX; prevSZ = sternZ; hasPrevS = true; }
    const stepMove = Math.hypot(sternX - prevSX, sternZ - prevSZ);
    prevSX = sternX; prevSZ = sternZ;
    if (curStrength > 0.02) headArc += stepMove;

    const ageRate = curStrength < 0.04 ? 1.8 : 1.0;
    for (let i = 0; i <= SEGMENTS; i++) trail[i].age = Math.min(MAX_AGE_SEC, trail[i].age + dt * ageRate);

    if (curStrength > 0.02) {
      if (!trailAlive) { seedTrailAt(sternX, sternZ, fwdX, fwdZ); trailAlive = true; }
      let segDist = Math.hypot(sternX - trail[1].x, sternZ - trail[1].z), guard = 0;
      while (segDist >= NODE_STEP_M && guard < 3) {
        guard++;
        for (let i = SEGMENTS; i >= 1; i--) {
          trail[i].x = trail[i - 1].x; trail[i].z = trail[i - 1].z;
          trail[i].age = trail[i - 1].age; trail[i].str = trail[i - 1].str; trail[i].arc = trail[i - 1].arc;
        }
        if (segDist > NODE_STEP_M * 1.4) {
          const frac = NODE_STEP_M / segDist;
          trail[1].x = trail[2].x + (sternX - trail[2].x) * frac;
          trail[1].z = trail[2].z + (sternZ - trail[2].z) * frac;
          trail[1].arc = trail[2].arc + NODE_STEP_M;
        }
        segDist = Math.hypot(sternX - trail[1].x, sternZ - trail[1].z);
      }
      trail[0].x = sternX; trail[0].z = sternZ; trail[0].age = 0; trail[0].str = curStrength; trail[0].arc = headArc;
    }

    let maxActive = 0, lastNx = sideX, lastNz = sideZ;
    for (let i = 0; i <= SEGMENTS; i++) {
      const n = trail[i];
      let nx = sideX, nz = sideZ;
      if (i > 0) {
        const prev = trail[i - 1], next = trail[Math.min(SEGMENTS, i + 1)];
        const tx = prev.x - next.x, tz = prev.z - next.z, tLen = Math.hypot(tx, tz);
        if (tLen > 0.05) {
          nx = -tz / tLen; nz = tx / tLen;
          if (nx * lastNx + nz * lastNz < 0) { nx = -nx; nz = -nz; }
        } else { nx = lastNx; nz = lastNz; }
      }
      lastNx = nx; lastNz = nz;

      const ageNorm = Math.min(1, n.age / MAX_AGE_SEC);
      const distAstern = Math.max(0, headArc - n.arc);
      const halfW = 3.8 + Math.pow(Math.min(1, distAstern / 145.0), 0.72) * 18.5 + ageNorm * 4.5;
      const baseV = i * ROW_VERTS;
      for (let j = 0; j < ROW_VERTS; j++) {
        const across = (j / CROSS_DIVS) * 2 - 1, vi = baseV + j;
        positions[vi * 3] = n.x + nx * (across * halfW); positions[vi * 3 + 1] = 0; positions[vi * 3 + 2] = n.z + nz * (across * halfW);
        ages[vi] = ageNorm; strengths[vi] = n.str; arcs[vi] = n.arc;
      }
      if (n.str * (1 - ageNorm) > maxActive) maxActive = n.str * (1 - ageNorm);
    }

    ribbonMesh.visible = maxActive > 0.012;
    if (!ribbonMesh.visible && curStrength <= 0.02) trailAlive = false;
    if (ribbonMesh.visible) {
      wakeGeo.attributes.position.needsUpdate = true; wakeGeo.attributes.aAge.needsUpdate = true;
      wakeGeo.attributes.aStrength.needsUpdate = true; wakeGeo.attributes.aArc.needsUpdate = true;
      wakeMat.uniforms.uHeadArc.value = headArc;
      syncUniforms(wakeMat, rippleOpts, time, fogColor, fogDensity, hdrLinear);
    }

    if (quality === 'low') return;
    if (surfaceFactor > 0.35 && subState.speed > 3.2) {
      carry += dt * THREE.MathUtils.clamp(speedAbs / 11.0, 0, 1) * 26;
      while (carry >= 1) {
        carry -= 1;
        const side = Math.random() < 0.5 ? -1 : 1, idx = cursor * 3, spread = 0.9 + Math.random() * 1.5;
        sPos[idx] = bowX - fwdX * (Math.random() * 4.0) + sideX * side * spread;
        sPos[idx + 1] = 0.22 + Math.random() * 0.35;
        sPos[idx + 2] = bowZ - fwdZ * (Math.random() * 4.0) + sideZ * side * spread;
        sVel[idx] = sideX * side * (3.0 + Math.random() * 3.4) - fwdX * (1.2 + Math.random() * 2.0);
        sVel[idx + 1] = 1.6 + Math.random() * 2.2;
        sVel[idx + 2] = sideZ * side * (3.0 + Math.random() * 3.4) - fwdZ * (1.2 + Math.random() * 2.0);
        sLife[cursor] = 0.38 + Math.random() * 0.32;
        cursor = (cursor + 1) % MAX_SPRAY;
      }
    }
    for (let i = 0; i < MAX_SPRAY; i++) {
      if (sLife[i] <= 0) continue;
      sLife[i] -= dt;
      const idx = i * 3;
      if (sLife[i] <= 0 || sPos[idx + 1] < -0.8) { sLife[i] = 0; sPos[idx + 1] = -9999; }
      else {
        sPos[idx] += sVel[idx] * dt; sPos[idx + 1] += sVel[idx + 1] * dt; sPos[idx + 2] += sVel[idx + 2] * dt;
        sVel[idx] *= 0.94; sVel[idx + 2] *= 0.94; sVel[idx + 1] -= 9.2 * dt;
      }
    }
    sprayGeo.attributes.position.needsUpdate = true;
  }

  function dispose() {
    scene.remove(wakeGroup, sprayPoints);
    hullGeo.dispose(); hullMat.dispose(); wakeGeo.dispose(); wakeMat.dispose();
    sprayGeo.dispose(); sprayMat.dispose(); neutralRipple.dispose();
  }

  return { wakeMesh: wakeGroup, setQuality, update, reset, dispose };
}
