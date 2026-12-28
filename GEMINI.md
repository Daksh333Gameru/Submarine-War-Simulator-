# Submarine War Simulator (`Pelagic Command`) — Project Rules (`GEMINI.md`)

Permanent engineering and visual guardrails auto-loaded on every turn.
> **Metadata invariant:** Keep `metadata.json` named `Pelagic Command`. In-game title is **Submarine War Simulator**.

## 1. Architecture & Performance Guardrails
- **Strict `< 250` lines per source file.** Split by domain module before any file reaches 250 lines.
- **Zero per-frame allocations:** Pre-allocate `Vector3`, `Matrix4`, `Quaternion`, and scratch objects outside `update()`/`tick()`.
- **Single clamped-dt RAF loop:** Drive everything through `claimAnimationLoop()` in `src/game/resourceTracker.ts` with `dt = Math.min(0.05, Math.max(0.001, rawDt))`.
- **Clean GPU & listener disposal:** Dispose geometries, materials, textures, and DOM/window listeners via `resourceTracker.ts` / module `dispose()` methods.
- **No runtime `scene.add(light)` / `scene.remove(light)` calls.** Reuse `src/game/lightPool.ts` and modulate `.intensity`.
- **Singleton `AudioContext` + `DynamicsCompressorNode`.** Route audio through the shared engine (`audio.js`, `navalSfx.ts`, `gunSfx.ts`, `cutsceneSfx.ts`).
- **Incognito-safe storage:** Always use `safeStorage` (`src/utils/safeStorage.js`) with `try/catch` and in-memory fallback.
- **Relative builds & zero external runtime CDNs:** Keep Vite `base: './'`. Load textures/assets locally from `public/`. Never fetch external URLs or `.hdr` files at runtime.
- **Package manager:** Use `npm` only. **NEVER** create or commit `bun.lock` or `bun.lockb`.

## 2. Forbidden Rendering Features
- **NEVER** enable `Clearcoat`, `Planar Reflection`, `Motion Blur`, `SSAO`, or external `.hdr` downloads.
- Avoid CSS `backdrop-filter` over the active WebGL canvas.

## 3. Exact Graphics Tier Table (`Low` / `High` / `Ultra`)
| Setting | `Low` (Default) | `High` | `Ultra` |
| --- | --- | --- | --- |
| `maxDpr` | `0.9` | `1.35` | `2.0` |
| `antialias` | `false` | `false` | `true` |
| `oceanSegs` / `waveCount` | `56` / `3` | `96` / `5` | `140` / `6` |
| `shadowsEnabled` / `shadowMapSize` | `false` / `0` | `true` / `1024` | `true` / `2048` |
| `useEnvMap` / `envMapIntensity` | `false` / `0.0` | `true` / `0.55` | `true` / `1.0` |
| `useDetailMaps` (normal/roughness) | `false` (albedo + baked AO) | `true` | `true` (full PBR + metalness) |
| `useWaterPhysics` | `false` | `true` | `true` |
| `usePostFx` / `useVolumetricCones` | `false` / `false` | `false` / `false` | `true` / `true` |
| `fogNear` / `fogFar` / `cameraFar` | `220` / `850` / `1600` | `320` / `1200` / `2200` | `450` / `1600` / `2800` |
| `exposure` | `1.04` | `1.08` | `1.12` |

## 4. Coordinate System (`Forward = -Z`)
- Local **Forward** = `-Z`, **Stern/Aft** = `+Z`, **Starboard** = `+X`, **Port** = `-X`, **Up** = `+Y`.
- Sea level is `Y = 0`. Submerged depth is negative `Y`. Scale: `1 unit = 1 meter`.

## 5. Do-Not-Touch Boundaries
Do not regress ocean shader, sky dome, horizon fog, sea bubbles, water splashes, 5s HULL CRITICAL countdown UI, `bulletFx.ts`, audio engines (`navalSfx.ts`, `gunSfx.ts`, `cutsceneSfx.ts`), `inputMode.ts`, `deckMultitouch.ts`, Deck Hijack guard spawns (`GUARDS > 0`), Warship Bridge transitions, or multiplayer (`@poki/netlib`, `squadNet.ts`, `radioComms.ts`, `cutsceneVote.ts`).
