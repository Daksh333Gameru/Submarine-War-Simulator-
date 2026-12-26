import * as THREE from 'three';
import type { RemotePose } from '../net/hijackSync.ts';

interface AvatarSlot {
  peerId: string | null;
  root: THREE.Group;
  sdvGroup: THREE.Group;
  deckGroup: THREE.Group;
  bodyMesh: THREE.Mesh;
  muzzleMesh: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelCtx: CanvasRenderingContext2D | null;
  labelTex: THREE.CanvasTexture;
  lastLabelKey: string;
}

export interface CoopAvatarsApi {
  update: (dt: number, remotes: Map<string, RemotePose>, nameLookup: (peerId: string) => string) => void;
  hideAll: () => void;
  dispose: () => void;
}

const MAX_SLOTS = 3;
const LERP_SPEED = 12;

export function createCoopAvatars(scene: THREE.Scene): CoopAvatarsApi {
  // Shared low-poly geometries & materials (zero per-frame allocations, zero runtime lights)
  const sdvGeo = new THREE.CapsuleGeometry(0.28, 1.35, 4, 8);
  const diverGeo = new THREE.BoxGeometry(0.32, 0.28, 0.65);
  const bodyGeo = new THREE.BoxGeometry(0.52, 1.1, 0.34);
  const headGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
  const gunGeo = new THREE.BoxGeometry(0.09, 0.12, 0.62);
  const flashGeo = new THREE.SphereGeometry(0.14, 6, 6);

  const sdvMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.45, metalness: 0.35 });
  const gearMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.2 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.3 });
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });

  const slots: AvatarSlot[] = [];

  for (let i = 0; i < MAX_SLOTS; i += 1) {
    const root = new THREE.Group();
    root.visible = false;

    const sdvGroup = new THREE.Group();
    const hull = new THREE.Mesh(sdvGeo, sdvMat);
    hull.rotation.x = Math.PI * 0.5;
    const diver = new THREE.Mesh(diverGeo, gearMat);
    diver.position.set(0, 0.22, -0.1);
    sdvGroup.add(hull, diver);

    const deckGroup = new THREE.Group();
    const bodyMesh = new THREE.Mesh(bodyGeo, gearMat);
    bodyMesh.position.y = 0.85;
    const head = new THREE.Mesh(headGeo, helmetMat);
    head.position.y = 1.58;
    const gun = new THREE.Mesh(gunGeo, helmetMat);
    gun.position.set(0.24, 1.05, 0.36);
    const muzzleMesh = new THREE.Mesh(flashGeo, flashMat);
    muzzleMesh.position.set(0.24, 1.05, 0.72);
    muzzleMesh.visible = false;
    deckGroup.add(bodyMesh, head, gun, muzzleMesh);

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 160;
    labelCanvas.height = 40;
    const labelCtx = labelCanvas.getContext('2d');
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.scale.set(1.6, 0.4, 1);
    labelSprite.position.set(0, 2.05, 0);

    root.add(sdvGroup, deckGroup, labelSprite);
    scene.add(root);

    slots.push({
      peerId: null, root, sdvGroup, deckGroup, bodyMesh, muzzleMesh,
      labelSprite, labelCanvas, labelCtx, labelTex, lastLabelKey: '',
    });
  }

  function paintLabel(slot: AvatarSlot, name: string, hp: number, downed: boolean): void {
    const key = `${name}|${Math.round(hp / 10)}|${downed ? 1 : 0}`;
    if (slot.lastLabelKey === key || !slot.labelCtx) return;
    slot.lastLabelKey = key;
    const ctx = slot.labelCtx;
    ctx.clearRect(0, 0, 160, 40);
    ctx.fillStyle = downed ? 'rgba(185,28,28,0.88)' : 'rgba(4,20,34,0.82)';
    ctx.fillRect(6, 4, 148, 32);
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = downed ? '#fef08a' : '#e0f2fe';
    ctx.fillText(downed ? '[REVIVE]' : name.slice(0, 12), 80, 21);
    if (!downed) {
      ctx.fillStyle = 'rgba(15,23,42,0.9)';
      ctx.fillRect(20, 27, 120, 5);
      ctx.fillStyle = hp > 35 ? '#34d399' : '#fb7185';
      ctx.fillRect(20, 27, Math.max(0, Math.min(120, (hp / 100) * 120)), 5);
    }
    slot.labelTex.needsUpdate = true;
  }

  function hideAll(): void {
    for (let i = 0; i < slots.length; i += 1) {
      slots[i].peerId = null;
      slots[i].root.visible = false;
    }
  }

  function update(dt: number, remotes: Map<string, RemotePose>, nameLookup: (peerId: string) => string): void {
    const k = Math.min(1, dt * LERP_SPEED);
    const now = performance.now();

    // Free slots whose peer disconnected
    for (let i = 0; i < slots.length; i += 1) {
      const s = slots[i];
      if (s.peerId && !remotes.has(s.peerId)) {
        s.peerId = null;
        s.root.visible = false;
      }
    }

    remotes.forEach((pose, peerId) => {
      let slot = slots.find((s) => s.peerId === peerId);
      if (!slot) {
        slot = slots.find((s) => s.peerId === null);
        if (!slot) return;
        slot.peerId = peerId;
        slot.root.position.set(pose.x, pose.y, pose.z);
        slot.root.visible = true;
      }
      slot.root.visible = true;
      slot.root.position.x += (pose.x - slot.root.position.x) * k;
      slot.root.position.y += (pose.y - slot.root.position.y) * k;
      slot.root.position.z += (pose.z - slot.root.position.z) * k;
      slot.root.rotation.y += (pose.yaw - slot.root.rotation.y) * k;

      const isSdv = pose.mode === 'sdv';
      slot.sdvGroup.visible = isSdv;
      slot.deckGroup.visible = !isSdv;
      if (!isSdv) {
        slot.deckGroup.position.y = pose.downed ? -0.42 : 0;
        slot.muzzleMesh.visible = !pose.downed && now - pose.muzzleAt < 95;
      }
      paintLabel(slot, nameLookup(peerId), pose.hp, pose.downed);
    });
  }

  function dispose(): void {
    for (let i = 0; i < slots.length; i += 1) {
      const s = slots[i];
      scene.remove(s.root);
      s.labelTex.dispose();
      (s.labelSprite.material as THREE.SpriteMaterial).dispose();
    }
    sdvGeo.dispose(); diverGeo.dispose(); bodyGeo.dispose(); headGeo.dispose(); gunGeo.dispose(); flashGeo.dispose();
    sdvMat.dispose(); gearMat.dispose(); helmetMat.dispose(); flashMat.dispose();
  }

  return { update, hideAll, dispose };
}
