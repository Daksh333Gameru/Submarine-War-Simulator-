import * as THREE from 'three';
import type { RemotePose } from '../net/hijackSync.ts';
import { createThirdPersonCarbine, type ThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { applySkinToThirdPersonCarbine } from '../weapons/skinApplier.ts';

interface AvatarSlot {
  peerId: string | null;
  root: THREE.Group;
  sdvGroup: THREE.Group;
  deckGroup: THREE.Group;
  bodyMesh: THREE.Mesh;
  muzzleMesh: THREE.Mesh;
  carbine: ThirdPersonCarbine;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelCtx: CanvasRenderingContext2D | null;
  labelTex: THREE.CanvasTexture;
  lastLabelKey: string;
  lastSkinId: string;
}

export interface CoopAvatarsApi {
  update: (dt: number, remotes: Map<string, RemotePose>, nameLookup: (peerId: string) => string, skinLookup?: (peerId: string) => string) => void;
  hideAll: () => void;
  dispose: () => void;
}

const MAX_SLOTS = 3;
const LERP_SPEED = 12;

export function createCoopAvatars(scene: THREE.Scene): CoopAvatarsApi {
  const sdvGeo = new THREE.CapsuleGeometry(0.28, 1.35, 4, 8);
  const diverGeo = new THREE.BoxGeometry(0.32, 0.28, 0.65);
  const bodyGeo = new THREE.CapsuleGeometry(0.22, 0.62, 4, 8);
  const headGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const flashGeo = new THREE.SphereGeometry(0.12, 6, 6);

  const sdvMat = new THREE.MeshStandardMaterial({ color: 0xd98a1c, roughness: 0.42, metalness: 0.30 });
  const gearMat = new THREE.MeshStandardMaterial({ color: 0x1a2d45, roughness: 0.72, metalness: 0.14 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x222a34, roughness: 0.52, metalness: 0.32 });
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
    head.position.y = 1.54;
    const carbine = createThirdPersonCarbine(1.0);
    carbine.root.position.set(0.24, 1.05, 0.28);
    const muzzleMesh = new THREE.Mesh(flashGeo, flashMat);
    muzzleMesh.position.set(0.24, 1.06, 0.82);
    muzzleMesh.visible = false;
    deckGroup.add(bodyMesh, head, carbine.root, muzzleMesh);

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
      peerId: null, root, sdvGroup, deckGroup, bodyMesh, muzzleMesh, carbine,
      labelSprite, labelCanvas, labelCtx, labelTex, lastLabelKey: '', lastSkinId: '',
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

  function update(dt: number, remotes: Map<string, RemotePose>, nameLookup: (peerId: string) => string, skinLookup?: (peerId: string) => string): void {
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
        const skinId = skinLookup ? skinLookup(peerId) : 'standard';
        if (skinId !== slot.lastSkinId) { slot.lastSkinId = skinId; applySkinToThirdPersonCarbine(slot.carbine.root, skinId); }
      }
      paintLabel(slot, nameLookup(peerId), pose.hp, pose.downed);
    });
  }

  function dispose(): void {
    for (let i = 0; i < slots.length; i += 1) {
      const s = slots[i];
      scene.remove(s.root);
      s.carbine.dispose();
      s.labelTex.dispose();
      (s.labelSprite.material as THREE.SpriteMaterial).dispose();
    }
    sdvGeo.dispose(); diverGeo.dispose(); bodyGeo.dispose(); headGeo.dispose(); flashGeo.dispose();
    sdvMat.dispose(); gearMat.dispose(); helmetMat.dispose(); flashMat.dispose();
  }

  return { update, hideAll, dispose };
}
