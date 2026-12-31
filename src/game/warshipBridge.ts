import * as THREE from 'three';
import { createResourceTracker } from './resourceTracker.ts';
import { buildWarshipBridgeModel, type WarshipBridgeModel } from '../interior/warshipBridgeModel.ts';
import { buildWarshipBowWeapons, type WarshipBowWeapons } from '../models/warshipBowWeapons.ts';

export const BRIDGE_DECK_Y = 3.48;
export const BRIDGE_Z_AFT = -1.6;
export const BRIDGE_Z_FWD = -8.6;
export const BRIDGE_HALF_W = 2.9;
export const CHAIR_POS = { x: 0, z: -5.55 };

export interface ConsoleSlot { role: 'Helm' | 'Sonar' | 'Torpedo'; x: number; z: number; rotY: number; }
// Helmsman port of wheel; Sonar at port side console clear of Chair front-left windshield
const CONSOLE_SLOTS: readonly ConsoleSlot[] = [
  { role: 'Helm', x: -1.35, z: -7.12, rotY: Math.PI - 0.35 },
  { role: 'Sonar', x: -2.02, z: -4.25, rotY: Math.PI * 0.5 },
  { role: 'Torpedo', x: 2.18, z: -6.72, rotY: Math.PI },
];

/**
 * Walkable open naval destroyer bridge room replacing the solid front box
 * on hijacked warships. Delegates 3D architecture to `warshipBridgeModel.ts`
 * and mounts live animated Bow Turret + VLS Missile Cells (`warshipBowWeapons.ts`).
 */
