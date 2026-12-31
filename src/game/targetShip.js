import * as THREE from 'three';
import { getWaveHeight } from './ocean.js';
import { sampleHullBuoyancy } from '../graphics/oceanMath.ts';
import { attachUnderwaterCaustics } from './hullCaustics.js';
import { getDeckMetalMat, getHullSteelMat } from '../materials/navalPbr.ts';
import { attachWarshipRuinDetails, createRuinAftermath } from '../models/shipRuinModel.ts';
import { initWarshipDamage, applyWarshipHit, emitWarshipSunk, getShipListTiltRad } from './warshipDamageState.ts';
const _shipBuoy = { heave: 0, pitch: 0, roll: 0 };

/**
 * Builds 44-meter split-hull naval destroyers with navalPbr weathered steel
 * plating, underwater caustics, stern helipads, navigation lights, lifeboats,
 * waterline foam collars, twin bronze propellers, and keel-snap sinking.
 */
export function createTargetShipSystem(scene, spawns, shipTextures = {}) {
  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };

  const hullMat = getHullSteelMat({ color: 0xa6b4c2, roughness: 0.56, metalness: 0.50, normalScale: 0.65 });
  const keelMat = track(new THREE.MeshStandardMaterial({ color: 0x7c2a21, roughness: 0.62, metalness: 0.28 }));
  attachUnderwaterCaustics(hullMat); attachUnderwaterCaustics(keelMat);
  const deckMat = getDeckMetalMat({ color: 0x384450, roughness: 0.76, metalness: 0.30, normalScale: 0.58 });
  const helipadMat = track(new THREE.MeshStandardMaterial({
    map: shipTextures.helipadMap || null, color: 0xffffff, roughness: 0.78, metalness: 0.16,
  }));
  const stripeMat = track(new THREE.MeshStandardMaterial({ color: 0xe84d27, roughness: 0.44, metalness: 0.2 }));
  const funnelMat = getHullSteelMat({ color: 0x4d5863, roughness: 0.64, metalness: 0.46, normalScale: 0.5 });
  const friendlyMat = track(new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.25 }));
  const whiteMat = track(new THREE.MeshStandardMaterial({ color: 0xdce6f0, roughness: 0.45, metalness: 0.18 }));
  const glassMat = track(new THREE.MeshStandardMaterial({ color: 0x091c2a, roughness: 0.10, metalness: 0.84 }));
  const bronzeMat = track(new THREE.MeshStandardMaterial({ color: 0xd8a85c, roughness: 0.22, metalness: 0.9 }));
  const navRedMat = track(new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  const navGreenMat = track(new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  const foamMat = track(new THREE.MeshBasicMaterial({
    color: 0xdcf4ff, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide,
  }));
  const fireMat = track(new THREE.MeshBasicMaterial({ color: 0xff7b1c, transparent: true, opacity: 0.92 }));
  const innerFireMat = track(new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.96 }));

  function makeHalfShape(isBow) {
    const s = new THREE.Shape();
    if (isBow) {
      s.moveTo(-4.3, 0); s.lineTo(-4.2, -10.5);
      s.quadraticCurveTo(-3.4, -18.5, 0, -23.0);
      s.quadraticCurveTo(3.4, -18.5, 4.2, -10.5); s.lineTo(4.3, 0);
    } else {
      s.moveTo(-4.3, 0); s.lineTo(-4.1, 11.5);
      s.quadraticCurveTo(-3.5, 19.0, -2.5, 21.5); s.lineTo(2.5, 21.5);
      s.quadraticCurveTo(3.5, 19.0, 4.1, 11.5); s.lineTo(4.3, 0);
    }
    s.closePath();
    return s;
  }

  const hullOpts = { depth: 3.4, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.2, bevelSegments: 2 };
  const keelOpts = { depth: 2.0, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.65, bevelSegments: 2 };
  const bowHullGeo = track(new THREE.ExtrudeGeometry(makeHalfShape(true), hullOpts)); bowHullGeo.rotateX(Math.PI / 2);
  const bowKeelGeo = track(new THREE.ExtrudeGeometry(makeHalfShape(true), keelOpts)); bowKeelGeo.rotateX(Math.PI / 2);
  const sternHullGeo = track(new THREE.ExtrudeGeometry(makeHalfShape(false), hullOpts)); sternHullGeo.rotateX(Math.PI / 2);
  const sternKeelGeo = track(new THREE.ExtrudeGeometry(makeHalfShape(false), keelOpts)); sternKeelGeo.rotateX(Math.PI / 2);

  const bridgeGeo = track(new THREE.BoxGeometry(5.8, 4.4, 7.2));
  const bridgeWinGeo = track(new THREE.BoxGeometry(5.96, 0.85, 2.4));
  const bridgeTopGeo = track(new THREE.BoxGeometry(6.4, 1.25, 3.4));
  const mastGeo = track(new THREE.CylinderGeometry(0.16, 0.34, 7.8, 10));
  const yardGeo = track(new THREE.CylinderGeometry(0.08, 0.08, 4.2, 8)); yardGeo.rotateZ(Math.PI / 2);
  const radarGeo = track(new THREE.BoxGeometry(3.5, 0.45, 0.4));
  const funnelGeo = track(new THREE.CylinderGeometry(1.12, 1.44, 5.1, 14));
  const funnelCapGeo = track(new THREE.CylinderGeometry(1.16, 1.16, 0.75, 14));
  const turretGeo = track(new THREE.BoxGeometry(2.6, 1.55, 3.0));
  const barrelGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 4.5, 8));
  const navGeo = track(new THREE.SphereGeometry(0.13, 8, 8));
  const helipadGeo = track(new THREE.PlaneGeometry(5.4, 5.4)); helipadGeo.rotateX(-Math.PI / 2);
  const radomeGeo = track(new THREE.SphereGeometry(0.95, 12, 10));
  const foamRingGeo = track(new THREE.RingGeometry(4.4, 5.6, 28)); foamRingGeo.rotateX(-Math.PI / 2); foamRingGeo.scale(1.0, 1.0, 4.4);
  const bilgeGeo = track(new THREE.BoxGeometry(0.28, 0.42, 13.5));
  const rudderGeo = track(new THREE.BoxGeometry(0.24, 1.9, 1.65));
  const shaftGeo = track(new THREE.CylinderGeometry(0.12, 0.12, 5.2, 8)); shaftGeo.rotateX(Math.PI / 2);
  const propBladeGeo = track(new THREE.BoxGeometry(1.1, 0.14, 0.24));
  const fireGeo = track(new THREE.DodecahedronGeometry(2.6, 1));
  const innerFireGeo = track(new THREE.DodecahedronGeometry(1.5, 0));

  function buildShipProp() {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(propBladeGeo, bronzeMat);
      b.rotation.z = (i / 3) * Math.PI; b.rotation.y = 0.42;
      g.add(b);
    }
    return g;
  }

  function buildShipMesh() {
    const root = new THREE.Group();
    const bow = new THREE.Group();
    const bHull = new THREE.Mesh(bowHullGeo, hullMat); bHull.position.y = 3.2; bHull.castShadow = true; bHull.receiveShadow = true;
    const bKeel = new THREE.Mesh(bowKeelGeo, keelMat); bKeel.scale.set(0.84, 1, 0.96);
    const bBilgeL = new THREE.Mesh(bilgeGeo, keelMat); bBilgeL.position.set(-3.1, -1.65, -7.2); bBilgeL.rotation.z = 0.5;
    const bBilgeR = new THREE.Mesh(bilgeGeo, keelMat); bBilgeR.position.set(3.1, -1.65, -7.2); bBilgeR.rotation.z = -0.5;
    const bridge = new THREE.Mesh(bridgeGeo, hullMat); bridge.position.set(0, 5.4, -5.2); bridge.castShadow = true;
    const bridgeWin = new THREE.Mesh(bridgeWinGeo, glassMat); bridgeWin.position.set(0, 6.7, -7.2);
    const bridgeTop = new THREE.Mesh(bridgeTopGeo, whiteMat); bridgeTop.position.set(0, 8.0, -6.0);
    const navPort = new THREE.Mesh(navGeo, navRedMat); navPort.position.set(-3.3, 8.1, -6.2);
    const navStbd = new THREE.Mesh(navGeo, navGreenMat); navStbd.position.set(3.3, 8.1, -6.2);
    const mast = new THREE.Mesh(mastGeo, whiteMat); mast.position.set(0, 11.5, -5.5);
    const yard = new THREE.Mesh(yardGeo, whiteMat); yard.position.set(0, 12.6, -5.5);
    const radar = new THREE.Mesh(radarGeo, stripeMat); radar.position.set(0, 14.5, -5.5);
    const turret = new THREE.Mesh(turretGeo, hullMat); turret.position.set(0, 4.0, -14.2);
    const barrel = new THREE.Mesh(barrelGeo, deckMat); barrel.rotation.x = Math.PI / 2 - 0.12; barrel.position.set(0, 4.3, -16.8);
    bow.add(bHull, bKeel, bBilgeL, bBilgeR, bridge, bridgeWin, bridgeTop, navPort, navStbd, mast, yard, radar, turret, barrel);

    const stern = new THREE.Group();
    const sHull = new THREE.Mesh(sternHullGeo, hullMat); sHull.position.y = 3.2; sHull.castShadow = true; sHull.receiveShadow = true;
    const sKeel = new THREE.Mesh(sternKeelGeo, keelMat); sKeel.scale.set(0.84, 1, 0.96);
    const funnel = new THREE.Mesh(funnelGeo, funnelMat); funnel.position.set(0, 5.6, 4.4); funnel.castShadow = true;
    const fCap = new THREE.Mesh(funnelCapGeo, deckMat); fCap.position.set(0, 8.2, 4.4);
    const aftDeckhouse = new THREE.Mesh(turretGeo, hullMat); aftDeckhouse.position.set(0, 4.1, 11.2);
    const radome = new THREE.Mesh(radomeGeo, whiteMat); radome.position.set(0, 5.35, 11.2);
    const helipad = new THREE.Mesh(helipadGeo, helipadMat); helipad.position.set(0, 3.5, 17.2);
    const rudder = new THREE.Mesh(rudderGeo, keelMat); rudder.position.set(0, -1.6, 19.6);
    const shaftL = new THREE.Mesh(shaftGeo, bronzeMat); shaftL.position.set(-1.7, -1.75, 16.0);
    const shaftR = new THREE.Mesh(shaftGeo, bronzeMat); shaftR.position.set(1.7, -1.75, 16.0);
    const propL = buildShipProp(); propL.position.set(-1.7, -1.75, 18.7);
    const propR = buildShipProp(); propR.position.set(1.7, -1.75, 18.7);
    stern.add(sHull, sKeel, funnel, fCap, aftDeckhouse, radome, helipad, rudder, shaftL, shaftR, propL, propR);

    const foamCollar = new THREE.Mesh(foamRingGeo, foamMat);
    foamCollar.position.set(0, 0.32, -0.5);

    const fireGroup = new THREE.Group();
    const f1 = new THREE.Mesh(fireGeo, fireMat); f1.position.set(0, 2.8, 0);
    const f2 = new THREE.Mesh(innerFireGeo, innerFireMat); f2.position.set(0.4, 3.5, -0.5);
    const f3 = new THREE.Mesh(fireGeo, fireMat); f3.position.set(-0.6, 2.2, 1.8); f3.scale.setScalar(0.75);
    fireGroup.add(f1, f2, f3);
    fireGroup.visible = false;

    const ruin = attachWarshipRuinDetails(bow, stern, track);
    root.add(bow, stern, foamCollar, fireGroup);
    return { root, bow, stern, foamCollar, fireGroup, radar, propL, propR, funnel, mast, ruin };
  }

  const aftermath = createRuinAftermath(scene);
  const POOL_SIZE = Math.max(6, spawns.length);
  const ships = Array.from({ length: POOL_SIZE }, (_, i) => {
    const parts = buildShipMesh();
    const baseYaw = (i % 2 === 0 ? 0.22 : -0.28) + Math.PI / 2;
    const coord = spawns[i] || [0, -140 - i * 80];
    const active = i < spawns.length;
    parts.root.position.set(coord[0], 0, coord[1]); parts.root.rotation.order = 'YXZ';
    parts.root.rotation.y = baseYaw; parts.root.visible = active; scene.add(parts.root);
    return { id: `enemy-${i}`, team: 'enemy', parts, x: coord[0], z: coord[1], baseYaw, heading: baseYaw, ai: null, phase: i * 1.4, active, alive: active, sinkAge: 0, rollSign: i % 2 === 0 ? 1 : -1 };
  });

  function resetShip(ship, x = ship.x, z = ship.z) {
    ship.team = 'enemy'; ship.x = x; ship.z = z; ship.heading = ship.baseYaw; ship.active = true; ship.alive = true; ship.sinkAge = 0; initWarshipDamage(ship);
    ship.parts.radar.material = stripeMat; ship.parts.root.visible = true; ship.parts.root.position.set(x, 0, z); ship.parts.root.rotation.set(0, ship.baseYaw, 0);
    ship.parts.bow.position.set(0, 0, 0); ship.parts.bow.rotation.set(0, 0, 0); ship.parts.stern.position.set(0, 0, 0); ship.parts.stern.rotation.set(0, 0, 0);
    ship.parts.funnel.rotation.set(0, 0, 0); ship.parts.mast.rotation.set(0, 0, 0); ship.parts.ruin.reset();
    ship.parts.fireGroup.visible = false; ship.parts.foamCollar.visible = true;
  }
  function convertToFriendly(ship) { if (ship) { ship.team = 'player'; ship.alive = true; ship.parts.radar.material = friendlyMat; } }

  function setSpawns(coords = []) {
    aftermath.reset();
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (i < coords.length) resetShip(s, coords[i][0], coords[i][1]);
      else {
        s.active = false; s.alive = false; s.sinkAge = 0; s.isSinking = false; s.parts.ruin.reset();
        s.parts.fireGroup.visible = false; s.parts.foamCollar.visible = false; s.parts.root.visible = false;
      }
    }
  }

  function hitShip(ship, sourceTeam = 'player', dmg = 1) {
    if (sourceTeam !== 'player' || !ship || !ship.active || !ship.alive) return false;
    const res = applyWarshipHit(ship, dmg);
    if (!res.sunk) {
      if (res.damageStage >= 2) { ship.parts.fireGroup.visible = true; ship.parts.ruin.setRuined(true, 0, 0.1); }
      return false;
    }
    ship.alive = false; ship.sinkAge = 0; ship.parts.ruin.setRuined(true, 0, 0);
    ship.parts.fireGroup.visible = false; ship.parts.foamCollar.visible = true;
    aftermath.spawnAftermath(ship.x, ship.z); emitWarshipSunk(ship.x, ship.z, ship.id);
    return true;
  }

  function getCounts() {
    let total = 0, remaining = 0;
    for (let i = 0; i < ships.length; i++) if (ships[i].active && ships[i].team === 'enemy') { total++; if (ships[i].alive) remaining++; }
    return { total, remaining, sunk: total - remaining };
  }

  function update(dt, time, emitShipSmoke) {
    aftermath.update(dt, time);
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (!s.active) continue;
      if (s.alive) {
        sampleHullBuoyancy(s.x, s.z, s.heading, 19, 4.2, time, 2, _shipBuoy);
        const stg = s.damageStage || 0, listRad = getShipListTiltRad(stg, s.rollSign);
        s.parts.root.position.set(s.x, _shipBuoy.heave - 0.35 - (stg === 2 ? 0.45 : 0), s.z);
        s.parts.root.rotation.set(_shipBuoy.pitch, s.heading, _shipBuoy.roll + listRad);
        const pulse = 1.0 + Math.sin(time * 2.1 + s.phase) * 0.04;
        s.parts.foamCollar.scale.set(pulse, 1, pulse);
        s.parts.radar.rotation.y += dt * (stg === 2 ? 0.4 : 1.6); s.parts.propL.rotation.z += dt * 4.5; s.parts.propR.rotation.z -= dt * 4.5;
        if (stg >= 1 && emitShipSmoke) emitShipSmoke(s.x, Math.max(2.6, s.parts.root.position.y + 4.2), s.z, dt * (stg === 2 ? 0.95 : 0.35));
        if (stg >= 2) { s.parts.fireGroup.visible = true; s.parts.ruin.setRuined(true, time, 0.12); }
      } else if (s.sinkAge < 4.6) {
        s.sinkAge += dt;
        const t = s.sinkAge, settle = Math.min(1, t / 3.9), eased = settle * settle * (1.2 - 0.2 * settle);
        const heave = t < 0.7 ? Math.sin((t / 0.7) * Math.PI) * 0.65 : 0, sinkDrop = eased * 13.5;
        s.parts.root.position.set(s.x, heave - sinkDrop - 0.35, s.z);
        s.parts.root.rotation.set(eased * 0.16, s.heading, s.rollSign * eased * 0.64);
        s.parts.bow.rotation.x = eased * 0.22; s.parts.stern.rotation.x = -eased * 0.18;
        s.parts.funnel.rotation.z = s.rollSign * eased * 0.36; s.parts.mast.rotation.x = -eased * 0.42;
        s.parts.ruin.setRuined(true, time, eased);
        const foamPulse = 1.0 + eased * 0.45;
        s.parts.foamCollar.scale.set(foamPulse, 1, foamPulse); s.parts.foamCollar.visible = sinkDrop < 9.5;
        if (Math.random() < dt * 8) aftermath.spawnBubbles(s.x, s.z, 1);
        if (sinkDrop < 7.2 && emitShipSmoke) emitShipSmoke(s.x, Math.max(0.4, s.parts.root.position.y + 3.0), s.z, dt * 0.85);
        if (s.sinkAge >= 4.6) { s.parts.foamCollar.visible = false; s.parts.root.visible = false; }
      }
    }
  }

  function findHit(pos, opts = {}) {
    const ownerId = opts.ownerId || null, team = opts.team || 'player';
    if (team === 'enemy') return null;
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (!s.active || !s.alive || s.team === 'player' || (ownerId && s.id === ownerId)) continue;
      if ((pos.x - s.x) ** 2 + (pos.z - s.z) ** 2 < 484 && pos.y > -12.5) return s;
    }
    return null;
  }

  function dispose() {
    aftermath.dispose();
    for (const s of ships) scene.remove(s.parts.root);
    for (const d of disposables) d.dispose();
  }

  return { ships, setSpawns, convertToFriendly, hitShip, getCounts, findHit, update, dispose };
}
