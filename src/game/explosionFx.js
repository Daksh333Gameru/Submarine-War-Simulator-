import * as THREE from 'three';

function makeSoftFoamRingTex() {
  const S = 128, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d'), cx = S / 2, cy = S / 2;
  ctx.clearRect(0, 0, S, S);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const rad = 42 + Math.sin(a * 7) * 4 + Math.cos(a * 11) * 2.5;
    const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad, r = 6 + (i % 4) * 2.5;
    const g = ctx.createRadialGradient(px, py, 0.8, px, py, r);
    g.addColorStop(0, 'rgba(244,251,255,0.85)');
    g.addColorStop(0.52, 'rgba(206,236,252,0.38)');
    g.addColorStop(1, 'rgba(182,224,248,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSoftPlumeTex() {
  const S = 128, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  for (let i = 0; i < 18; i++) {
    const px = 64 + (Math.random() - 0.5) * 32;
    const py = 24 + Math.random() * 82;
    const r = 18 + Math.random() * 20;
    const g = ctx.createRadialGradient(px, py, 2, px, py, r);
    g.addColorStop(0, 'rgba(245,252,255,0.72)');
    g.addColorStop(0.55, 'rgba(218,240,250,0.30)');
    g.addColorStop(1, 'rgba(195,228,245,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Real-life naval detonation VFX (ZERO solid cylinder/cone tubes or octagonal rings):
 * - Billowing feathered water spray plumes (crossed soft-edge gradient planes)
 * - Soft feathered expanding frothy bubble ring on the surface
 * - Brief warm core flash & decaying blast light
 */
export function createExplosionMeshes(scene) {
  const ringTex = makeSoftFoamRingTex();
  const plumeTex = makeSoftPlumeTex();
  const ringGeo = new THREE.PlaneGeometry(6.8, 6.8);
  ringGeo.rotateX(-Math.PI / 2);
  const flashGeo = new THREE.SphereGeometry(2.6, 14, 10);
  const plumeGeo = new THREE.PlaneGeometry(9.5, 19);
  plumeGeo.translate(0, 9.5, 0);

  const blastLight = new THREE.PointLight(0xffcf88, 0, 200, 1.6);
  scene.add(blastLight);

  const blasts = [];
  let blastLightBase = 0;

  function spawn(pos, isShipHit, highQuality, mult) {
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, opacity: isShipHit ? 0.78 : 0.62,
      side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(pos.x, 0.32, pos.z);
    scene.add(ring);

    const flash = new THREE.Mesh(
      flashGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff9a38, transparent: true, opacity: isShipHit ? 0.92 : 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    flash.position.set(pos.x, Math.max(1.2, pos.y + 2.2), pos.z);
    scene.add(flash);

    const plumeMat = new THREE.MeshBasicMaterial({
      map: plumeTex, transparent: true, opacity: isShipHit ? 0.75 : 0.60,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const plume = new THREE.Group();
    plume.position.set(pos.x, -0.5, pos.z);
    const planeCount = highQuality ? 3 : 2;
    for (let i = 0; i < planeCount; i++) {
      const m = new THREE.Mesh(plumeGeo, plumeMat);
      m.rotation.y = (i / planeCount) * Math.PI;
      plume.add(m);
    }
    scene.add(plume);

    if (highQuality) {
      blastLight.position.set(pos.x, Math.max(4.5, pos.y + 6.5), pos.z);
      blastLightBase = isShipHit ? 20.0 : 9.0;
      blastLight.intensity = blastLightBase;
    }

    blasts.push({
      ring, ringMat, flash, plume, plumeMat,
      age: 0, maxAge: isShipHit ? (highQuality ? 3.1 : 2.3) : 1.75, mult,
    });
  }

  function update(dt, highQuality) {
    if (blastLightBase > 0.1) {
      blastLightBase *= Math.exp(-6.5 * dt);
      blastLight.intensity = blastLightBase;
    } else {
      blastLightBase = 0;
      blastLight.intensity = 0;
    }

    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i];
      b.age += dt;
      const t = b.age / b.maxAge;
      if (t >= 1) {
        scene.remove(b.ring, b.flash, b.plume);
        b.ringMat.dispose();
        b.flash.material.dispose();
        b.plumeMat.dispose();
        blasts.splice(i, 1);
        continue;
      }

      const ringScale = 0.8 + t * (highQuality ? 8.2 : 5.6) * b.mult;
      b.ring.scale.set(ringScale, 1, ringScale);
      b.ringMat.opacity = (1 - t) * (1 - t) * 0.78;

      const flashT = Math.min(1, b.age / 0.22);
      b.flash.scale.setScalar((0.85 + flashT * 3.0) * b.mult);
      b.flash.material.opacity = Math.max(0, 1 - flashT) * 0.88;

      const rise = Math.sin(Math.min(1, t * 1.15) * Math.PI);
      const colScale = Math.min(1.1, (highQuality ? 1.0 : 0.78) * b.mult);
      b.plume.scale.set((0.6 + t * 1.05) * colScale, (0.25 + rise * 0.95) * colScale, (0.6 + t * 1.05) * colScale);
      b.plumeMat.opacity = rise * (1 - t * 0.35) * 0.72;
    }
  }

  function clearActive() {
    blastLightBase = 0;
    blastLight.intensity = 0;
    for (const b of blasts) {
      scene.remove(b.ring, b.flash, b.plume);
      b.ringMat.dispose();
      b.flash.material.dispose();
      b.plumeMat.dispose();
    }
    blasts.length = 0;
  }

  function dispose() {
    clearActive();
    scene.remove(blastLight);
    blastLight.dispose();
    ringGeo.dispose();
    flashGeo.dispose();
    plumeGeo.dispose();
    ringTex.dispose();
    plumeTex.dispose();
  }

  return { spawn, update, reset: clearActive, dispose };
}
