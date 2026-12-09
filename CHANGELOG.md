# Changelog

## v4.1.0 — Beautiful aircraft, smooth pitch, close chase camera

Playtest-driven pass after v4.0.1, in the user's order: plane model first, then control, then environment.

### Aircraft model design
- Brighter, more beautiful liveries (less flat grey military), glossier clearcoat paint, clearer canopy glass with stronger reflections, smoother wing/fin bevels.
- New procedural detail pass on every variant: smooth dorsal spine fairing, wing-root fillets, canopy framing rails, glowing formation-light strips, AOA probes, blade antennae, GPS dome, polished intake lips and exhaust rings, cheatline pinstripes, tail light.

### Control / pitch feel
- Calmer pitch rates across the fleet, progressive pitch curve, pitch-rate damping, gentler actuator lag and pitch blending: climb and dive now transition smoothly with natural energy bleed instead of an abrupt nose snap. Classic mapping unchanged: stick down = climb, `pitch +1` = nose up, `Invert Pitch` defaults to `false`.

### Environment / graphics
- Richer Low/Medium presets (more clouds, trees, buildings, draw distance, HDR bloom on Low) and a better mobile default: most modern phones now start on Medium with adaptive resolution instead of an empty-looking Low.
- Denser, fuller clouds; richer, more saturated biome colours with a gentle painterly saturation lift; brighter sunlit exposure.

### Camera & audio
- Chase camera is much closer by default (Close zoom tier, shorter follow distance/height, closer menu showcase and snap distances) so the aircraft fills the frame.
- Removed unrealistic tut-tut beep SFX: UI chimes, lock/RWR/GPWS alert beeps and the gear/flap metallic click are gone (HUD banners carry warnings); cannon and flare sounds are now filtered-noise thumps/whooshes. Engine, wind, rain and music are unchanged.

### Known limitations (still open)
- Visual beauty, pitch feel, camera closeness and frame rates still need the user's real-device playtest; verified here by build + node tests only.
- Clouds are layered billboards with volumetric-style shading, not a raymarched volume. WebGPU is used only for one-time texture baking; the scene renderer is WebGL2.

## v4.0.1 — Classic-controls & clean-UI rebuild

### Controls (restored classic Dream Flight convention)
- Restored stick-down = climb on every input: touch stick dragged down, `ArrowDown` / `S`, gamepad stick pushed down, and gyro tilted back all climb; stick up dives. `pitch +1` = nose up throughout. This corrects the v4.0.0 change that flipped pitch to stick-up = climb.
- `Invert Pitch` still defaults to `false` and now flips all four input sources consistently. Settings → Controls shows the label "Stick down = climb (classic Dream Flight)" and documents every binding (no silent rebindings).
- Assisted/Arcade FBW resists accidental flips (pitch/bank envelopes, G-limiter); stalls now produce a progressive nose drop, not a flip. Implemented the previously dead `autoTrim` flag (Assisted only, hands-off re-trim toward level). Added 9 node tests proving the classic mapping, no-flip pull-up, coordinated banked turns, and stall behaviour.

### World (procedural only)
- Replaced the real SRTM/Terrarium DEM with a local procedural generator (`scripts/fetch-earth-dem.mjs`, now `npm run generate-dem`; deterministic seed `20261208`, no network). Same EDEM v4 binary format; six seeded island archetypes (river delta, alpine volcano, tropical volcano, red desert, fjord coast, caldera). All "real Earth SRTM" claims removed from code, UI, README, and this changelog's v4.0.0 wording is superseded by this entry. The DEM binary is no longer stored in the repo — `npm run build` regenerates it deterministically before bundling, so every deployment serves the procedural dataset.
- Fixed ocean swell aliasing (1.0–2.3 km swell), added shoreline foam, throttled PMREM env-map regeneration, and wired in-cloud fog/light reduction plus weather-FX quality scaling. Added the missing `overcast` weather preset.

### UI (restored v3.1 clean look)
- Restored the v3.1 visual language: rounded 13–20 px panels, 999 px pills, glass `backdrop-filter` blur, Inter, soft sky/gold accents, "GHIBLI-SUNLIT 3D AVIATION" branding, "Start Flight" button, quiet boot screen. Default HUD is minimal again; tactical HUD remains an option.
- Fictionalised all combat naming: SK-9 Seeker missiles, pulse cannon, Sky Carrier DFC-01, Ember Mesa, Lihue (PHLI), B787-9 Dreamliner. No real-world weapon designations remain in code or docs.
- Added Endless Sky Survival mission (13 missions total), Master/Cockpit volume sliders, procedural rain audio loop, gear/flap servo clunks, and saved-camera-mode validation.