export function createWarshipBridge() {
  const rt = createResourceTracker();
  let ship: any = null, model: WarshipBridgeModel | null = null, bowWeapons: WarshipBowWeapons | null = null;
  let radarCtx: CanvasRenderingContext2D | null = null, radarTex: THREE.CanvasTexture | null = null;
  let doorOpenTarget = false, doorOpen = 0, radarAngle = 0, radarAccum = 0;
  const hiddenMeshes: Array<{ obj: THREE.Object3D; vis: boolean }> = [];

  function drawRadar(angle: number) {
    if (!radarCtx || !radarTex) return;
    const c = radarCtx;
    c.fillStyle = '#031518'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = 'rgba(74,222,128,0.28)'; c.lineWidth = 1.5;
    for (const r of [20, 38, 56]) { c.beginPath(); c.arc(64, 64, r, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(64, 6); c.lineTo(64, 122); c.moveTo(6, 64); c.lineTo(122, 64); c.stroke();
    c.fillStyle = 'rgba(74,222,128,0.22)';
    c.beginPath(); c.moveTo(64, 64); c.arc(64, 64, 56, angle - 0.55, angle); c.closePath(); c.fill();
    c.strokeStyle = '#86efac'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + Math.cos(angle) * 56, 64 + Math.sin(angle) * 56); c.stroke();
    c.fillStyle = '#fbbf24'; c.beginPath(); c.arc(82, 38, 3.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#4ade80'; c.beginPath(); c.arc(64, 64, 3, 0, Math.PI * 2); c.fill();
    radarTex.needsUpdate = true;
  }

  function mount(targetShip: any) {
    if (ship === targetShip && model) return;
    unmount();
    ship = targetShip;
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
    if (!radarTex) {
      const rc = document.createElement('canvas'); rc.width = 128; rc.height = 128;
      radarCtx = rc.getContext('2d'); radarTex = new THREE.CanvasTexture(rc);
    }
    drawRadar(0);
    model = buildWarshipBridgeModel(
      { deckY: BRIDGE_DECK_Y, zAft: BRIDGE_Z_AFT, zFwd: BRIDGE_Z_FWD, halfW: BRIDGE_HALF_W, chairX: CHAIR_POS.x, chairZ: CHAIR_POS.z },
      radarTex
    );
    doorOpenTarget = false; doorOpen = 0; radarAngle = 0; radarAccum = 0;
    try {
      ship.parts.root.add(model.root);
      bowWeapons = buildWarshipBowWeapons(BRIDGE_DECK_Y);
      hiddenMeshes.push(...bowWeapons.hidePlaceholderTurret(ship));
      ship.parts.root.add(bowWeapons.root);
    } catch (e) { console.error('[WarshipBridge] bowWeapons mount failed:', e); }
  }

  function update(dt: number, elapsed: number, showEnterGuide: boolean, highlightChair: boolean, rudder = 0, throttle = 0.5) {
    if (!model) return;
    doorOpen = THREE.MathUtils.damp(doorOpen, doorOpenTarget ? 1 : 0, 4.2, dt);
    model.doorLeaf.position.x = doorOpen * 1.72;
    model.doorBeaconMat.color.setHex(doorOpenTarget ? 0x22d3ee : 0xfbbf24);
    model.setRudder(rudder);
    model.setThrottleVisual(throttle);
    model.guideGroup.visible = showEnterGuide;
    if (showEnterGuide) {
      model.guideGroup.children.forEach((c, i) => {
        c.position.y = BRIDGE_DECK_Y + 0.04 + Math.sin(elapsed * 5 + i * 0.9) * 0.015;
        const sc = 0.92 + Math.sin(elapsed * 4.5 - i * 0.8) * 0.14; c.scale.set(sc, sc, 1);
      });
    }
    model.chairAccentMat.color.setHex(highlightChair ? 0x67e8f9 : 0x0891b2);
    bowWeapons?.update(dt);
    radarAngle += dt * 1.65; radarAccum += dt;
    if (radarAccum >= 0.09) { radarAccum = 0; drawRadar(radarAngle); }
  }

  function clampPlayer(px: number, pz: number, insideOnly = false): [number, number] {
    if (insideOnly || (pz < BRIDGE_Z_AFT + 0.05 && doorOpenTarget)) {
      let x = THREE.MathUtils.clamp(px, -2.12, 2.12);
      let z = THREE.MathUtils.clamp(pz, -6.78, insideOnly ? BRIDGE_Z_AFT - 0.45 : BRIDGE_Z_AFT + 0.04);
      if (!insideOnly && z > BRIDGE_Z_AFT - 0.35) x = THREE.MathUtils.clamp(x, -0.68, 0.68);
      const dx = x - CHAIR_POS.x, dz = z - CHAIR_POS.z, d = Math.hypot(dx, dz);
      if (d < 0.62) { const k = 0.62 / Math.max(0.01, d); x = CHAIR_POS.x + dx * k; z = CHAIR_POS.z + dz * k; }
      return [x, z];
    }
    const minZ = doorOpenTarget && Math.abs(px) < 0.72 ? -6.55 : BRIDGE_Z_AFT + 0.55;
    return [THREE.MathUtils.clamp(px, -3.55, 3.55), THREE.MathUtils.clamp(pz, minZ, 19.6)];
  }

  function unmount() {
    for (const h of hiddenMeshes) h.obj.visible = h.vis; hiddenMeshes.length = 0;
    if (bowWeapons) { bowWeapons.dispose(); bowWeapons = null; }
    if (model) { if (model.root.parent) model.root.parent.remove(model.root); model.dispose(); model = null; }
    ship = null; doorOpenTarget = false; doorOpen = 0; rt.disposeAll();
  }

  return {
    mount, unmount, update, clampPlayer,
    setDoorOpen: (open: boolean) => { doorOpenTarget = open; },
    snapDoorOpen: () => { doorOpenTarget = true; doorOpen = 1; if (model) model.doorLeaf.position.x = 1.72; },
    setOpticView: (on: boolean) => { if (model) for (const o of model.opticHidden) o.visible = !on; },
    setStationHighlight: (st: 'walk' | 'helm' | 'weapons' | 'chair' | null) => { model?.setStationHighlight(st); },
    setRingsVisible: (on: boolean) => { model?.setRingsVisible(on); },
    isDoorOpen: () => doorOpenTarget,
    isMounted: () => Boolean(model && ship),
    isInsideBridge: (_px: number, pz: number) => pz < BRIDGE_Z_AFT - 0.1,
    isNearChair: (px: number, pz: number) => pz < BRIDGE_Z_AFT - 0.25 && Math.hypot(px - CHAIR_POS.x, pz - CHAIR_POS.z) <= 2.65,
    getChairCamLocal: (out: THREE.Vector3) => out.set(CHAIR_POS.x, BRIDGE_DECK_Y + 1.66, CHAIR_POS.z - 0.08),
    getConsoleSlots: () => CONSOLE_SLOTS,
    getGroup: () => model?.root || null,
    getModel: () => model,
    getBowWeapons: () => bowWeapons,
    dispose() { unmount(); if (radarTex) { radarTex.dispose(); radarTex = null; radarCtx = null; } },
  };
}
