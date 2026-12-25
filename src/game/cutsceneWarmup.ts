import * as THREE from 'three';
import { CREW_PROFILES } from './crewTextures.js';
import { buildCrewMember } from './crewModel.js';
import { createBoardingProps } from './boardingProps.js';
import { createSdvMesh, createWhiteFlagMesh } from './sdvMesh.ts';
import { createSurrenderPack, type SurrenderPack } from './subWreckFx.ts';

export const SURRENDER_BUBBLES = 24;

export interface CutsceneCache {
  quality: string;
  crew: any[];
  props: any;
  sdv: any;
  whiteFlag: any;
  surrenderBeam: THREE.Mesh;
  surrenderBeamMat: THREE.MeshBasicMaterial;
  surrenderSpot: THREE.SpotLight;
  surrenderBubbles: THREE.InstancedMesh;
  uwSurface: THREE.Mesh;
  uwSurfaceMat: THREE.MeshBasicMaterial;
  surrenderPack: SurrenderPack;
  warmed: boolean;
}

/**
 * Pre-builds and warms boarding-cutscene sailor rigs, procedural skin/uniform textures,
 * props, SDV, white flag, surrender spotlight cone/light, bubbles, and GPU shader programs
 * during title-screen idle time so transitions start instantaneously with zero freeze.
 */