### Known limitations (still open)
- No browser or real-device playtesting has been done on this branch — visual quality, touch feel, gyro signs, and frame rates are verified only by build + node tests. A live-browser visual and playtest pass is required before release.
- Clouds are layered billboards with volumetric-style shading, not a raymarched volume. WebGPU is used only for one-time texture baking; the scene renderer is WebGL2.

## v4.0.0 — Complete Next-Generation Overhaul

### Flight Physics & Controls
- Fixed inverted/inconsistent pitch and uncontrolled roll-inversion bugs across keyboard, touch, and gamepad (`W` / `ArrowUp` / Touch Stick Up / Gamepad Stick Up now consistently climb).
- Engineered three selectable flight control laws: **Arcade Fly-By-Wire**, **Assisted Tactical FBW** (default, with bank-angle command, coordinated turn compensation, G-limiter, and pitch attitude envelope protection preventing accidental upside-down flips), and **Realistic 6-DOF Simulation** (unrestricted aerobatics + manual pitch trim).
- Expanded 120 Hz SI aerodynamics to stratospheric ceiling (`16,500 m` / `54,100 ft`) with ISA temperature/density/speed-of-sound lapse, IAS/TAS/GS separation, Mach wave drag, 3-stage flaps, turbine spool lag, fuel burn, LNAV/ALT/SPD Autopilot, carrier tailhook arrestor-wire physics, and optional Mobile Gyroscope tilt input.

### World, DEM & Multi-Island Operations
- Added `scripts/fetch-earth-dem.mjs` and `public/data/earth_dem_v4.bin` (`192 KB`) containing elevation grids for 6 regions: **Cox's Bazar (`VGCB`, Bangladesh)**, **Mount Fuji (`RJFJ`, Japan)**, **Lofoten Fjords (`ENLK`, Norway)**, **Aegean Caldera (`LGSR`, Greece)**, **Ember Mesa (`OYSQ`, Socotra)**, and **Lihue (`PHLI`, Kauai, Hawaii)**, plus **Sky Carrier `DFC-01`**. (Originally shipped with real SRTM/Terrarium data; replaced with fully procedural data in v4.0.1.)
- Added off-main-thread Web Worker DEM decoding (`src/workers/demWorker.ts`), 3-level distance `THREE.LOD` island meshes, multi-biome terrain shader, shallow coastal lagoon reef shading, animated windsocks, rotating radar towers, and PAPI runway lights.

### Graphics, Clouds, Aircraft Fleet & Combat
- Added `WebGPUAccelerator` (native `navigator.gpu` WGSL `@compute` texture synthesis with deterministic WebGL 2 fallback) and `PostFXPipeline` (multisampled Half-Float HDR + Dual-Kawase Bloom + G-force vignette + lightning illumination).
- Upgraded `CloudSystem`, `SkyAtmosphere`, and `WeatherFX` with 4 world-altitude cloud layers, altitude-reactive horizon cloud deck & stratospheric sky darkening, 3D world-space airflow parallax motes, snow flurries, and 3D forked thunderstorm lightning with delayed thunder audio.
- Expanded aircraft fleet to 7 models across Fighter (`F-22A Strike Raptor`, `F-16V Viper Bengal`, `Su-57M Felon`), Commercial/BizJet (`B737-900 Dreamliner`, `Citation XLS`), and Prop/STOL (`SR-9 Turboprop`, `Skyhawk Amphibian 180`) with 4 liveries, rotatable 3D Hangar showcase, live 3D cockpit PFD/MFD displays, afterburner shock diamonds, and Mach vapor cones.
- Added `CombatSystem` (proportional-navigation guided missiles, 20mm rotary cannon, countermeasure flares, civil AI air traffic, hostile fighters/drones/SAM/radar targets) and 12 structured operations across Training, Civil, Special/Rescue, and Combat categories.

### UI/UX, Audio & QA
- Redesigned UI with commercial aviation aesthetics, collimated 2D canvas HUD (pitch ladder, 3D Flight Path Vector, target diamonds, radar minimap), interactive pan/zoom Archipelago World Map (`M`), Pilot Logbook & achievements, flight state save/restore, `F3` Developer Diagnostics overlay, and `Auto / Ultra Low / Low / Medium / High / Ultra` presets + FPS limiter.
- Added automated physics, control, and DEM test suite (`tests/physics-controls.test.mjs`).

---

## v3.1.0
- Real-metric SI dynamic pressure aerodynamics, relative wind airflow, 120 Hz physics substeps, and height-query caching.

## v3.0.0
- Ground runway spawn, control surface actuator lag, 6-mission campaign, controller badges, and `localStorage` settings persistence.

## v2.0.0
- Volumetric cumulus puffs, open-sea Gerstner waves, real-time solar sky, and offline PWA installer.
