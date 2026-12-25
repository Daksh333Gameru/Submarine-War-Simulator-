# Submarine War Simulator (`Pelagic Command`) — Rules & Progress Log

These rules and completed-feature records govern every milestone of the 3D Submarine War game so the codebase stays fast on mobile, easy to extend, and 100% free of regressions across long sessions.

> **Important metadata invariant**: Keep `metadata.json` named `Pelagic Command` (never rename `metadata.json`), while the in-game title displays **Submarine War Simulator**.

---

## 1. Strict 250-Line Module Cap
- **Every source file must stay strictly under 250 lines.**
- Split responsibilities cleanly by domain module rather than letting any file grow past 250 lines:
  - `src/game/main.js` — Game state coordinator, difficulty/quality presets, render pipeline, and simulation loop
  - `src/game/renderer.js` — WebGL renderer, procedural Maritime HDR PMREM IBL, 2048px shadows, and software-WebGL pacing
  - `src/game/ocean.js` — Volumetric cumulus sky dome, 3-tier ocean mesh (`42` Low / `112` High / `160` Ultra segs), seabed rocks, buoys
  - `src/game/oceanShaders.js` — Sky clouds, capillary waves, GPU ripple displacement, Ultra planar mirror reflections, HDR sun glitter, wind-swept open-ocean whitecaps/seafoam streaks, and physical Snell's Window underwater
  - `src/game/waterPhysics.js` — Universal 8-bit (`UnsignedByteType`) GPU 2D wave-equation simulator (`128px` High / `256px` Ultra, off on Low) for expanding 3D bow/flank/stern ripples, dive/surface waves, and explosion shockwaves
  - `src/game/planarReflection.js` — Ultra-only PC-style `1024×576` real-time planar mirror water reflection pass (hides `oceanMesh` & `wakeMesh`)
  - `src/game/postFx.js` — Ultra-only HDR `EffectComposer` with `UnrealBloomPass`, ACES `OutputPass`, and cinema grading
  - `src/game/lensDroplets.js` — Subtle edge-weighted cinema-lens water micro-beads when surfacing (High & Ultra)
  - `src/game/hullCaustics.js` — Real-time sunlit underwater caustics injected into submerged PBR hull & seabed materials
  - `src/game/surfaceWake.js` — Wave-conforming 2-part submarine wake across ALL 3 tiers: speed-advected bow/stern wash (`hullWakeMesh`) + `96×7` cross-subdivided `173m` curved world-space stern wake ribbon (`ribbonMesh`) + bow mist on High/Ultra
  - `src/game/wakeShaders.js` — Wake GLSL synced identically to `OCEAN_VERT` wave + `uRippleTex` height (`+0.28/+0.26` clearance), outward-parting breaking bow wave, world-locked `aArc` propeller slipstream churn, propagating Kelvin V-chevrons, and quiet idle fade
  - `src/game/underwater.js` — Depth-based teal fog transition, volumetric sunbeams, ocean motes, and cavitation bubbles
  - `src/game/submarineModel.js` — Procedural 48m stealth submarine 3D geometry and PBR materials
  - `src/game/submarine.js` — Hydrodynamic physics, buoyancy, steering, diving, and control-surface animation
  - `src/game/camera.js` — 360° orbit controls, menu showcase drift, smooth chase camera rig, and blast screen-shake
  - `src/game/controls.js` — Unified keyboard and touch command state
  - `src/game/touchControls.js` — Multi-touch rudder pad, throttle lever, and depth lever handlers
  - `src/game/ui.js` — Station-based HUD: minimal walking top bar (`Ships Left`, timer, difficulty, `Red Alert`, `Settings`) + Helm-only piloting dock & `Exit Helm`
  - `src/game/settingsModal.js` — Centered animated Settings window with pop-up Graphics (`Low`/`High`/`Ultra` + Ultra heat-warning confirm dialog `Go Back`/`Proceed`), Camera (`Orbit`/`Chase`), Sound, Fullscreen, Main Menu, Resume
  - `src/game/uiPolish.js` — Global tactile button press/ripple animations and delegated mechanical switch sounds
  - `src/game/menu.js` — Transparent Main Menu (`Play` -> slow cinematic difficulty transition to `Easy`/`Normal`/`Hard`, `Crew` coin badge, `Settings`, `Mute`, `Install App`)
  - `src/game/audio.js` — Procedural Web Audio ocean/underwater ambiance, propulsion hum, and master mute
  - `src/game/uiAudio.js` — Minimal realistic physical mechanical switch, rocker, and confirmation acoustics
  - `src/game/weaponAudio.js` — Multi-stage hydraulic launch, cavitation churn, and ship detonation audio
  - `src/game/viewport.js` — Landscape-only enforcement and Fullscreen + orientation lock manager
  - `src/game/pwaInstall.js` — Installable PWA prompt for automatic fullscreen landscape launch
  - `src/game/weapons.js` — 4-tube animated bow launcher, 3-stage ejection, reload cycle, and hit detonation
  - `src/game/targetShip.js` — 44m split-hull destructible naval target ships with fire, breakup, and sinking
  - `src/game/bowTubes.js` — Visible armored 533mm bow torpedo bays, hollow barrels, armed glow, and stenciled shutter doors
  - `src/game/torpedoModel.js` — High/Low GFX 533mm heavyweight torpedo models with twin bronze propellers
  - `src/game/torpedoEffects.js` — Quality-scaled pooled launch bubbles, cavitation wakes, spray plumes, and oily smoke
  - `src/game/torpedoTrail.js` — All-tier soft radial launch boil, narrow soft-edged torpedo wake ribbon & staggered surface foam puffs
  - `src/game/explosionFx.js` — 3D blast fireball, towering 42m water geyser, shockwave ring, blast light, and hull debris
  - `src/game/interior.js` — Walkable interior scene, station proximity (`Periscope` & `Helm`), seated Helm camera, shadow-casting SpotLights (Ultra), and dust motes
  - `src/game/interiorEnv.js` — Moody industrial submarine PMREM reflections and 3D Sobel height-to-normal generator
  - `src/game/interiorCollision.js` — Sub-stepped solid circle-vs-AABB collision solver for bulkheads, doors, and equipment
  - `src/game/interiorModel.js` — 3-compartment 3D submarine interior (Torpedo Room, Control Room, Crew & Engine Bay) with analog gauges & weathered PBR panels
  - `src/game/interiorTextures.js` — Procedural diamond-plate deck, riveted hull walls, and live sonar/helm screens
  - `src/game/interiorHud.js` — Bottom-left `Walk` joystick (touch only) + temporary proximity station & crew prompts (`Use Periscope` / `Take Helm` / `Command Helmsman` / `Status`)
  - `src/game/crewRoster.ts` — Typed reusable crew roster stat profiles (Helmsman, Sonar, Torpedo Mate; starter defaults, live coin-shop stats)
  - `src/game/economy.ts` — Persistent coin economy (`sws_coins`, `sws_unlocked_crew`, `sws_equipped_crew`), crew unlock/equip store, match payout rates, and sink coin toast
  - `src/ui/crewShop.ts` — Dark-navy glass Crew Shop modal with `Helm`/`Sonar`/`Torpedo` tabs reading dynamically from `crewRoster.ts`
  - `src/ui/crewShopCards.ts` — Plain-English stat bar builder and card HTML renderer for Crew Shop roles
  - `src/game/helmEvade.js` — Shortest-angle wrap math & physical evasive-dodging controller (per-threat roll, reaction delay, zig-zag weave)
  - `src/game/crewCallouts.js` — Sonar Operator contact/alert callouts and Torpedo Room tube reload notifications
  - `src/game/crewPoses.js` — Crew difficulty config, station positions, Sonar Operator headset & idle working animations
  - `src/game/crewAI.js` — 3 permanent AI crewmates (explicit `PLAYER`/`CREW` helm ownership, live handoff snapshot, EVADE dodging, sonar callouts & roster scaling)
  - `src/game/crewHud.js` — Top-center naval dialogue callout bubble, compact Command Helmsman Speed/Depth/Orders menu & Torpedo Room tube status card
  - `src/game/periscope.js` — Sail-mounted 360° live exterior periscope camera (`<= 12m` surface rule, `1.5×/6×` zoom, target range/lock detection)
  - `src/game/periscopeHud.js` — Pure HTML/SVG/CSS circular reticle overlay, compass, depth warning, zoom, 4-tube Fire Torpedo & Exit controls
  - `src/game/crewTextures.js` — Quality-scaled photorealistic human skin, facial anatomy, pore normals, T-zone roughness, iris & naval uniform maps
  - `src/game/crewModel.js` — Anatomically sculpted 1.78m articulated 4-crew rigs with SSS skin PBR, 3D face features, blinking eyes & naval gear
  - `src/game/boardingProps.js` — Open armored aft boarding hatch with glowing cabin shaft, spinning brass lock wheel, gangplank & wave-buoyant RHIB
  - `src/game/cutsceneAudio.js` — Procedural steel-deck boot footsteps, ladder clanks, heavy hatch slam, wheel ratchet & tension drone
  - `src/game/boardingCutscene.js` — 8.8s 4-shot cinematic boarding cutscene with live wave balance physics & bottom-right short cuboid Skip button
  - `src/game/textures.js` — Zero-404 procedural canvas textures (hull tiles, seabed, particle sprites)
  - `src/game/mission.js` — Difficulty mission configs (`easy`: 2, `normal`: 4, `hard`: 6), obstacle-validated ship spawning, timer & victory delay tracker
  - `src/game/victoryModal.js` — Centered Victory payout modal (`Sunk`, `Time`, `Damage`, coin breakdown, `New Balance`, `Main Menu`, `Crew Shop`, `Play Again`) blocking Pause shortcuts while open
  - `src/game/defeatModal.js` — Centered Hull Breached payout modal (`Sunk`, `Survived`, `Damage`, coin breakdown, `New Balance`, `Main Menu`, `Crew Shop`, `Play Again`)
  - `src/game/enemyConfig.js` — Difficulty scaling config, angle/clamp helpers, and per-ship AI state initializer
  - `src/game/enemyDifficulty.ts` — Easy/Normal/Hard enemy missile scatter, lead prediction, cooldown, damage, and coordination configs
  - `src/game/enemyProjectiles.js` — Visible ballistic anti-sub missiles using live `getWorldPosition()`, arming grace, and smoke trail
  - `src/game/enemyAI.js` — Fair clue-based 4-state warship AI (`PATROL`, `INVESTIGATE`, `HUNT`, `EVADE`) with difficulty scaling, fleet radio & torpedo dodge
  - `src/game/cutsceneWarmup.ts` — Title-screen idle pre-build and shader warmup cache eliminating difficulty-click freeze
  - `src/game/tutorialFlow.ts` — Optional 4-step live corner tutorial (`sws_tutorial_done`), Skip Tutorial button & Settings replay
  - `src/game/depthCharges.js` — 3D sinking depth-charge canisters with rising bubbles, short fuse & distance-based splash damage
  - `src/game/threatAudio.js` — Procedural sonar ping, depth-charge splash & hull hit audio cues wrapping the core `AudioContext`
  - `src/utils/safeStorage.js` — Incognito-safe `localStorage` & `sessionStorage` wrapper with automatic in-memory fallback
  - `src/utils/portalHooks.js` — Poki/CrazyGames-ready lifecycle hooks (`onGameLoaded`, `onGameplayStart`, `onGameplayStop`)
  - *Upcoming planned milestones*: Further mission variety, active sonar ping sweep, submarine upgrades.

