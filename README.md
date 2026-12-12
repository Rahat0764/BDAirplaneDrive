# Tidewing · Dream Flight

An original single-player island flight game for modern phones and PCs with WebGL 2. The previous Dream Flight remains available at /classic.html on the hosted build.

## Playing offline

Run npm ci and npm run build. Open dist/Tidewing.html directly in a WebGL 2 browser for standalone play. This file embeds the aircraft, terrain generator and sky textures. Local file storage and motion sensor permissions depend on browser policy. If a mobile file viewer blocks scripts, install the hosted game instead.

For installable offline play, serve dist at the root of an HTTPS origin. Wait for **Offline ready** on first launch, then use the browser's install or home screen action. Test offline at the same address. Localhost also works for development. The standalone edition contains Tidewing only.

## Flying

- Cloud passage starts over farmland. Free flight starts over water. Island circuit requires ten directional crossings. Take off from the runway or fly a landing challenge.
- The left stick commands bank and pitch in Assisted. Pull down to climb. Manual commands rotation rates. Change sensitivity or invert pitch in Settings. Apply while holding the device steady to center tilt. The touch stick overrides tilt.
- Keyboard uses W/S for pitch, A/D for bank and ground steering, Q/E for rudder, R/F for power, G for flaps, B for brakes, C for view and Escape to pause. Drag to look around.
- Standard gamepad uses the left stick, analog triggers, A brake, Y camera and Start to pause.
- Start with Adaptive resolution, 1K shadows and High detail. On slower devices use Light and disable shadows. Ultra can draw up to 12 megapixels and is intended for fast GPUs.

## Implementation and checks

The fixed 120 Hz flight model approximates lift, induced drag, power, pitch inertia and coordinated turns. This is an entertainment model. Only terrain and runway contact are simulated. Scenery objects are decorative. Clouds use layered camera-facing textures with distance fades and local mist. Rebuild their embedded WebP data with python scripts/clouds.py if desired (NumPy, SciPy and Pillow). No Python dependencies are needed to play or build.

Run node scripts/check-flight.mjs for flight dynamics, runway, landing and gate checks, and node scripts/check-controls.mjs for the classic controls.

---

## Classic edition documentation

# ✈️ DREAM FLIGHT

**DREAM FLIGHT** is a peaceful, photorealistic, web-based 3D airplane flight experience built with **TypeScript, Three.js, Vite, and custom WebGL shaders**.

Soar between colossal white cumulus cloud towers, glide above patchwork emerald valleys, rivers, coastlines, and snow-capped alpine peaks, and watch a luminous moon hang in deep cerulean skies.

---

## ✨ Key Features

### 🌤 Hybrid Volumetric Cloud & Atmosphere System
- **Grand Cloud Canyon & Towering Cumulus Cathedrals**: Multi-lobe 3D volumetric-shaded cumulus spires with Beer-Powder light scattering, Henyey-Greenstein silver linings, internal self-shadowing, and gentle wind drift.
- **Ray-Sculpted Sky & Horizon Cloud Sea**: Custom GLSL atmospheric scattering with high-altitude cirrus wisps, an endless horizon cumulus deck, stars, and a crater-shaded Moon.
- **Interactive Cloud Fly-Through**: Smoothly enter and emerge from cloud formations with natural visibility attenuation, local canopy mist, and subtle aerodynamic turbulence.
- **5 Live Environment Presets**: *Afternoon Canyon (Signature)*, *Peaceful Morning*, *Golden Hour*, *Crimson Sunset*, and *Moonlit Blue Hour*.

### 🛩 Detailed Light Aircraft & Dual-Mode Flight Physics
- **3 Selectable PBR Light Aircraft**: *Cloudrunner SR-1* (low-wing touring monoplane), *Skyhawk Valley 180* (strut-braced high-wing cruiser), and *Albatross Glide-X* (long-span cloud soarer).
- **Animated Control Surfaces**: Moving ailerons, elevator, rudder, deployable wing airbrakes, retractable tricycle landing gear, spinning 3-blade propeller + motion-blur disc, navigation strobes, and wingtip condensation trails.
- **Simulation Flight Mode (Default)** & **Relaxed Flight Mode**: Full 6-DOF quaternion aerodynamics supporting peaceful stabilized cruising, manual runway takeoff, and smooth airport landings.

### 🎮 PS4 DualShock 4, Bluetooth Gamepad, Android Touch & Desktop Controls
- **Gamepad API**: Automatic detection for PS4 DualShock 4, PS5 DualSense, Xbox, and Bluetooth gamepads—complete with deadzone/sensitivity sliders, stick calibration, custom button/axis remapping, and a live **Controller Test Visualizer**.
- **Android Touch Interface**: Multi-touch virtual joystick, smooth touch throttle track, airbrake hold pad, and quick-action pills (*Camera, Gear, Sky, HUD Mode, Reset, Fullscreen*).
- **Keyboard & Mouse**: `WASD` / `Arrow Keys` (Pitch & Roll), `Q/E` (Yaw), `Shift/Ctrl` or `R/F` (Throttle), `Space/B` (Airbrakes), `G` (Landing Gear), `C` (Switch Camera), `H` (HUD Mode: Full / Minimal / Immersive), `Esc/P` (Menu).

