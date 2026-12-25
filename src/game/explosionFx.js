import * as THREE from 'three';

/**
 * Realistic naval torpedo detonation meshes: tall white-grey water column plume,
 * soft misty outer spray skirt, brief warm core flash, subtle expanding foam ring,
 * and decaying blast light. No flat orange fireball blobs or floating confetti chunks.
 */
export function createExplosionMeshes(scene) {
  const ringGeo = new THREE.RingGeometry(1.6, 3.4, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const flashGeo = new THREE.SphereGeometry(2.8, 16, 12);
  const colGeo = new THREE.CylinderGeometry(1.4, 3.2, 18, 12, 1, true);
  colGeo.translate(0, 9, 0);
  const skirtGeo = new THREE.ConeGeometry(5.5, 11, 12, 1, true);
  skirtGeo.translate(0, 5.5, 0);

  const blastLight = new THREE.PointLight(0xffcf88, 0, 200, 1.6);
  scene.add(blastLight);

  const blasts = [];
  let blastLightBase = 0;

  function spawn(pos, isShipHit, highQuality, mult) {
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xdff2fa, transparent: true, opacity: isShipHit ? 0.52 : 0.38,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    ring.position.set(pos.x, 0.42, pos.z);
    scene.add(ring);

    const flash = new THREE.Mesh(
      flashGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff8a24, transparent: true, opacity: isShipHit ? 0.95 : 0.6,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    flash.position.set(pos.x, Math.max(1.2, pos.y + 2.4), pos.z);
    scene.add(flash);

    const column = new THREE.Mesh(
      colGeo,
      new THREE.MeshBasicMaterial({
        color: 0xeaf2f6, transparent: true, opacity: isShipHit ? 0.48 : 0.38,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    column.position.set(pos.x, -1.0, pos.z);
    scene.add(column);

    let skirt = null;
    if (isShipHit || highQuality) {
      skirt = new THREE.Mesh(
        skirtGeo,
        new THREE.MeshBasicMaterial({
          color: 0xc2d4df, transparent: true, opacity: 0.32,
          side: THREE.DoubleSide, depthWrite: false,
        }),
      );
      skirt.position.set(pos.x, -0.8, pos.z);
      scene.add(skirt);
    }

    if (highQuality) {
      blastLight.position.set(pos.x, Math.max(4.5, pos.y + 6.5), pos.z);
      blastLightBase = isShipHit ? 20.0 : 9.0;
      blastLight.intensity = blastLightBase;
    }

    blasts.push({
      ring, flash, column, skirt,
      age: 0, maxAge: isShipHit ? (highQuality ? 3.4 : 2.5) : 1.9, mult,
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
        scene.remove(b.ring, b.flash, b.column);
        b.ring.material.dispose();
        b.flash.material.dispose();
        b.column.material.dispose();
        if (b.skirt) { scene.remove(b.skirt); b.skirt.material.dispose(); }
        blasts.splice(i, 1);
        continue;
      }

      const ringScale = 1 + t * (highQuality ? 14 : 9) * b.mult;
      b.ring.scale.set(ringScale, 1, ringScale);
      b.ring.material.opacity = (1 - t) * (1 - t) * 0.48;

      const flashT = Math.min(1, b.age / 0.24);
      b.flash.scale.setScalar((0.9 + flashT * 3.2) * b.mult);
      b.flash.material.opacity = Math.max(0, 1 - flashT) * 0.9;

      const rise = Math.sin(Math.min(1, t * 1.15) * Math.PI);
      const colScale = Math.min(1.0, (highQuality ? 1.0 : 0.72) * b.mult);
      b.column.scale.set((0.6 + t * 0.95) * colScale, (0.2 + rise * 0.95) * colScale, (0.6 + t * 0.95) * colScale);
      b.column.material.opacity = rise * 0.48;

      if (b.skirt) {
        const sRise = Math.sin(Math.min(1, t * 1.3) * Math.PI);
        b.skirt.scale.set((0.65 + t * 1.1) * colScale, (0.18 + sRise * 0.85) * colScale, (0.65 + t * 1.1) * colScale);
        b.skirt.material.opacity = sRise * 0.32;
      }
    }
  }

  function clearActive() {
    blastLightBase = 0;
    blastLight.intensity = 0;
    for (const b of blasts) {
      scene.remove(b.ring, b.flash, b.column);
      b.ring.material.dispose();
      b.flash.material.dispose();
      b.column.material.dispose();
      if (b.skirt) { scene.remove(b.skirt); b.skirt.material.dispose(); }
    }
    blasts.length = 0;
  }

  function dispose() {
    clearActive();
    scene.remove(blastLight);
    blastLight.dispose();
    ringGeo.dispose();
    flashGeo.dispose();
    colGeo.dispose();
    skirtGeo.dispose();
  }

  return { spawn, update, reset: clearActive, dispose };
}