---

## 2. Completed Progress Summary (Do Not Lose or Regress)
1. **Main Menu & UI Polish**:
   - Transparent Main Menu floating over the live 3D sunlit ocean showcase camera (**never cover or darken the transparent main menu backdrop**).
   - Clicking **Play** plays a slow, smooth, cinematic transition to the **Select Difficulty** panel (`Easy`, `Normal`, `Hard`, plus `Back`). Mode-specific gameplay rules are ready to be wired when specified by the user.
   - Every UI button has satisfying tactile animations + minimal realistic physical switch sound effects (`uiPolish.js` + `uiAudio.js`).
   - Non-essential in-game controls live inside the centered animated **Settings** window (`settingsModal.js`) with clean row-aligned popup selectors for **Graphics** and **Camera**, plus **All Sounds**, **Display**, **Main Menu**, and **Resume**.
2. **3-Tier Graphics System (`Low` / `High` / `Ultra`)**:
   - **Low**: Mobile-friendly (`DPR <= 0.88`, `42×42` ocean, no shadows, no GPU wave physics, no planar reflections) WITH full realistic flowing curved submarine wake & open-ocean wind-blown whitecaps.
   - **High**: Smart mobile-optimized (`DPR <= 1.45`, `112×112` ocean, 2048px shadows, `128×128` 2D GPU wave physics, caustics, subtle lens micro-beads, bow mist).
   - **Ultra**: Heavy PC-level realism (`DPR <= 1.85`, `160×160` ocean, `256×256` GPU wave physics, `1024×576` real-time planar mirror water reflections, HDR `EffectComposer` + `UnrealBloomPass` + ACES `OutputPass`, interior shadow-casting SpotLights & high-detail Sobel PBR normal maps). Selecting Ultra displays a device-heat/PC-recommended warning dialog with **Go Back** and **Proceed** buttons.
