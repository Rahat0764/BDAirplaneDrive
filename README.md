# DREAM FLIGHT v4.0 — Next-Generation Browser 3D Flight Simulator

**DREAM FLIGHT** is an open-world 3D flight simulator and tactical aerial operations game built for modern browsers with **TypeScript, Three.js, WebGPU WGSL Compute + Half-Float WebGL2 HDR rendering, Web Workers, and Real-Earth SRTM Digital Elevation Model (DEM) topography**.

Live Production Deployment: **https://bd-airplane-drive.vercel.app**

---

## Core Systems & Capabilities

### 1. Six Real-Earth DEM Islands + Offshore Aircraft Carrier (`48 × 48 km` Theatre)
Real geographical elevation grids (`public/data/earth_dem_v4.bin`, `192 KB`, decoded off the main thread via Web Worker) derived from **SRTM / GMTED2010 / ETOPO1** Terrarium tiles across 6 distinct biomes plus an offshore carrier strike group:

| ICAO / ID | Airbase / Carrier | Country / Region | Real DEM Source Coords | Biome & Regional Weather | Runway |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`VGCB`** | Cox's Bazar Air Force Base | Bangladesh | `21.08°N · 92.16°E` | Tropical Bengal Coast · Cumulus | RWY 36/18 (`1,420 m`) + Marine Drive Highway |
| **`RJFJ`** | Suruga Mount Fuji Airbase | Japan | `35.36°N · 138.73°E` | Stratovolcano Snow Peak · CAVOK | RWY 09/27 (`1,360 m`) |
| **`ENLK`** | Lofoten Arctic Fjord Base | Norway | `68.18°N · 13.75°E` | Alpine Granite Fjords · Snow Squall | RWY 33/15 (`1,280 m`) |
| **`LGSR`** | Aegean Caldera Airbase | Greece | `35.29°N · 24.08°E` | White Limestone Cliffs · Trade Breeze | RWY 34/16 (`1,280 m`) |
| **`OYSQ`** | Red Mesa Tactical Airbase | Socotra / Arabian Sea | `12.56°N · 54.02°E` | Crimson Sandstone Canyons · Sirocco | RWY 04/22 (`1,360 m`) |
| **`PHLI`** | Barking Sands Pacific Base | Hawaii, USA | `22.09°N · 159.56°W` | Fluted Emerald Cliffs · Monsoon/Storm | RWY 36/18 (`1,320 m`) |
| **`CVN-78`** | Carrier Strike Group *Ford* | International Waters | `20.84°N · 92.34°E` | Open Ocean Naval Task Force | Angled Flight Deck (`336 m` + Arrestor Wires) |

Each airbase features numbered asphalt runways, piano-key thresholds, parallel taxiways/aprons, 3D ATC control towers with rotating radar dishes, hardened hangars, animated windsocks, and night approach/PAPI lighting. Islands render through 3-tier distance `THREE.LOD` meshes (`LOD0` full detail, `LOD1` mid-range, `LOD2` distant mountain silhouettes).

---

### 2. Fixed-Step 120 Hz 6-DOF SI Aerodynamics & Digital Fly-By-Wire Controls
- **Real-Metric SI Aerodynamics**: International Standard Atmosphere (ISA) density and speed-of-sound lapse from sea level to `16,500 m` (`54,100 ft`), dynamic pressure `q = ½ρV²`, Indicated vs. True Airspeed (`IAS` / `TAS`), Mach number & transonic wave-drag rise, aircraft-specific `CL(α)` curves, 3-stage flaps lift/drag shift, induced drag, sideslip restoring forces, wing-in-ground effect, fuel burn, and turbine spool lag.
- **Unified, Consistent Control Axes**:
  - **Climb (Nose Up)**: `W` / `ArrowUp` / Touch Joystick UP / Gamepad Left Stick UP (configurable 1-click `Invert Pitch` for classic pull-to-climb yoke preference).
  - **Bank & Turn Left / Right**: `A` / `D`, `ArrowLeft` / `ArrowRight`, Touch Joystick Left/Right, Gamepad Left Stick X, or optional Mobile **Gyroscope** tilt.
