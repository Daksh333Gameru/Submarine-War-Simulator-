/**
 * Subtle, photorealistic cinema-lens water micro-beads that briefly appear near
 * the outer viewport edges when the exterior camera breaches the ocean surface
 * (never giant cartoon bubbles blocking the center). Active on High & Ultra.
 */
export function createLensDroplets(container) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pointer-events-none fixed inset-0 z-10 w-full h-full hidden';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const drops = [];
  let wasUnderwater = false;
  let active = false;
  let w = 0, h = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = Math.max(1, container.clientWidth);
    h = Math.max(1, container.clientHeight);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  function spawnSurfacingDrops() {
    drops.length = 0;
    const count = 26;
    for (let i = 0; i < count; i++) {
      // Bias droplets toward outer edges & upper corners so center framing stays pristine
      let x = Math.random() * w;
      let y = Math.random() * h;
      const dx = (x - w * 0.5) / (w * 0.5);
      const dy = (y - h * 0.5) / (h * 0.5);
      if (dx * dx + dy * dy < 0.34) {
        x = Math.random() < 0.5 ? Math.random() * w * 0.24 : w - Math.random() * w * 0.24;
      }
      const r = 1.6 + Math.pow(Math.random(), 2.2) * 4.4;
      drops.push({
        x, y, r,
        vy: r > 3.8 ? (12 + Math.random() * 24) : (2 + Math.random() * 5),
        life: 0.75 + Math.random() * 1.15,
        wobble: Math.random() * Math.PI * 2,
      });
    }
    canvas.classList.remove('hidden');
    active = true;
  }

  function clear() {
    drops.length = 0;
    if (active) {
      ctx.clearRect(0, 0, w, h);
      canvas.classList.add('hidden');
      active = false;
    }
  }

  function update(dt, isUnderwater, enabled) {
    if (!enabled) {
      wasUnderwater = isUnderwater;
      clear();
      return;
    }

    if (wasUnderwater && !isUnderwater) spawnSurfacingDrops();
    else if (isUnderwater && active) clear();
    wasUnderwater = isUnderwater;

    if (!active) return;

    ctx.clearRect(0, 0, w, h);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.life -= dt;
      d.wobble += dt * 4.0;
      d.y += d.vy * dt * (0.72 + 0.28 * Math.sin(d.wobble));
      if (d.life <= 0 || d.y - d.r * 2 > h) {
        drops.splice(i, 1);
        continue;
      }

      const alpha = Math.min(1, d.life / 0.55) * 0.36;
      const rx = d.r * 0.92;
      const ry = d.r * (d.vy > 10 ? 1.24 : 1.06);

      // Hairline clear wet track only on larger gravity-sliding beads
      if (d.vy > 12) {
        ctx.strokeStyle = `rgba(225, 245, 255, ${(alpha * 0.16).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, rx * 0.25);
        ctx.beginPath();
        ctx.moveTo(d.x, d.y - ry * 3.0);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();
      }

      // Ultra-subtle translucent clear-glass bead (no heavy cartoon outlines)
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(-rx * 0.25, -rx * 0.3, rx * 0.08, 0, 0, rx);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.65).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(215, 242, 255, ${(alpha * 0.10).toFixed(3)})`);
      grad.addColorStop(0.86, `rgba(12, 36, 52, ${(alpha * 0.22).toFixed(3)})`);
      grad.addColorStop(1, `rgba(235, 250, 255, ${(alpha * 0.35).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();

      // Tiny razor-sharp specular pinpoint
      ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(-rx * 0.28, -rx * 0.32, Math.max(0.7, rx * 0.2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (drops.length === 0) clear();
  }

  function dispose() {
    clear();
    canvas.remove();
  }

  return { update, resize, clear, triggerSpray: spawnSurfacingDrops, dispose };
}
