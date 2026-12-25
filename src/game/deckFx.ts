import * as THREE from 'three';

const MAX_SPARKS = 32;
const MAX_TRACERS = 14;
const TRACER_SPEED = 95.0;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v3 = new THREE.Vector3(), _dir = new THREE.Vector3(), _s3 = new THREE.Vector3();

/** Lightweight InstancedMesh armor sparks & fast-moving (~95 m/s) thin bullet tracer streaks. */
export function createDeckFxPool(parentGroup: THREE.Group) {
  const spGeo = new THREE.OctahedronGeometry(0.065, 0);
  const spMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const sparkMesh = new THREE.InstancedMesh(spGeo, spMat, MAX_SPARKS);
  sparkMesh.frustumCulled = false;
  parentGroup.add(sparkMesh);

  // Thin short glowing tracer streak (never giant rods or solid orange spheres)
  const trGeo = new THREE.BoxGeometry(0.015, 0.015, 1.35);
  const trMat = new THREE.MeshBasicMaterial({
    color: 0xffe49e, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const tracerMesh = new THREE.InstancedMesh(trGeo, trMat, MAX_TRACERS);
  tracerMesh.frustumCulled = false;
  parentGroup.add(tracerMesh);

  const sparks = Array.from({ length: MAX_SPARKS }, () => ({ pos: new THREE.Vector3(0, -999, 0), vel: new THREE.Vector3(), life: 0 }));
  const tracers = Array.from({ length: MAX_TRACERS }, () => ({
    origin: new THREE.Vector3(), end: new THREE.Vector3(), dist: 0, maxDist: 0, age: 0, active: false,
  }));
  let sparkCur = 0, tracerCur = 0;

  function spawnSpark(pt: THREE.Vector3, count = 6) {
    for (let i = 0; i < count; i++) {
      const sp = sparks[sparkCur]; sparkCur = (sparkCur + 1) % MAX_SPARKS;
      sp.pos.copy(pt);
      sp.vel.set((Math.random() - 0.5) * 5.5, 1.2 + Math.random() * 4.2, (Math.random() - 0.5) * 5.5);
      sp.life = 0.24 + Math.random() * 0.12;
    }
  }

  function spawnTracer(a: THREE.Vector3, b: THREE.Vector3) {
    const tr = tracers[tracerCur]; tracerCur = (tracerCur + 1) % MAX_TRACERS;
    tr.origin.copy(a); tr.end.copy(b);
    tr.dist = 0; tr.maxDist = Math.max(0.5, a.distanceTo(b));
    tr.age = 0; tr.active = true;
  }

  function update(dt: number) {
    _q.identity();
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = sparks[i];
      if (sp.life > 0) {
        sp.life -= dt; sp.vel.y -= 12 * dt; sp.pos.addScaledVector(sp.vel, dt);
        _s3.setScalar(Math.min(1, sp.life * 4.5));
      } else { sp.pos.set(0, -999, 0); _s3.setScalar(0.001); }
      _m4.compose(sp.pos, _q, _s3); sparkMesh.setMatrixAt(i, _m4);
    }
    sparkMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_TRACERS; i++) {
      const tr = tracers[i];
      if (tr.active) {
        tr.age += dt; tr.dist += TRACER_SPEED * dt;
        if (tr.dist >= tr.maxDist || tr.age > 0.36) tr.active = false;
        const frac = Math.min(1, tr.dist / Math.max(0.01, tr.maxDist));
        _v3.lerpVectors(tr.origin, tr.end, frac);
        _dir.copy(tr.end);
        _m4.lookAt(_v3, _dir, THREE.Object3D.DEFAULT_UP);
        _q.setFromRotationMatrix(_m4);
        _s3.set(1, 1, Math.min(1, tr.maxDist * 0.5));
        _m4.compose(_v3, _q, _s3);
      } else {
        _v3.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_v3, _q, _s3);
      }
      tracerMesh.setMatrixAt(i, _m4);
    }
    tracerMesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    parentGroup.remove(sparkMesh); parentGroup.remove(tracerMesh);
    sparkMesh.dispose(); tracerMesh.dispose();
    spGeo.dispose(); spMat.dispose(); trGeo.dispose(); trMat.dispose();
  }

  return { spawnSpark, spawnTracer, update, dispose };
}
