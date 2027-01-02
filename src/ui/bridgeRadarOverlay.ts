import { createResourceTracker } from '../game/resourceTracker.ts';

export interface RadarContact {
  id: string;
  relX: number; // ship-local right (+X) in meters
  relZ: number; // ship-local forward (-Z) in meters
  distM: number;
  locked: boolean;
  tagged: boolean;
}

export interface BridgeRadarState {
  visible: boolean;
  headingDeg: number;
  contacts: RadarContact[];
  vlsCd01: number;    // 0 ready .. 1 cooling
  cannonCd01: number;
  ciwsCd01: number;
  vlsLeftSec: number;
  cannonLeftSec: number;
  ciwsLeftSec: number;
  lockedLabel: string;
  incomingDistM: number;
  incomingRelX: number;
  incomingRelZ: number;
}

const RADAR_RANGE_M = 850;
const SIZE = 168;
const HALF = SIZE * 0.5;
const R_MAX = HALF - 12;

/**
 * Lightweight 2D HTML5 Canvas Naval Fire-Control Radar & Targeting overlay.
 * Zero extra WebGL context or WebGLRenderTarget — protects mobile FPS & VRAM.
 */
export function createBridgeRadarOverlay(parentEl: HTMLElement, onSelectTarget: (id: string) => void) {
  const rt = createResourceTracker();
  const root = document.createElement('div');
  root.className = 'pointer-events-auto hidden fixed left-[max(0.75rem,env(safe-area-inset-left))] top-[max(3.15rem,calc(env(safe-area-inset-top)+2.55rem))] z-[40] flex flex-col gap-1.5 select-none';
  root.innerHTML = `
    <div class="relative tac-panel border-cyan-300/55 bg-[#03131f]/88 p-1.5 rounded-[6px] shadow-xl">
      <div class="flex items-center justify-between px-1 mb-1 text-[11px] font-telemetry text-cyan-200 whitespace-nowrap">
        <span class="font-bold">Radar</span>
        <span data-br-hdg>000°</span>
      </div>
      <canvas data-br-canvas width="${SIZE}" height="${SIZE}" class="block rounded-full cursor-pointer" style="width:142px;height:142px;touch-action:manipulation;"></canvas>
      <div data-br-lock class="mt-1 px-1 text-[11px] font-telemetry text-amber-200 text-center whitespace-nowrap truncate max-w-[142px]">No Lock</div>
    </div>
    <div class="tac-panel border-cyan-300/40 bg-[#03131f]/88 px-2 py-1.5 rounded-[4px] flex flex-col gap-1 text-[11px] font-telemetry">
      <div class="flex items-center gap-1.5">
        <span class="w-14 text-cyan-200 font-bold">Missiles</span>
        <div class="flex-1 h-1.5 bg-slate-900 rounded-[2px] overflow-hidden"><div data-br-vls class="h-full bg-amber-300" style="width:100%"></div></div>
        <span data-br-vls-t class="w-10 text-right text-emerald-300">Ready</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span class="w-14 text-cyan-200 font-bold">Cannon</span>
        <div class="flex-1 h-1.5 bg-slate-900 rounded-[2px] overflow-hidden"><div data-br-gun class="h-full bg-cyan-300" style="width:100%"></div></div>
        <span data-br-gun-t class="w-10 text-right text-emerald-300">Ready</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span class="w-14 text-cyan-200 font-bold">Shield</span>
        <div class="flex-1 h-1.5 bg-slate-900 rounded-[2px] overflow-hidden"><div data-br-ciws class="h-full bg-emerald-300" style="width:100%"></div></div>
        <span data-br-ciws-t class="w-10 text-right text-emerald-300">Ready</span>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const canvas = root.querySelector('[data-br-canvas]') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  const hdgEl = root.querySelector('[data-br-hdg]') as HTMLElement;
  const lockEl = root.querySelector('[data-br-lock]') as HTMLElement;
  const vlsBar = root.querySelector('[data-br-vls]') as HTMLElement;
  const gunBar = root.querySelector('[data-br-gun]') as HTMLElement;
  const ciwsBar = root.querySelector('[data-br-ciws]') as HTMLElement;
  const vlsTxt = root.querySelector('[data-br-vls-t]') as HTMLElement;
  const gunTxt = root.querySelector('[data-br-gun-t]') as HTMLElement;
  const ciwsTxt = root.querySelector('[data-br-ciws-t]') as HTMLElement;

  let sweep = 0;
  let lastContacts: RadarContact[] = [];

  const drawBar = (bar: HTMLElement, txt: HTMLElement, cd01: number, leftSec: number, readyColor: string) => {
    const pct = Math.max(0, Math.min(100, Math.round((1 - cd01) * 100)));
    bar.style.width = `${pct}%`;
    bar.style.backgroundColor = cd01 > 0.01 ? '#f59e0b' : readyColor;
    txt.textContent = leftSec > 0.05 ? `${leftSec.toFixed(1)}s` : 'Ready';
    txt.className = leftSec > 0.05 ? 'w-10 text-right text-amber-300' : 'w-10 text-right text-emerald-300';
  };

  rt.listen(canvas, 'click', (e) => {
    const me = e as MouseEvent;
    me.stopPropagation();
    if (!lastContacts.length) return;
    const rect = canvas.getBoundingClientRect();
    const cx = ((me.clientX - rect.left) / rect.width) * SIZE;
    const cy = ((me.clientY - rect.top) / rect.height) * SIZE;
    let hitId: string | null = null;
    let bestD = 18;
    for (let i = 0; i < lastContacts.length; i++) {
      const c = lastContacts[i];
      const scale = Math.min(1, c.distM / RADAR_RANGE_M) * R_MAX;
      const len = Math.max(1, Math.hypot(c.relX, c.relZ));
      const px = HALF + (c.relX / len) * scale;
      const py = HALF + (c.relZ / len) * scale;
      const d = Math.hypot(px - cx, py - cy);
      if (d < bestD) { bestD = d; hitId = c.id; }
    }
    if (hitId) onSelectTarget(hitId);
  });

  function update(st: BridgeRadarState, dt: number) {
    root.classList.toggle('hidden', !st.visible);
    if (!st.visible) return;
    lastContacts = st.contacts;
    sweep = (sweep + dt * 2.1) % (Math.PI * 2);
    hdgEl.textContent = `${String(Math.round(st.headingDeg) % 360).padStart(3, '0')}°`;
    const n = st.contacts.length;
    lockEl.textContent = n === 0 ? 'Clear' : `${n} Contact${n === 1 ? '' : 's'} · Tap Dot`;
    drawBar(vlsBar, vlsTxt, st.vlsCd01, st.vlsLeftSec, '#fbbf24');
    drawBar(gunBar, gunTxt, st.cannonCd01, st.cannonLeftSec, '#67e8f9');
    drawBar(ciwsBar, ciwsTxt, st.ciwsCd01, st.ciwsLeftSec, '#4ade80');
    if (!ctx) return;

    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#03161b';
    ctx.beginPath(); ctx.arc(HALF, HALF, R_MAX + 6, 0, Math.PI * 2); ctx.fill();

    // Bearing ticks & range rings
    ctx.strokeStyle = 'rgba(56,189,248,0.22)';
    ctx.lineWidth = 1;
    for (const f of [0.33, 0.66, 1.0]) {
      ctx.beginPath(); ctx.arc(HALF, HALF, R_MAX * f, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(HALF, HALF - R_MAX); ctx.lineTo(HALF, HALF + R_MAX);
    ctx.moveTo(HALF - R_MAX, HALF); ctx.lineTo(HALF + R_MAX, HALF);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(103,232,249,0.45)';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(HALF + Math.cos(a) * (R_MAX - 2), HALF + Math.sin(a) * (R_MAX - 2));
      ctx.lineTo(HALF + Math.cos(a) * (R_MAX + 5), HALF + Math.sin(a) * (R_MAX + 5));
      ctx.stroke();
    }

    // Sweep wedge
    ctx.fillStyle = 'rgba(34,211,238,0.16)';
    ctx.beginPath(); ctx.moveTo(HALF, HALF); ctx.arc(HALF, HALF, R_MAX, sweep - 0.55, sweep); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(103,232,249,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(HALF, HALF); ctx.lineTo(HALF + Math.cos(sweep) * R_MAX, HALF + Math.sin(sweep) * R_MAX); ctx.stroke();

    // Forward ship bow marker
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath(); ctx.moveTo(HALF, HALF - 6); ctx.lineTo(HALF - 4, HALF + 4); ctx.lineTo(HALF + 4, HALF + 4); ctx.closePath(); ctx.fill();

    // Enemy warship contacts
    for (let i = 0; i < st.contacts.length; i++) {
      const c = st.contacts[i];
      const frac = Math.min(0.95, c.distM / RADAR_RANGE_M);
      const len = Math.max(1, Math.hypot(c.relX, c.relZ));
      const px = HALF + (c.relX / len) * frac * R_MAX;
      const py = HALF + (c.relZ / len) * frac * R_MAX;
      if (c.locked) {
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(px, py, 7.5, 0, Math.PI * 2); ctx.stroke();
      } else if (c.tagged) {
        ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.4;
        ctx.strokeRect(px - 6, py - 6, 12, 12);
      }
      ctx.fillStyle = c.locked ? '#fde047' : '#f87171';
      ctx.beginPath(); ctx.arc(px, py, 3.6, 0, Math.PI * 2); ctx.fill();
    }

    // Incoming missile threat pip
    if (st.incomingDistM > 0 && st.incomingDistM < RADAR_RANGE_M) {
      const frac = Math.min(0.95, st.incomingDistM / RADAR_RANGE_M);
      const len = Math.max(1, Math.hypot(st.incomingRelX, st.incomingRelZ));
      const px = HALF + (st.incomingRelX / len) * frac * R_MAX;
      const py = HALF + (st.incomingRelZ / len) * frac * R_MAX;
      ctx.fillStyle = '#fb923c';
      ctx.beginPath(); ctx.moveTo(px, py - 4); ctx.lineTo(px + 4, py); ctx.lineTo(px, py + 4); ctx.lineTo(px - 4, py); ctx.closePath(); ctx.fill();
    }
  }

  return {
    update,
    setVisible: (on: boolean) => root.classList.toggle('hidden', !on),
    dispose: () => { rt.disposeAll(); root.remove(); },
  };
}