3. **Water, Wake & Underwater Physics**:
   - GPU 2D wave solver (`waterPhysics.js`) uses `THREE.UnsignedByteType` + `LinearFilter` so it works reliably on all mobile & PC GPUs.
   - `surfaceWake.js` + `wakeShaders.js` sample the **exact same `oceanSurfY` + `uRippleTex`** as `OCEAN_VERT` (run `waterPhysics.update` BEFORE `surfaceWake.update` in `main.js`) so the wake never clips underwater on High/Ultra.
   - Wake uses speed-advected outward-parting breaking bow foam (zero static parallel hull bars), `173m` curved world-locked `aArc` stern propeller slipstream + Kelvin V-chevrons following every turn smoothly, and drops strictly to `0` at rest so all trails quietly dissolve over a few seconds when stopped.
   - Open ocean features organic wind-elongated breaking whitecaps and lacy drifting seafoam patches, plus realistic underwater Snell's Window optics and hull/seabed caustics.
4. **Weapons & Destructible Ships**:
   - 4 visible armored 533mm bow torpedo tubes with animated doors, 3-stage launch, cavitation trails, reload cycle, and realistic multi-stage audio.
   - 44m split-hull destructible naval target ships with blast fireball, 42m water geyser, GPU water splash shockwave, hull breakup, fire, smoke, and sinking.
