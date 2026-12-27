import * as THREE from 'three';

export interface MuzzleFlashFx {
  root: THREE.Group;
  trigger: (rollRad: number, scale?: number) => void;
  update: (flashOn: boolean) => void;
  dispose: () => void;
}

function makeStarFlashTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = s * 0.5, cy = s * 0.5;
    // Soft compact radial core (zero harsh triangle polygon!)
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.32);
    g.addColorStop(0.0, 'rgba(255,248,215,0.95)');
    g.addColorStop(0.28, 'rgba(255,190,82,0.72)');
    g.addColorStop(0.62, 'rgba(255,112,24,0.22)');
    g.addColorStop(1.0, 'rgba(255,80,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    // 5 crisp small tapered star streaks
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * Math.PI * 2 + 0.18);
      const sg = ctx.createLinearGradient(0, 0, 0, -s * 0.46);
      sg.addColorStop(0.0, 'rgba(255,244,196,0.90)');
      sg.addColorStop(0.38, 'rgba(255,172,56,0.52)');
      sg.addColorStop(1.0, 'rgba(255,96,12,0.0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(-s * 0.032, 0);
      ctx.lineTo(0, -s * (0.38 + (i % 2) * 0.09));
      ctx.lineTo(s * 0.032, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeSmokePuffTexture(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 0, s * 0.5, s * 0.5, s * 0.48);
    g.addColorStop(0.0, 'rgba(205,215,225,0.42)');
    g.addColorStop(0.5, 'rgba(175,188,200,0.18)');
    g.addColorStop(1.0, 'rgba(150,165,180,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Compact multi-point star muzzle flash + wispy gunsmoke puff anchored strictly
 * at the barrel tip, well below/forward of the red-dot sightline so aiming ADS
 * never gets blinded by giant yellow triangles. Zero per-frame allocations.
 */
export function createMuzzleFlashFx(): MuzzleFlashFx {
  const root = new THREE.Group();
  root.name = 'muzzle_flash_star_fx';
  root.visible = false;

  const starTex = makeStarFlashTexture();
  const smokeTex = makeSmokePuffTexture();

  const starMat = new THREE.SpriteMaterial({
    map: starTex, color: 0xffffff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const starSprite = new THREE.Sprite(starMat);
  starSprite.scale.set(0.145, 0.145, 1);
  starSprite.position.set(0, -0.008, -0.025);
  starSprite.frustumCulled = false;

  const smokeMat = new THREE.SpriteMaterial({
    map: smokeTex, color: 0xd8e2ec, transparent: true, opacity: 0, depthWrite: false,
  });
  const smokeSprite = new THREE.Sprite(smokeMat);
  smokeSprite.scale.set(0.11, 0.11, 1);
  smokeSprite.position.set(0, 0.006, -0.045);
  smokeSprite.frustumCulled = false;

  root.add(starSprite, smokeSprite);

  return {
    root,
    trigger(rollRad: number, scale = 1.0) {
      const sc = 0.125 * THREE.MathUtils.clamp(scale, 0.75, 1.15);
      starMat.rotation = rollRad;
      starSprite.scale.set(sc, sc, 1);
      starMat.opacity = 0.88;
      smokeSprite.scale.set(sc * 0.92, sc * 0.92, 1);
      smokeMat.opacity = 0.34;
      root.visible = true;
    },
    update(flashOn: boolean) {
      root.visible = flashOn;
      if (!flashOn) {
        starMat.opacity = 0;
        smokeMat.opacity = 0;
      }
    },
    dispose() {
      starTex.dispose();
      smokeTex.dispose();
      starMat.dispose();
      smokeMat.dispose();
    },
  };
}