- **Three Distinct Flight Simulation Modes**:
  1. **Arcade Fly-By-Wire (`arcade`)**: Immediate responsiveness with bank-angle command (`±68°`), pitch attitude protection (`-60°..+70°` — prevents accidental inversion), stall prevention, and forgiving landings.
  2. **Assisted Tactical FBW (`assisted`, Default)**: Full SI aerodynamics, Mach drag, wind shear, and climb energy bleed paired with a Digital Fly-By-Wire envelope computer (`±74°` bank limit, `-64°..+74°` pitch limit, G-limiter, coordinated turn compensation, plus `Alt + A/D` override for deliberate 360° barrel rolls).
  3. **Realistic 6-DOF Simulation (`realistic`)**: Unrestricted 360° body-rate quaternion aerodynamics (loops, Immelmanns, inverted flight), manual elevator trim (`[` / `]`), sharp critical-AoA stall break, fuel depletion flameout, and structural overspeed / landing-gear damage.
- **Functional Aircraft Systems**: Retractable landing gear (`G`), 3-stage flaps (`L`), airbrakes/spoilers (`B`), parking brake (`K`), elevator pitch trim (`[` / `]`), LNAV/ALT/SPD **Autopilot** (`O`), runway refueling/repair, and `CVN-78` tailhook arrestor-wire deceleration.

---

### 3. Seven-Aircraft Fleet & Interactive 3D Hangar
- **Supersonic Fighters**:
  - **F-22A Strike Raptor** — Twin-turbofan stealth air superiority (`Mach 1.85` afterburner, 6 missiles, 20mm cannon)
  - **F-16V Viper Bengal** — Single-engine agile multirole fighter (`Mach 1.68` afterburner, 6 missiles, 20mm cannon)
  - **Su-57M Felon** — Heavy blended-body interceptor (`Mach 1.92` afterburner, 8 missiles, 30mm cannon)
- **Commercial & Business Jets**:
  - **B737-900 Dreamliner** — Narrow-body twin high-bypass turbofan passenger airliner (`495 kts`, illuminated cabin windows, scimitar winglets)
  - **Citation XLS Executive** — Rear twin-turbofan T-tail VIP business jet (`475 kts`)
- **Turboprop & Amphibious STOL**:
  - **SR-9 Turboprop Aerobatic** — High-output 1,100 shp trainer & aerobatic cruiser (`310 kts`, 2 light rockets + cannon)
  - **Skyhawk Amphibian 180** — Strut-braced STOL island & lagoon seaplane (`195 kts`, water-landing capable)
- Includes **4 switchable liveries** (*Factory Squadron*, *Bangladesh Green & Crimson*, *Midnight Ghost RAM*, *Nordic Splinter White*), **live 3D cockpit avionics screens** (CanvasTexture PFD & Radar MFD), animated control stick/throttle, volumetric afterburner shock diamonds, transonic Prandtl-Glauert Mach vapor cone, and high-G LEX vapor condensation.

---

### 4. Rendering Engine, Multi-Layer Volumetric Clouds & Dynamic Weather
- **WebGPU Compute + WebGL2 Half-Float HDR Pipeline**: Uses native `navigator.gpu` WGSL `@compute` shaders where supported to synthesize volumetric cloud & PBR micro-normal atlases on the GPU, paired with a WebGL 2 Half-Float multisampled HDR framebuffer + Dual-Kawase Bloom pipeline and automatic fallback.
- **4 World-Altitude Cloud Layers & Stratospheric Sky**: Low marine stratus (`460–940 m`), mid towering cumulus/cumulonimbus (`1,380–2,850 m`), high altocumulus (`3,850–5,650 m`), and high cirrus (`8,500 m`) with Beer-Powder light scattering, Mie silver linings, altitude-projected horizon cloud sea, and 3D world-space airflow parallax motes.
- **8 Weather Presets + 24-Hour Day/Night Cycle**: Includes *Supercell Thunderstorm* (with 3D forked lightning bolts, cloud illumination flashes, and distance-delayed rolling thunder), *Nordic Snow Squall*, *Desert Sirocco*, *Monsoon Rain*, *Marine Layer Mist*, *Mediterranean Trade*, *Tropical Cumulus*, and *CAVOK Unlimited*, plus automatic regional weather transitions between islands.

---

