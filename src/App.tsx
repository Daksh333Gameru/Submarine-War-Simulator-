/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { initSubmarineGame } from './game/main.js';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const cleanup = initSubmarineGame(el);
    if (!cleanup) {
      setWebglUnavailable(true);
      return;
    }
    return cleanup;
  }, []);

  if (webglUnavailable) {
    return (
      <main className="w-screen h-screen h-[100dvh] flex items-center justify-center bg-[#062233] text-slate-100 p-6 overflow-hidden touch-none">
        <div className="max-w-sm text-center space-y-2 hud-panel rounded-2xl p-6">
          <h1 className="font-display text-xl font-bold tracking-wide text-white">
            Submarine War Simulator
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            WebGL graphics acceleration is unavailable in this browser. Enable hardware
            acceleration or open the game in a modern mobile or desktop browser.
          </p>
        </div>
      </main>
    );
  }

  return <div ref={mountRef} className="relative w-screen h-screen h-[100dvh] overflow-hidden touch-none bg-[#062233]" />;
}