export function createCutsceneWarmup(scene: any, subRoot: any, renderer: any, camera: any, maxAniso = 4, pooledSurrenderSpot: THREE.SpotLight | null = null) {
  let cache: CutsceneCache | null = null;
  let idleHandle: number | null = null;
  let disposed = false;

  function warmHiddenMeshes(roots: any[]) {
    if (!renderer || !scene || !camera) return;
    const saved: Array<{ obj: any; vis: boolean; fc: boolean }> = [];
    for (let r = 0; r < roots.length; r++) {
      if (!roots[r]) continue;
      roots[r].traverse((o: any) => {
        if (o.isMesh || o.isGroup || o.isLight) {
          saved.push({ obj: o, vis: o.visible, fc: o.frustumCulled });
          o.visible = true;
          o.frustumCulled = false;
        }
      });
    }
    const restore = () => {
      for (let i = 0; i < saved.length; i++) {
        saved[i].obj.visible = saved[i].vis;
        saved[i].obj.frustumCulled = saved[i].fc;
      }
    };
    try {
      if (typeof renderer.compileAsync === 'function') {
        const res = renderer.compileAsync(scene, camera);
        if (res && typeof res.then === 'function') {
          res.then(restore, restore);
          return;
        }
      } else if (typeof renderer.compile === 'function') {
        renderer.compile(scene, camera);
      }
    } catch {
      /* ignore warmup errors on constrained WebGL drivers */
    }
    restore();
  }

  function buildCache(quality: string, skipCompile = false): CutsceneCache {
    if (cache && cache.quality === quality) return cache;
    disposeCache();
    const props = createBoardingProps(scene, subRoot, quality);
    props.setVisible(false);
    const crew = CREW_PROFILES.map((p) => {
      const m = buildCrewMember(p, quality, maxAniso);
      m.root.visible = false;
      subRoot.add(m.root);
      return m;
    });
    const sdv = createSdvMesh(); sdv.root.visible = false; scene.add(sdv.root);
    const whiteFlag = createWhiteFlagMesh(); whiteFlag.root.visible = false; sdv.root.add(whiteFlag.root);

    const bGeo = new THREE.SphereGeometry(0.09, 5, 4);
    const bMat = new THREE.MeshBasicMaterial({ color: 0xe0faff, transparent: true, opacity: 0.42, depthWrite: false });
    const surrenderBubbles = new THREE.InstancedMesh(bGeo, bMat, SURRENDER_BUBBLES);
    surrenderBubbles.frustumCulled = false; surrenderBubbles.visible = false;
    scene.add(surrenderBubbles);

    const cGeo = new THREE.ConeGeometry(4.2, 48, 12, 1, true);
    cGeo.translate(0, -24, 0); cGeo.rotateX(Math.PI / 2);
    const surrenderBeamMat = new THREE.MeshBasicMaterial({
      color: 0xeefbff, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const surrenderBeam = new THREE.Mesh(cGeo, surrenderBeamMat);
    surrenderBeam.visible = false;
    scene.add(surrenderBeam);

    const surrenderSpot = pooledSurrenderSpot || new THREE.SpotLight(0xeefbff, 0, 180, 0.24, 0.55, 1.2);
    surrenderSpot.intensity = 0;
    if (!pooledSurrenderSpot) {
      surrenderSpot.target = sdv.root;
      surrenderSpot.visible = false;
      scene.add(surrenderSpot);
    }

    const sGeo = new THREE.PlaneGeometry(160, 160); sGeo.rotateX(Math.PI / 2);
    const uwSurfaceMat = new THREE.MeshBasicMaterial({ color: 0x8be9fd, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    const uwSurface = new THREE.Mesh(sGeo, uwSurfaceMat); uwSurface.visible = false; scene.add(uwSurface);
    const surrenderPack = createSurrenderPack(scene, subRoot);

    cache = { quality, crew, props, sdv, whiteFlag, surrenderBeam, surrenderBeamMat, surrenderSpot, surrenderBubbles, uwSurface, uwSurfaceMat, surrenderPack, warmed: !skipCompile };
    if (!skipCompile) {
      warmHiddenMeshes([props.hatchGroup, props.rhib, sdv.root, whiteFlag.root, surrenderBeam, surrenderSpot, surrenderBubbles, uwSurface, ...surrenderPack.allRoots, ...crew.map((c) => c.root)]);
    }
    return cache;
  }

  function scheduleIdleWarmup(quality: string) {
    if (disposed || (cache && cache.quality === quality)) return;
    cancelIdle();
    const run = () => {
      idleHandle = null;
      if (!disposed) buildCache(quality, false);
    };
    const ric = (window as any).requestIdleCallback;
    if (typeof ric === 'function') {
      idleHandle = ric(run, { timeout: 650 });
    } else {
      idleHandle = window.setTimeout(run, 180);
    }
  }

  function cancelIdle() {
    if (idleHandle === null) return;
    const cic = (window as any).cancelIdleCallback;
    if (typeof cic === 'function') {
      try { cic(idleHandle); } catch { /* ignore */ }
    }
    clearTimeout(idleHandle);
    idleHandle = null;
  }

  function acquire(quality: string): CutsceneCache {
    cancelIdle();
    if (!cache || cache.quality !== quality) return buildCache(quality, true);
    return cache;
  }

  function disposeCache() {
    if (!cache) return;
    for (const c of cache.crew) {
      subRoot.remove(c.root);
      c.dispose();
    }
    if (cache.sdv) { scene.remove(cache.sdv.root); cache.sdv.dispose(); }
    if (cache.whiteFlag) cache.whiteFlag.dispose();
    if (cache.surrenderBubbles) {
      scene.remove(cache.surrenderBubbles);
      cache.surrenderBubbles.geometry.dispose();
      (cache.surrenderBubbles.material as THREE.Material).dispose();
    }
    if (cache.surrenderBeam) {
      scene.remove(cache.surrenderBeam);
      cache.surrenderBeam.geometry.dispose();
      cache.surrenderBeamMat.dispose();
    }
    if (cache.surrenderSpot) {
      cache.surrenderSpot.intensity = 0;
      if (!pooledSurrenderSpot) {
        scene.remove(cache.surrenderSpot);
        cache.surrenderSpot.dispose();
      }
    }
    if (cache.uwSurface) {
      scene.remove(cache.uwSurface);
      cache.uwSurface.geometry.dispose();
      cache.uwSurfaceMat.dispose();
    }
    if (cache.surrenderPack) cache.surrenderPack.dispose();
    cache.props.dispose();
    cache = null;
  }

  function dispose() {
    disposed = true;
    cancelIdle();
    disposeCache();
  }

  return { scheduleIdleWarmup, acquire, dispose };
}