### 5. Fictional Aerial Combat, 12-Mission Campaign & Interactive World Map
- **Fictional Combat & AI Traffic**: Proportional-navigation guided missiles (`F` / `Enter` / Right-Click / `R1` / Touch `MSL`), 20mm rotary autocannon tracers (`Space` / `Square` / Touch `GUN`), countermeasure flares (`X` / `Circle` / Touch `FLR`), civil inter-island AI airliner traffic, hostile fighter patrols, recon drones, and island Radar/SAM sites.
- **12 Operations across 4 Categories**: Flight Training (Takeoff, Precision Final, High-Altitude Supersonic Climb), Civil Aviation (Bengal–Fuji B737 Charter, Aegean VIP Hop, Nordic Snow-Squall Arrival), Special & Rescue (Dual-Engine Flameout Glide, Kauai Hurricane Search & Rescue, Supersonic Mach Sprint), and Fighter Combat (Operation Bengal Shield, Red Mesa Canyon SEAD Strike, Operation Apex Sky & Carrier Trap).
- **Interactive Pan/Zoom Archipelago World Map (`M`)**: Displays real lat/lon grid, island contours, runway headings, live radar contacts, breadcrumb path, distance, bearing, live ETA, and 1-click Direct-To routing.

---

## Controls Summary

| Action | Keyboard / Mouse | Gamepad (PS4 / DualSense / Xbox) | Mobile Touch |
| :--- | :--- | :--- | :--- |
| **Pitch (Climb / Dive)** | `W` / `S` or `↑` / `↓` | Left Stick Y | Left Virtual Stick Y (or Gyro) |
| **Bank / Roll Left & Right** | `A` / `D` or `←` / `→` (`Alt+A/D` = 360° Roll) | Left Stick X | Left Virtual Stick X (or Gyro) |
| **Rudder Yaw** | `Q` / `E` | Right Stick X | `YAW L` / `YAW R` |
| **Throttle & Afterburner** | `Shift` / `R` (Hold `Shift` = **MAX AB**) · `Ctrl` | `R2` / `L2` (`L3` or full `R2` = **AB**) | Right Vertical Throttle + `THR+` |
| **Fire Guided Missile** | `F` / `Enter` / Right-Click | `R1` / `RB` | `MSL` |
| **Fire 20mm Cannon** | `Space` | `□` / `X` | `GUN` (Hold) |
| **Countermeasure Flares** | `X` | `○` / `B` | `FLR` |
| **Gear / Flaps / Airbrake** | `G` / `L` / `B` (`K` = Park Brake) | `✕` / `L2` | Top HUD Strip / `BRK` |
| **Autopilot / Pitch Trim** | `O` / `[` and `]` | Menu Flight Sys | Top HUD `AP` |
| **Tactical World Map** | `M` | `Share` / `Back` | Top HUD `MAP` / Radar Tap |
| **Camera / HUD / Diagnostics** | `C` / `H` / `F3` (`Esc`/`P` = Menu) | `L1` / `D-Right` / `Options` | Top HUD Strip / `CAM` |

---

## Local Development, Testing & Production Build

```bash
npm install
npm run dev
```

Run TypeScript verification, production build, and automated physics/control unit tests:

```bash
npm test
npm run build
```

Refresh baked Real-Earth SRTM/Terrarium DEM binary (`public/data/earth_dem_v4.bin`):

```bash
npm run fetch-dem
```

---

## Physical Approximations & Known Limitations

- **Aerodynamic Model Scope**: DREAM FLIGHT implements a real-time 6-DOF rigid-body SI flight model (`120 Hz` substepped) tailored for smooth browser gameplay across desktop and mobile hardware; it is not certified or intended for real-world pilot training.
- **Geographical Scale Compression**: Individual island elevation grids are sampled from real-world SRTM/GMTED2010/ETOPO1 DEM coordinates (`Cox's Bazar`, `Mount Fuji`, `Lofoten`, `Crete`, `Socotra`, `Kauai`), arranged into a `48 × 48 km` theatre so inter-island flights take 1–4 minutes rather than multi-hour ocean crossings.
- **WebGPU Backend**: Uses native WebGPU (`navigator.gpu`) WGSL compute shaders for procedural volumetric/PBR atlas synthesis alongside a WebGL 2 Half-Float HDR scene renderer for universal cross-browser stability across Android, iOS, Windows, macOS, and Linux.

---

## Licensing & Attribution

- **Geographical Elevation Data**: Derived from [AWS Open Data Terrain Tiles / Mapzen Terrarium](https://registry.opendata.aws/terrain-tiles/) incorporating public-domain **SRTM** (NASA/USGS), **GMTED2010** (USGS/NGA), and **ETOPO1** (NOAA) datasets.
- **3D Engine**: Built on [Three.js](https://threejs.org/) (MIT License). All aircraft geometry, GLSL/WGSL shaders, UI icons, and Web Audio sound synthesis are original procedural code.
