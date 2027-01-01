import * as THREE from 'three';
import { createThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applyGunSkin } from '../weapons/skinApplier.ts';
import { DOOR_ZS, type DoorState } from './subBoarderAi.ts';
import { STATIONS } from './crewPoses.js';

export function isEffectivelyVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) { if (!cur.visible) return false; cur = cur.parent; }
  return true;
}

function hasExcludedAncestor(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const n = cur.name;
    if (n === 'interior_volumetric_cones' || n === 'sub_defense_fx' || n === 'enemy_raider_rhib' || n === 'sub_crew_root') return true;
    cur = cur.parent;
  }
  return false;
}

function tagInteriorSurface(obj: THREE.Object3D): 'steel' | 'console' | 'pipe' {
  const p = obj.position, m = (obj as THREE.Mesh).material as any, col = m?.color?.getHex?.() ?? 0;
  if (p.y >= 2.9 && (col === 0x992b26 || col === 0xb88620 || col === 0x45525e)) return 'pipe';
  if (m?.emissiveMap || (col === 0x2c3742 && p.z > -5.5 && p.z < 0.8 && Math.abs(p.x) > 0.9)) return 'console';
  return 'steel';
}

/** Collects strict solid-only interior meshes (excludes BackSide hull, light cones, decals, rings, planes). */
export function collectInteriorObstacles(scene: THREE.Scene): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as any, gt = m.geometry?.type;
    if (!m.isMesh || !m.geometry || hasExcludedAncestor(m)) return;
    if (mat?.side === THREE.BackSide || mat?.transparent || mat?.depthWrite === false) return;
    if (gt === 'TorusGeometry' || gt === 'CircleGeometry' || gt === 'RingGeometry' || gt === 'PlaneGeometry') return;
    if (!m.userData.fxSurface) m.userData.fxSurface = tagInteriorSurface(m);
    out.push(m);
  });
  return out;
}

/** Builds sliding bulkhead door meshes, control-room top hatch lid/glow, and allied defense carbines. */
export function buildSubDefenseProps(fxGroup: THREE.Group, doors: DoorState[], obstacles: THREE.Mesh[]) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const doorMat = trk(new THREE.MeshStandardMaterial({ color: 0x3f4d5b, roughness: 0.44, metalness: 0.78 }));
  const stripeMat = trk(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.25 }));
  const doorGeo = trk(new THREE.BoxGeometry(1.52, 2.08, 0.16));
  const stripeGeo = trk(new THREE.BoxGeometry(1.38, 0.14, 0.19));
  const doorMeshes = doors.map((d, idx) => {
    const dm = new THREE.Mesh(doorGeo, doorMat);
    const bar = new THREE.Mesh(stripeGeo, stripeMat);
    bar.visible = false; dm.add(bar);
    dm.position.set(1.52, 1.08, d.z); dm.userData.fxSurface = 'steel'; dm.userData.doorIdx = idx; dm.userData.lockBar = bar; dm.visible = false;
    fxGroup.add(dm); obstacles.push(dm); return dm;
  });
  const hatchLid = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 16)), doorMat);
  hatchLid.position.set(0, 4.02, -1.4); hatchLid.userData.fxSurface = 'steel'; fxGroup.add(hatchLid);
  const hatchGlow = new THREE.Mesh(
    trk(new THREE.CircleGeometry(0.65, 20)),
    trk(new THREE.MeshBasicMaterial({ color: 0x9be2ff, transparent: true, opacity: 0.96, side: THREE.DoubleSide })),
  );
  hatchGlow.rotation.x = Math.PI / 2; hatchGlow.position.set(0, 4.92, -1.4); hatchGlow.visible = false; fxGroup.add(hatchGlow);
  const hatchPatch = new THREE.Group(); hatchPatch.position.set(0, 4.0, -1.4); hatchPatch.visible = false;
  const pPlate = new THREE.Mesh(trk(new THREE.BoxGeometry(0.96, 0.06, 0.96)), trk(new THREE.MeshStandardMaterial({ color: 0x4f5c69, roughness: 0.56, metalness: 0.72 })));
  const pWeld = new THREE.Mesh(trk(new THREE.RingGeometry(0.45, 0.52, 4)), stripeMat);
  pWeld.rotation.set(-Math.PI / 2, 0, Math.PI / 4); pWeld.position.y = -0.032;
  hatchPatch.add(pPlate, pWeld); fxGroup.add(hatchPatch);
  const initSkin = getEquippedSkinId();
  const allyGuns = [STATIONS.helmSeated, STATIONS.sonar, STATIONS.torpedo].map((st) => {
    const c = createThirdPersonCarbine(0.92);
    applyGunSkin(c.root, initSkin);
    c.root.position.set(st.x, 1.15, st.z + (st.z < -10 ? 0.35 : -0.35));
    c.root.visible = false; fxGroup.add(c.root); return c;
  });
  return {
    doorMeshes, hatchLid, hatchGlow, hatchPatch, allyGuns,
    dispose: () => { for (const g of allyGuns) g.dispose(); disposables.forEach((d) => d.dispose()); },
  };
}

export function createInitialDoors(): DoorState[] {
  return DOOR_ZS.map((z, idx) => ({ idx, z, sealed: false, hits: 0, breachTimer: 0, openT: 1 }));
}