### 🏞 Expansive Landscape & Peaceful Modes
- **Continuous 3D Scenery**: Patchwork green valley farmlands, meandering river, alpine mirror lake, instanced 3D forests, snow-capped mountains, animated ocean bay & islands, cozy valley villages, and **Dream Valley Regional Airport (Runway 36/18)**.
- **4 Exploration Modes**: *Free Flight*, *Scenic Journey* (7 guided sky-ribbon vistas), *Cloud Exploration*, and *Landing Approach*.
- **Procedural Web Audio Soundscape**: Multi-harmonic engine & propeller hum, silky aerodynamic wind, and original generative ambient music with independent volume sliders.

---

## 🆕 Dream Flight v3.1 Update

- **Real-metric SI aerodynamics** — lift and drag now use dynamic pressure (`q = ½ρV²`), ISA air density by altitude, aircraft mass/wing area, CL/CD curves, induced drag, sideslip force, ground effect, and propeller thrust from engine power/efficiency.
- **Relative airflow & weather wind** — airspeed, angle of attack, sideslip, stall speed, and control authority respond to the weather wind and gusts instead of treating ground speed as airspeed.
- **Fixed-step physics** — flight physics runs in 120 Hz substeps for steadier integration at variable frame rates; Simulation turns from banked lift rather than artificial yaw.
- **Performance pass** — terrain/water height queries are cached for repeated same-frame samples, cloud-density checks run at about 8 Hz, and HUD DOM writes are skipped when the displayed values do not change.

## Dream Flight v3.0 Update

- **Simulation by default** — Simulation flight mode, stall simulation and collision damage are ON by default; Relaxed is opt-in in Settings → Flight.
- **Ground takeoff by default** — Free Flight starts parked on Runway 36 (throttle 0, gear down). Throttle up and rotate like a real pilot; Landing Challenge still starts airborne on final.
- **Realistic control feel** — control surfaces move with actuator lag (~120–180 ms in Simulation) and rate limits, plus angular inertia/damping, adverse yaw, prop torque, prop wash at low speed, and ground effect near the surface. Input polling itself has no artificial delay.
- **Road, ground & crash physics** — per-surface rolling friction/braking (runway, highway, grass), speed-fading wheel steering, suspension with gear compression and touchdown bounce, and crashes that slide to rest with friction. Gear-up belly landings scrape and decelerate instead of always crashing.
- **Ground-penetration fix** — a hard post-physics clamp guarantees the aircraft can never sink below the terrain/runway/highway/water surface (accounting for gear clearance and suspension compression).
- **Water & ocean** — slow-speed hull draft/sink with stronger drag, wave bobbing and planing, plus the existing open ocean with Gerstner waves.
- **Missions** — a new 6-mission campaign (First Takeoff, Climb Through the Ring, Valley Cruise, Lake Skim, Ocean Tour, Full Circuit Landing) with objectives, banners and progress saved in the browser.
- **Control hints** — every HUD/touch button shows a tiny badge: the gamepad glyph (✕, L1, R1, △, R3…) when a controller is connected — following your current remapping — or the keyboard key cap (G, C, V, T, Z, H…) otherwise.
- **Settings persistence** — flight mode/assists, graphics, aircraft, weather, time-of-day, HUD mode and audio are remembered in `localStorage` (`dream_flight_settings_v1`) and restored on load, with a “Reset saved settings” button in Graphics.
- **Graphics & FPS** — more responsive adaptive resolution (checks every 0.5 s, steps down below 45 FPS, up above 57 FPS, now also on Ultra), trimmed DPR caps (High 1.75×, Ultra 2.0×), improved slope-rock/altitude-snow terrain blending with cheaper shader noise, and zero per-frame allocations in the physics hot loop.

---

## 🚀 Local Development & Production Build

```bash
npm install
npm run dev
```

Build static production output (`dist/`):

```bash
npm run build
npm run preview
```

Configured out-of-the-box for static deployment on **Vercel** via [`vercel.json`](./vercel.json).

### Flight detail and mobile controls

- Hold **X** while steering with the keyboard for 38% pitch, roll and yaw authority. The touch stick has a 7.5% radial dead zone and progressive travel. Changing tabs or pausing releases touch controls.
- Press **C** to cycle cameras. Cockpit instruments show the horizon, airspeed in knots, altitude in feet and heading. The selected camera persists between sessions.
- WebGL renders the scene. On supported devices WebGPU compute bakes the cloud normal and opacity map once at startup. Open with `?webgpu=off` to force CPU generation. Check `window.__DREAM_FLIGHT__.cloudBake` and `window.__DREAM_FLIGHT__.getDrawCalls()` in the browser console.
- Coarse-pointer devices cap the drawing buffer at approximately 0.9, 1.5 or 2.6 megapixels depending on quality. Low disables MSAA at startup. Reload after switching to Low to change the context setting.
- Run `node scripts/check-controls.mjs` for input checks and `npm run build` for type checking and production packaging.
