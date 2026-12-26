import * as THREE from 'three';
import { createResourceTracker } from './resourceTracker.ts';

export const BRIDGE_DECK_Y = 3.48;
export const BRIDGE_Z_AFT = -1.6;
export const BRIDGE_Z_FWD = -8.6;
export const BRIDGE_HALF_W = 2.9;
export const CHAIR_POS = { x: 0, z: -5.55 };

export interface ConsoleSlot { role: 'Helm' | 'Sonar' | 'Torpedo'; x: number; z: number; rotY: number; }
const CONSOLE_SLOTS: readonly ConsoleSlot[] = [
  { role: 'Helm', x: -2.05, z: -6.92, rotY: Math.PI },
  { role: 'Sonar', x: 2.05, z: -6.92, rotY: Math.PI },
  { role: 'Torpedo', x: -2.05, z: -4.25, rotY: -Math.PI * 0.5 },
];

/**
 * Walkable open naval destroyer bridge room replacing the solid front box
 * on hijacked warships. Uses shared low-poly materials + resourceTracker
 * disposal for smooth FPS on mid-range mobile devices (OPPO A54).
 */
export function createWarshipBridge() {
  const rt = createResourceTracker();
  let ship: any = null, root: THREE.Group | null = null, doorLeaf: THREE.Mesh | null = null, guideGroup: THREE.Group | null = null;
  let chairAccentMat: THREE.MeshBasicMaterial | null = null, doorBeaconMat: THREE.MeshBasicMaterial | null = null;
  let radarCtx: CanvasRenderingContext2D | null = null, radarTex: THREE.CanvasTexture | null = null;
  let doorOpenTarget = false, doorOpen = 0, radarAngle = 0, radarAccum = 0;
  const hiddenMeshes: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  const opticHidden: THREE.Object3D[] = [];

  function drawRadar(angle: number) {
    if (!radarCtx || !radarTex) return;
    const c = radarCtx;
    c.fillStyle = '#03131f'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = 'rgba(56,189,248,0.28)'; c.lineWidth = 1.5;
    for (const r of [20, 38, 56]) { c.beginPath(); c.arc(64, 64, r, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(64, 6); c.lineTo(64, 122); c.moveTo(6, 64); c.lineTo(122, 64); c.stroke();
    c.fillStyle = 'rgba(34,211,238,0.22)';
    c.beginPath(); c.moveTo(64, 64); c.arc(64, 64, 56, angle - 0.55, angle); c.closePath(); c.fill();
    c.strokeStyle = '#67e8f9'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + Math.cos(angle) * 56, 64 + Math.sin(angle) * 56); c.stroke();
    c.fillStyle = '#fbbf24'; c.beginPath(); c.arc(82, 38, 3.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#38bdf8'; c.beginPath(); c.arc(64, 64, 3, 0, Math.PI * 2); c.fill();
    radarTex.needsUpdate = true;
  }

  function mount(targetShip: any) {
    if (ship === targetShip && root) return;
    unmount();
    ship = targetShip;
    root = new THREE.Group(); root.name = 'walkable_warship_bridge';

    // Temporarily hide the solid original bridge box & window strip so the panoramic room is open
    const bow = ship?.parts?.bow;
    if (bow) {
      for (const child of bow.children) {
        if (!child.isMesh) continue;
        const p = child.position;
        if ((Math.abs(p.y - 5.4) < 0.3 && Math.abs(p.z + 5.2) < 0.4) || (Math.abs(p.y - 6.7) < 0.3 && Math.abs(p.z + 7.2) < 0.4)) {
          hiddenMeshes.push({ obj: child, vis: child.visible }); child.visible = false;
        }
      }
    }

    const steelMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x334150, roughness: 0.62, metalness: 0.48 }));
    const darkMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x16202b, roughness: 0.56, metalness: 0.58 }));
    const floorMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x1d2733, roughness: 0.8, metalness: 0.28 }));
    const trimMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x4b5d70, roughness: 0.46, metalness: 0.55 }));
    const seatMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72, metalness: 0.18 }));
    const glassMat = rt.track(new THREE.MeshPhysicalMaterial({ color: 0x99d9f2, transparent: true, opacity: 0.13, roughness: 0.08, metalness: 0.15, depthWrite: false, side: THREE.DoubleSide }));
    const stripMat = rt.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const amberStripMat = rt.track(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    doorBeaconMat = rt.track(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    chairAccentMat = rt.track(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(rt.track(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z); root!.add(m); return m;
    };

    const roomD = BRIDGE_Z_AFT - BRIDGE_Z_FWD, midZ = (BRIDGE_Z_AFT + BRIDGE_Z_FWD) * 0.5, ceilY = 6.28;
    // Deck floor, subtle ribs, ceiling & upper riser connecting solidly up to original bridgeTop (y=7.38)
    addBox(BRIDGE_HALF_W * 2, 0.16, roomD + 0.2, 0, BRIDGE_DECK_Y - 0.08, midZ, floorMat);
    for (let rz = -7.8; rz <= -2.2; rz += 1.4) addBox(BRIDGE_HALF_W * 2 - 0.35, 0.02, 0.08, 0, BRIDGE_DECK_Y + 0.01, rz, darkMat);
    addBox(BRIDGE_HALF_W * 2 + 0.28, 0.18, roomD + 0.35, 0, ceilY + 0.09, midZ, steelMat);
    addBox(4.8, 1.05, 3.6, 0, ceilY + 0.68, -6.0, steelMat);
    addBox(0.14, 0.04, 4.6, -1.55, ceilY - 0.02, -5.2, stripMat);
    addBox(0.14, 0.04, 4.6, 1.55, ceilY - 0.02, -5.2, stripMat);

    // Aft bulkhead at z=-1.6 with open armored doorway x: [-0.95, 0.95]
    addBox(1.95, 2.8, 0.22, -1.925, BRIDGE_DECK_Y + 1.4, BRIDGE_Z_AFT, steelMat);
    addBox(1.95, 2.8, 0.22, 1.925, BRIDGE_DECK_Y + 1.4, BRIDGE_Z_AFT, steelMat);
    addBox(1.96, 0.52, 0.24, 0, BRIDGE_DECK_Y + 2.54, BRIDGE_Z_AFT, steelMat);
    addBox(0.14, 2.28, 0.3, -0.96, BRIDGE_DECK_Y + 1.14, BRIDGE_Z_AFT, darkMat);
    addBox(0.14, 2.28, 0.3, 0.96, BRIDGE_DECK_Y + 1.14, BRIDGE_Z_AFT, darkMat);
    addBox(2.08, 0.14, 0.3, 0, BRIDGE_DECK_Y + 2.28, BRIDGE_Z_AFT, darkMat);
    addBox(1.4, 0.08, 0.08, 0, BRIDGE_DECK_Y + 2.38, BRIDGE_Z_AFT + 0.16, doorBeaconMat);

    // Sliding armored blast door leaf (closed when guards alive, slides open to +X)
    doorLeaf = addBox(1.88, 2.24, 0.11, 0, BRIDGE_DECK_Y + 1.12, BRIDGE_Z_AFT + 0.02, trimMat);
    const doorStripe = new THREE.Mesh(rt.track(new THREE.BoxGeometry(1.6, 0.14, 0.13)), amberStripMat);
    doorStripe.position.set(0, -0.05, 0); doorLeaf.add(doorStripe);

    // Lower steel bulwarks + panoramic transparent glass windows & slim steel mullions
    addBox(BRIDGE_HALF_W * 2, 0.94, 0.2, 0, BRIDGE_DECK_Y + 0.47, BRIDGE_Z_FWD, steelMat);
    addBox(0.2, 0.94, roomD, -BRIDGE_HALF_W, BRIDGE_DECK_Y + 0.47, midZ, steelMat);
    addBox(0.2, 0.94, roomD, BRIDGE_HALF_W, BRIDGE_DECK_Y + 0.47, midZ, steelMat);
    const frontGlass = addBox(BRIDGE_HALF_W * 2 - 0.1, 1.86, 0.05, 0, BRIDGE_DECK_Y + 1.87, BRIDGE_Z_FWD, glassMat);
    addBox(0.05, 1.86, roomD - 0.1, -BRIDGE_HALF_W, BRIDGE_DECK_Y + 1.87, midZ, glassMat);
    addBox(0.05, 1.86, roomD - 0.1, BRIDGE_HALF_W, BRIDGE_DECK_Y + 1.87, midZ, glassMat);
    opticHidden.length = 0; opticHidden.push(frontGlass);
    for (const mx of [-2.85, -1.45, 1.45, 2.85]) opticHidden.push(addBox(0.11, 1.88, 0.12, mx, BRIDGE_DECK_Y + 1.87, BRIDGE_Z_FWD, darkMat));
    for (const mz of [-6.3, -4.0]) {
      addBox(0.12, 1.88, 0.11, -BRIDGE_HALF_W, BRIDGE_DECK_Y + 1.87, mz, darkMat);
      addBox(0.12, 1.88, 0.11, BRIDGE_HALF_W, BRIDGE_DECK_Y + 1.87, mz, darkMat);
    }

    // Reuse persistent radar CanvasTexture across remounts to avoid mobile VRAM churn
    if (!radarTex) {
      const rc = document.createElement('canvas'); rc.width = 128; rc.height = 128;
      radarCtx = rc.getContext('2d'); radarTex = new THREE.CanvasTexture(rc);
    }
    drawRadar(0);
    const radarMat = rt.track(new THREE.MeshBasicMaterial({ map: radarTex }));

    // Helm console (port-outer), low central pedestal, Sonar (starboard-outer), Weapons (port-mid) — clear center sightline!
    addBox(1.15, 0.78, 0.60, -2.08, BRIDGE_DECK_Y + 0.39, -7.75, darkMat);
    addBox(1.0, 0.04, 0.32, -2.08, BRIDGE_DECK_Y + 0.80, -7.70, stripMat);
    const wheel = new THREE.Mesh(rt.track(new THREE.TorusGeometry(0.20, 0.026, 6, 16)), trimMat);
    wheel.position.set(-2.08, BRIDGE_DECK_Y + 0.96, -7.42); wheel.rotation.x = -0.35; root.add(wheel);
    addBox(0.90, 0.64, 0.40, 0, BRIDGE_DECK_Y + 0.32, -7.75, darkMat);
    addBox(0.70, 0.04, 0.22, 0, BRIDGE_DECK_Y + 0.66, -7.72, stripMat);
    addBox(1.15, 0.78, 0.60, 2.08, BRIDGE_DECK_Y + 0.39, -7.75, darkMat);
    const rScreen = new THREE.Mesh(rt.track(new THREE.PlaneGeometry(0.62, 0.50)), radarMat);
    rScreen.position.set(2.08, BRIDGE_DECK_Y + 1.04, -7.68); rScreen.rotation.x = -0.28; root.add(rScreen);
    addBox(0.62, 0.86, 1.5, -2.46, BRIDGE_DECK_Y + 0.43, -4.25, darkMat);
    addBox(0.05, 0.30, 1.1, -2.18, BRIDGE_DECK_Y + 1.06, -4.25, amberStripMat);

    // Captain's Command Chair centered at (0, DECK_Y, -5.55) facing forward (-Z)
    const ch = new THREE.Group(); ch.position.set(CHAIR_POS.x, BRIDGE_DECK_Y, CHAIR_POS.z);
    const ped = new THREE.Mesh(rt.track(new THREE.CylinderGeometry(0.18, 0.28, 0.56, 10)), trimMat); ped.position.y = 0.28;
    const baseRing = new THREE.Mesh(rt.track(new THREE.TorusGeometry(0.46, 0.025, 6, 20)), chairAccentMat);
    baseRing.rotation.x = Math.PI / 2; baseRing.position.y = 0.03;
    const seat = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.68, 0.14, 0.62)), seatMat); seat.position.y = 0.58;
    const back = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.66, 0.82, 0.14)), seatMat);
    back.position.set(0, 1.02, 0.26); back.rotation.x = 0.12;
    const headRim = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.48, 0.05, 0.06)), chairAccentMat);
    headRim.position.set(0, 1.44, 0.30);
    const armL = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.1, 0.24, 0.5)), darkMat); armL.position.set(-0.37, 0.76, 0.02);
    const armR = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.1, 0.24, 0.5)), darkMat); armR.position.set(0.37, 0.76, 0.02);
    ch.add(ped, baseRing, seat, back, headRim, armL, armR); root.add(ch);

    // Subtle interior cyan guide chevrons shown once blast door opens
    guideGroup = new THREE.Group();
    const gMat = rt.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(rt.track(new THREE.RingGeometry(0.28, 0.38, 3)), gMat);
      m.rotation.set(-Math.PI / 2, 0, Math.PI / 2); m.position.set(0, BRIDGE_DECK_Y + 0.04, -0.5 - i * 1.45);
      guideGroup.add(m);
    }
    guideGroup.visible = false; root.add(guideGroup);
    doorOpenTarget = false; doorOpen = 0; radarAngle = 0; radarAccum = 0;
    ship.parts.root.add(root);
  }

  function update(dt: number, elapsed: number, showEnterGuide: boolean, highlightChair: boolean) {
    if (!root) return;
    doorOpen = THREE.MathUtils.damp(doorOpen, doorOpenTarget ? 1 : 0, 4.2, dt);
    if (doorLeaf) doorLeaf.position.x = doorOpen * 1.72;
    if (doorBeaconMat) doorBeaconMat.color.setHex(doorOpenTarget ? 0x22d3ee : 0xfbbf24);
    if (guideGroup) {
      guideGroup.visible = showEnterGuide;
      if (showEnterGuide) {
        guideGroup.children.forEach((c, i) => {
          c.position.y = BRIDGE_DECK_Y + 0.04 + Math.sin(elapsed * 5 + i * 0.9) * 0.015;
          const sc = 0.92 + Math.sin(elapsed * 4.5 - i * 0.8) * 0.14; c.scale.set(sc, sc, 1);
        });
      }
    }
    if (chairAccentMat) chairAccentMat.color.setHex(highlightChair ? 0x67e8f9 : 0x0891b2);
    radarAngle += dt * 1.65; radarAccum += dt;
    if (radarAccum >= 0.09) { radarAccum = 0; drawRadar(radarAngle); }
  }

  function clampPlayer(px: number, pz: number): [number, number] {
    if (pz < BRIDGE_Z_AFT + 0.05 && doorOpenTarget) {
      let x = THREE.MathUtils.clamp(px, -2.25, 2.25), z = THREE.MathUtils.clamp(pz, -6.55, BRIDGE_Z_AFT + 0.04);
      if (z > BRIDGE_Z_AFT - 0.35) x = THREE.MathUtils.clamp(x, -0.68, 0.68);
      const dx = x - CHAIR_POS.x, dz = z - CHAIR_POS.z, d = Math.hypot(dx, dz);
      if (d < 0.62) { const k = 0.62 / Math.max(0.01, d); x = CHAIR_POS.x + dx * k; z = CHAIR_POS.z + dz * k; }
      return [x, z];
    }
    const minZ = doorOpenTarget && Math.abs(px) < 0.72 ? -6.55 : BRIDGE_Z_AFT + 0.55;
    return [THREE.MathUtils.clamp(px, -3.55, 3.55), THREE.MathUtils.clamp(pz, minZ, 19.6)];
  }

  function unmount() {
    for (const h of hiddenMeshes) h.obj.visible = h.vis; hiddenMeshes.length = 0; opticHidden.length = 0;
    if (root && root.parent) root.parent.remove(root);
    root = null; doorLeaf = null; guideGroup = null; chairAccentMat = null; doorBeaconMat = null;
    ship = null; doorOpenTarget = false; doorOpen = 0;
    rt.disposeAll();
  }

  return {
    mount, unmount, update, clampPlayer,
    setDoorOpen: (open: boolean) => { doorOpenTarget = open; },
    setOpticView: (on: boolean) => { for (const o of opticHidden) o.visible = !on; },
    isDoorOpen: () => doorOpenTarget,
    isMounted: () => Boolean(root && ship),
    isInsideBridge: (_px: number, pz: number) => pz < BRIDGE_Z_AFT - 0.1,
    isNearChair: (px: number, pz: number) => pz < BRIDGE_Z_AFT - 0.25 && Math.hypot(px - CHAIR_POS.x, pz - CHAIR_POS.z) <= 2.65,
    getChairCamLocal: (out: THREE.Vector3) => out.set(CHAIR_POS.x, BRIDGE_DECK_Y + 1.66, CHAIR_POS.z - 0.08),
    getConsoleSlots: () => CONSOLE_SLOTS,
    getGroup: () => root,
    dispose() { unmount(); if (radarTex) { radarTex.dispose(); radarTex = null; radarCtx = null; } },
  };
}