5. **Walkable 3-Compartment Submarine Interior**:
   - Seamless exterior ↔ interior toggle (`Torpedo Room`, `Control Room`, `Crew & Engine Bay`) with industrial PMREM reflections, 3D Sobel normal maps, weathered steel & gauges, Red Alert lighting toggle, dust motes, and solid sub-stepped AABB collisions.
6. **Cinematic 4-Crew Boarding Cutscene (8.8s, Low/High/Ultra Scaled)**:
   - Plays automatically after clicking `Play -> Easy/Normal/Hard`, featuring 4 distinct articulated human crew members (including the Commander in gold officer cap) boarding from a live wave-buoyant RHIB across a gangplank onto the swaying submarine deck and descending down the glowing open aft hatch before the heavy steel lid slams shut and locks.
   - Features photorealistic procedural skin/face textures, pore normal & T-zone roughness maps, warm SSS wrap lighting + skin sheen on High/Ultra, blinking glossy eyes, counter-roll wave-balance physics, procedural deck/ladder/hatch foley audio, and a bottom-right short cuboid `Skip` button.

---

## 3. Canonical Coordinate System (`Forward = -Z`)
- **Forward is always `-Z`** (`(0, 0, -1)` in local vessel space), **Stern/Aft** is `+Z`, **Starboard** is `+X`, **Port** is `-X`, **Up** is `+Y`.
- Mean sea level is `Y = 0`. Submerged depth is negative `Y` (`depthMeters = Math.max(0, -y)`).
- Scale is **1 Three.js unit = 1 meter** (submarine length = `48.0m`, `Z = -24` bow to `Z = +24` stern).

---

## 4. Mobile Performance & Engineering Guardrails
- Pre-allocate temporary math objects outside per-frame ticks (zero GC churn).
- Avoid CSS `backdrop-filter` over the active WebGL canvas.
- Generate all textures, shaders, and audio procedurally (zero external asset 404s).
- Detect software WebGL and pace frames safely without altering scene contents or gameplay logic.
- Never break existing movement, diving, camera orbit/chase, touch/keyboard controls, 3 graphics tiers, interior, weapons, or transparent main menu when adding new mechanics.
