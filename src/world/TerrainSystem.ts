import * as THREE from 'three';
import {
  AtmospherePreset,
  BiomeId,
  GraphicsConfig,
  IslandAirbase,
  IslandId,
} from '../types';
import { clamp, fbm2D, hash2, ridged2D, smoothstep } from '../utils/noise';

// Small helpers for the procedural fallback DEM grids (mirrors the generator).
function fallbackDistToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function fallbackTerrace(v: number, steps: number): number {
  const s = v * steps;
  const base = Math.floor(s);
  const frac = s - base;
  return (base + smoothstep(0.72, 1.0, frac)) / steps;
}

/**
 * Fictional archipelago airbases. Island shapes are PROCEDURAL terrain inspired
 * by real places — not surveyed elevation data. ICAO codes, place names and
 * coordinate labels are theatre flavour, not real-world geography.
 * Island order/index must stay in sync with scripts/fetch-earth-dem.mjs.
 */
export const ISLAND_AIRBASES: IslandAirbase[] = [
  {
    id: 'vgcb',
    icao: 'VGCB',
    name: "Cox's Bazar Air Force Base",
    regionLabel: "Cox's Bazar & Teknaf Frontier",
    country: 'Bangladesh',
    realCoordsLabel: '21.08°N · 92.16°E',
    biome: 'tropical_bengal',
    regionalWeather: 'ghibli_cumulus',
    centerX: 0,
    centerZ: 0,
    islandRadius: 5200,
    demIndex: 0,
    runwayCenter: new THREE.Vector3(-420, 26.0, 980),
    runwayHeadingDeg: 0,
    runwayLength: 1420,
    runwayWidth: 42,
    elevation: 26.0,
  },
  {
    id: 'rjfj',
    icao: 'RJFJ',
    name: 'Suruga Mount Fuji Airbase',
    regionLabel: 'Mount Fuji Volcanic Sector',
    country: 'Japan',
    realCoordsLabel: '35.36°N · 138.73°E',
    biome: 'volcanic_fuji',
    regionalWeather: 'clear',
    centerX: 12200,
    centerZ: -10800,
    islandRadius: 5600,
    demIndex: 1,
    runwayCenter: new THREE.Vector3(11900, 38.0, -7600),
    runwayHeadingDeg: 90,
    runwayLength: 1360,
    runwayWidth: 40,
    elevation: 38.0,
  },
  {
    id: 'enlk',
    icao: 'ENLK',
    name: 'Lofoten Arctic Fjord Base',
    regionLabel: 'Vestvagoy Alpine Fjords',
    country: 'Norway',
    realCoordsLabel: '68.18°N · 13.75°E',
    biome: 'arctic_fjord',
    regionalWeather: 'arctic_squall',
    centerX: -11600,
    centerZ: -12400,
    islandRadius: 5200,
    demIndex: 2,
    runwayCenter: new THREE.Vector3(-11150, 22.0, -9850),
    runwayHeadingDeg: 330,
    runwayLength: 1280,
    runwayWidth: 38,
    elevation: 22.0,
  },
  {
    id: 'lgsr',
    icao: 'LGSR',
    name: 'Aegean Caldera Airbase',
    regionLabel: 'Crete & Santorini Limestone Coast',
    country: 'Greece',
    realCoordsLabel: '35.29°N · 24.08°E',
    biome: 'mediterranean',
    regionalWeather: 'golden_breeze',
    centerX: -13200,
    centerZ: 3400,
    islandRadius: 5000,
    demIndex: 3,
    runwayCenter: new THREE.Vector3(-12750, 40.0, 5650),
    runwayHeadingDeg: 340,
    runwayLength: 1280,
    runwayWidth: 38,
    elevation: 40.0,
  },
  {
    id: 'oysq',
    icao: 'OYSQ',
    name: 'Ember Mesa Tactical Airbase',
    regionLabel: 'Haggier Escarpment & Canyons',
    country: 'Socotra / Arabian Sea',
    realCoordsLabel: '12.56°N · 54.02°E',
    biome: 'arid_redrock',
    regionalWeather: 'desert_thermal',
    centerX: 13400,
    centerZ: 4600,
    islandRadius: 5200,
    demIndex: 4,
    runwayCenter: new THREE.Vector3(12450, 34.0, 7050),
    runwayHeadingDeg: 45,
    runwayLength: 1360,
    runwayWidth: 40,
    elevation: 34.0,
  },
  {
    id: 'phli',
    icao: 'PHLI',
    name: 'Lihue Pacific Base',
    regionLabel: 'Kauai Na Pali Volcanic Cliffs',
    country: 'Hawaii · USA',
    realCoordsLabel: '22.09°N · 159.56°W',
    biome: 'pacific_emerald',
    regionalWeather: 'rain_shower',
    centerX: -600,
    centerZ: 13800,
    islandRadius: 5100,
    demIndex: 5,
    runwayCenter: new THREE.Vector3(-650, 24.0, 11250),
    runwayHeadingDeg: 0,
    runwayLength: 1320,
    runwayWidth: 38,
    elevation: 24.0,
  },
  {
    id: 'cvn78',
    icao: 'DFC-01',
    name: 'Sky Carrier DFC-01',
    regionLabel: 'Central Bay Naval Task Force',
    country: 'International Waters',
    realCoordsLabel: '20.84°N · 92.34°E',
    biome: 'open_ocean',
    regionalWeather: 'ghibli_cumulus',
    centerX: 4800,
    centerZ: -4200,
    islandRadius: 650,
    demIndex: -1,
    runwayCenter: new THREE.Vector3(4800, 21.5, -4200),
    runwayHeadingDeg: 352,
    runwayLength: 336,
    runwayWidth: 42,
    elevation: 21.5,
    isCarrier: true,
  },
];

export interface AirportInfo {
  runwayCenter: THREE.Vector3;
  runwayLength: number;
  runwayWidth: number;
  elevation: number;
  thresholdSouth: THREE.Vector3;
  thresholdNorth: THREE.Vector3;
  islandRunwayCenter: THREE.Vector3;
}

export class TerrainSystem {
  public readonly group = new THREE.Group();
  public readonly airbases: IslandAirbase[] = ISLAND_AIRBASES;

  // Backwards-compatible home airport descriptor (VGCB)
  public readonly airport: AirportInfo;

  private demGridSize = 128;
  private demGrids: Float32Array[] = [];
  private demLoaded = false;

  private islandLods: THREE.LOD[] = [];
  private islandGroup = new THREE.Group();
  private airbasesGroup = new THREE.Group();
  private carrierGroup = new THREE.Group();
  private sceneryGroup = new THREE.Group();
  private radarDishes: THREE.Object3D[] = [];
  private windsocks: THREE.Object3D[] = [];
  private activeChunkCount = 6;

  private oceanMesh: THREE.Mesh;
  private terrainMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.ShaderMaterial;
  private settlementWallMat: THREE.MeshStandardMaterial;
  private runwayLightMat: THREE.MeshBasicMaterial;

  private treeTrunksMesh: THREE.InstancedMesh | null = null;
  private pineCanopyMesh: THREE.InstancedMesh | null = null;
  private lushCanopyMesh: THREE.InstancedMesh | null = null;
  private buildingsMesh: THREE.InstancedMesh | null = null;

  private shaderUniforms = {
    uTime: { value: 0 },
    uNightLights: { value: 0 },
    uShadowTint: { value: new THREE.Color('#4d74aa') },
    uDetailNormalMap: { value: null as THREE.Texture | null },
  };

  private currentQuality: GraphicsConfig;
  private currentElapsed = 0;

  private terrainHeightCache = { x: Number.NaN, z: Number.NaN, value: -32 };
  private waterHeightCache = {
    x: Number.NaN,
    z: Number.NaN,
    elapsed: Number.NaN,
    value: null as number | null,
  };

  constructor(
    scene: THREE.Scene,
    quality: GraphicsConfig,
    detailNormalTex?: THREE.Texture | null
  ) {
    this.currentQuality = quality;
    if (detailNormalTex) {
      this.shaderUniforms.uDetailNormalMap.value = detailNormalTex;
    }

    const home = ISLAND_AIRBASES[0];
    this.airport = {
      runwayCenter: home.runwayCenter.clone(),
      runwayLength: home.runwayLength,
      runwayWidth: home.runwayWidth,
      elevation: home.elevation,
      thresholdSouth: home.runwayCenter
        .clone()
        .add(new THREE.Vector3(0, 0, home.runwayLength * 0.46)),
      thresholdNorth: home.runwayCenter
        .clone()
        .add(new THREE.Vector3(0, 0, -home.runwayLength * 0.46)),
      islandRunwayCenter: ISLAND_AIRBASES[1].runwayCenter.clone(),
    };

    this.initFallbackDemGrids();

    this.terrainMat = this.createMultiBiomeTerrainMaterial();
    this.waterMat = this.createOceanMaterial();

    const facadeTex = this.createBuildingFacadeTexture();
    this.settlementWallMat = new THREE.MeshStandardMaterial({
      color: 0xe8edf2,
      map: facadeTex,
      roughness: 0.72,
      metalness: 0.08,
      emissive: new THREE.Color(0xffb85c),
      emissiveMap: facadeTex,
      emissiveIntensity: 0.0,
    });
    this.runwayLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3d1 });

    // Vast 96 km x 96 km Gerstner Ocean Plane (follows camera XZ on snapped grid)
    const oceanGeo = new THREE.PlaneGeometry(92000, 92000, 176, 176);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.waterMat);
    this.oceanMesh.frustumCulled = false;
    this.group.add(this.oceanMesh);

    this.buildAllAirbasesAndCarrier();

    this.group.add(this.islandGroup);
    this.group.add(this.airbasesGroup);
    this.group.add(this.carrierGroup);
    this.group.add(this.sceneryGroup);

    this.rebuildIslandsAndScenery();
    scene.add(this.group);
  }

  /** Preferred name: the DEM is procedural, not surveyed real-earth data. */
  public isProceduralDemLoaded(): boolean {
    return this.demLoaded;
  }

  /**
   * Backwards-compatible alias.
   * @deprecated Use isProceduralDemLoaded().
   */
  public isRealEarthDemLoaded(): boolean {
    return this.isProceduralDemLoaded();
  }

  public getActiveChunkCount(): number {
    return this.activeChunkCount;
  }

  /**
   * Fictional theatre lat/lon projection anchored at VGCB (21.08°N, 92.16°E)
   * for HUD flavour. The islands are procedural, not surveyed geography.
   */
  public worldToLatLon(x: number, z: number): { lat: number; lon: number } {
    const lat = 21.08 - z / 111132.0;
    const lon = 92.16 + x / (111320.0 * Math.cos((21.08 * Math.PI) / 180));
    return { lat, lon };
  }

  /**
   * Loads the baked 192 KB procedural EDEM v4 dataset (`public/data/earth_dem_v4.bin`,
   * generated locally by scripts/fetch-earth-dem.mjs from seeded noise — no real
   * surveyed elevation data) using a background Web Worker when available, then
   * builds 3-level LOD island meshes.
   */
  public async loadProceduralDem(): Promise<boolean> {
    try {
      const res = await fetch('/data/earth_dem_v4.bin');
      if (!res.ok) return false;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 32) return false;

      let decodedByWorker = false;
      if (typeof Worker !== 'undefined') {
        try {
          const workerResult = await new Promise<{
            ok: boolean;
            gridSize?: number;
            grids?: Float32Array[];
          }>((resolve) => {
            const w = new Worker(new URL('../workers/demWorker.ts', import.meta.url), {
              type: 'module',
            });
            const timer = window.setTimeout(() => {
              w.terminate();
              resolve({ ok: false });
            }, 2500);
            w.onmessage = (e) => {
              window.clearTimeout(timer);
              w.terminate();
              resolve(e.data);
            };
            w.onerror = () => {
              window.clearTimeout(timer);
              w.terminate();
              resolve({ ok: false });
            };
            const clone = buf.slice(0);
            w.postMessage({ buffer: clone }, [clone]);
          });

          if (workerResult.ok && workerResult.grids && workerResult.gridSize) {
            this.demGridSize = workerResult.gridSize;
            this.demGrids = workerResult.grids;
            decodedByWorker = true;
          }
        } catch {
          decodedByWorker = false;
        }
      }

      if (!decodedByWorker) {
        const dv = new DataView(buf);
        const magic =
          String.fromCharCode(dv.getUint8(0)) +
          String.fromCharCode(dv.getUint8(1)) +
          String.fromCharCode(dv.getUint8(2)) +
          String.fromCharCode(dv.getUint8(3));
        if (magic !== 'EDEM') return false;

        const count = dv.getUint32(8, true);
        const gridSize = dv.getUint32(12, true);
        this.demGridSize = gridSize;
        this.demGrids = [];

        let byteOffset = 16;
        for (let i = 0; i < count; i++) {
          const grid = new Float32Array(gridSize * gridSize);
          for (let k = 0; k < grid.length; k++) {
            grid[k] = dv.getInt16(byteOffset, true) * 0.25;
            byteOffset += 2;
          }
          this.demGrids.push(grid);
        }
      }

      this.demLoaded = true;
      this.invalidateCaches();
      this.rebuildIslandsAndScenery();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Backwards-compatible alias.
   * @deprecated Use loadProceduralDem().
   */
  public loadRealEarthDem(): Promise<boolean> {
    return this.loadProceduralDem();
  }

  /**
   * Procedural fallback grids used before the baked EDEM file loads (and if it
   * ever fails to load). Shapes mirror the six archetypes generated by
   * scripts/fetch-earth-dem.mjs so the terrain does not visibly pop when the
   * baked grids arrive — same island mask, same -32 m ocean floor.
   */
  private initFallbackDemGrids(): void {
    const N = this.demGridSize;
    this.demGrids = [];
    for (let idx = 0; idx < 6; idx++) {
      const grid = new Float32Array(N * N);
      for (let gz = 0; gz < N; gz++) {
        const nz = (gz / (N - 1)) * 2 - 1;
        for (let gx = 0; gx < N; gx++) {
          const nx = (gx / (N - 1)) * 2 - 1;
          const r = Math.hypot(nx, nz);
          const mask = 1 - smoothstep(0.65, 0.96, r);
          let h = 0;
          if (idx === 0) {
            // River delta: flat plain, braided channels, low edge hills.
            h = 7 + fbm2D(nx * 3.1 + idx, nz * 3.1, 4) * 9;
            h += ridged2D(nx * 1.8 + 7.3, nz * 1.8, 3) * 55 * smoothstep(0.42, 0.8, r);
            for (let k = 0; k < 3; k++) {
              const cx =
                -0.55 + k * 0.52 + 0.18 * Math.sin(nz * 3.1 + k * 2.4);
              const carve = 1 - smoothstep(0.0, 0.055, Math.abs(nx - cx));
              h = THREE.MathUtils.lerp(h, -1.5, carve * 0.92);
            }
          } else if (idx === 1) {
            // Alpine volcano: tall cone with ridged flanks.
            const d = Math.hypot(nx * 1.05, (nz + 0.08) * 1.05);
            const cone = Math.max(0, 1 - d * 1.28);
            h =
              Math.pow(cone, 1.7) * 2050 +
              ridged2D(nx * 2.6 + 3.1, nz * 2.6, 4) * 380 * smoothstep(0.1, 0.45, d) +
              fbm2D(nx * 5.0, nz * 5.0, 4) * 90;
          } else if (idx === 2) {
            // Fjord coast: ridged mountains cut by deep narrow inlets.
            h = ridged2D(nx * 2.2 + 11.0, nz * 2.2, 5) * 1250 + fbm2D(nx * 4.0, nz * 4.0, 4) * 140;
            const fjords: Array<[number, number, number, number, number]> = [
              [-1.05, -0.35, 0.15, -0.1, 0.075],
              [0.95, 0.55, -0.1, 0.25, 0.065],
              [-0.2, 1.05, -0.05, 0.0, 0.085],
            ];
            for (const [ax, az, bx, bz, halfW] of fjords) {
              const d = fallbackDistToSegment(nx, nz, ax, az, bx, bz);
              const carve = 1 - smoothstep(halfW * 0.35, halfW, d);
              h = THREE.MathUtils.lerp(h, -26, carve);
            }
          } else if (idx === 3) {
            // Caldera island: ring ridge around a sunken bowl.
            const d = Math.hypot(nx, nz);
            const ring = Math.exp(-((d - 0.52) * (d - 0.52)) / 0.03) * 620;
            h = ring + ridged2D(nx * 2.4 + 17.0, nz * 2.4, 4) * 200 + fbm2D(nx * 4.5, nz * 4.5, 3) * 55;
            h = THREE.MathUtils.lerp(h, 55, smoothstep(0.42, 0.18, d));
            h = THREE.MathUtils.lerp(h, 18, smoothstep(0.22, 0.05, d) * 0.8);
          } else if (idx === 4) {
            // Red desert: dunes, terraced mesas, dry wadis.
            h = 34 + fbm2D(nx * 2.0 + 5.0, nz * 2.0, 3) * 55 + fbm2D(nx * 6.5, nz * 6.5, 3) * 18;
            const mesaWeight = smoothstep(-0.2, 0.55, nx * 0.7 + nz * 0.3);
            h += fallbackTerrace(ridged2D(nx * 1.6 + 13.0, nz * 1.6, 3), 4) * 620 * mesaWeight;
            for (let k = 0; k < 2; k++) {
              const cx = -0.35 + k * 0.7 + 0.22 * Math.sin(nz * 2.6 + k * 3.1);
              const carve = 1 - smoothstep(0.0, 0.07, Math.abs(nx - cx));
              h -= carve * 30;
            }
          } else {
            // Tropical volcano: cone with fluted ridges, shallow lagoon shelf.
            const d = Math.hypot(nx * 1.1, nz * 1.1);
            h =
              Math.pow(Math.max(0, 1 - d * 1.25), 1.6) * 1150 +
              ridged2D(nx * 3.2 + 21.0, nz * 3.2, 4) * 260 * smoothstep(0.05, 0.4, d) +
              fbm2D(nx * 5.5, nz * 5.5, 3) * 60;
          }
          // Lagoon shelf on the tropical island: ocean floor rises to -5 m
          // near shore instead of dropping straight to -32 m.
          const oceanFloor = idx === 5 ? -32 + 27 * smoothstep(0.98, 0.78, r) : -32;
          grid[gz * N + gx] = h * mask + oceanFloor * (1 - mask);
        }
      }
      this.demGrids.push(grid);
    }
  }

  private invalidateCaches(): void {
    this.terrainHeightCache.x = Number.NaN;
    this.waterHeightCache.x = Number.NaN;
  }

  public getAirbaseById(id: IslandId): IslandAirbase {
    return this.airbases.find((a) => a.id === id) || this.airbases[0];
  }

  public findNearestAirbase(x: number, z: number): { airbase: IslandAirbase; distanceM: number } {
    let best = this.airbases[0];
    let bestDist = Infinity;
    for (let i = 0; i < this.airbases.length; i++) {
      const ab = this.airbases[i];
      const d = Math.hypot(x - ab.runwayCenter.x, z - ab.runwayCenter.z);
      if (d < bestDist) {
        bestDist = d;
        best = ab;
      }
    }
    return { airbase: best, distanceM: bestDist };
  }

  public getDominantBiomeAt(x: number, z: number): {
    biome: BiomeId;
    airbase: IslandAirbase;
    blend: number;
  } {
    let best = this.airbases[0];
    let bestDist = Infinity;
    for (let i = 0; i < this.airbases.length; i++) {
      const ab = this.airbases[i];
      if (ab.isCarrier) continue;
      const d = Math.hypot(x - ab.centerX, z - ab.centerZ);
      if (d < bestDist) {
        bestDist = d;
        best = ab;
      }
    }
    if (bestDist > best.islandRadius * 1.45) {
      return { biome: 'open_ocean', airbase: best, blend: 0 };
    }
    const blend = 1 - smoothstep(best.islandRadius * 0.75, best.islandRadius * 1.45, bestDist);
    return { biome: best.biome, airbase: best, blend };
  }

  /**
   * Transform world (x, z) into an airbase runway's local frame:
   * localX = lateral offset across runway width, localZ = longitudinal offset along runway length
   */
  public worldToRunwayLocal(
    x: number,
    z: number,
    ab: IslandAirbase
  ): { localX: number; localZ: number } {
    const dx = x - ab.runwayCenter.x;
    const dz = z - ab.runwayCenter.z;
    const rad = THREE.MathUtils.degToRad(ab.runwayHeadingDeg);
    const cosH = Math.cos(rad);
    const sinH = Math.sin(rad);
    // Heading 0 => forward is -Z, right is +X
    const localX = dx * cosH + dz * sinH;
    const localZ = dx * sinH - dz * cosH;
    return { localX, localZ };
  }

  public getRunwaySpawnPoint(
    id: IslandId,
    airborneFinal = false
  ): {
    position: THREE.Vector3;
    headingDeg: number;
    pitchDeg: number;
    airspeedKts: number;
    throttle: number;
    gearDown: boolean;
    onGround: boolean;
  } {
    const ab = this.getAirbaseById(id);
    const rad = THREE.MathUtils.degToRad(ab.runwayHeadingDeg);
    const fwdX = Math.sin(rad);
    const fwdZ = -Math.cos(rad);

    if (airborneFinal) {
      const distOut = ab.isCarrier ? 1850 : 2850;
      const alt = ab.elevation + Math.tan(THREE.MathUtils.degToRad(3.2)) * distOut + 18;
      return {
        position: new THREE.Vector3(
          ab.runwayCenter.x - fwdX * distOut,
          alt,
          ab.runwayCenter.z - fwdZ * distOut
        ),
        headingDeg: ab.runwayHeadingDeg,
        pitchDeg: -2.4,
        airspeedKts: ab.isCarrier ? 136 : 128,
        throttle: 0.48,
        gearDown: true,
        onGround: false,
      };
    }

    const startBack = ab.runwayLength * 0.42;
    return {
      position: new THREE.Vector3(
        ab.runwayCenter.x - fwdX * startBack,
        ab.elevation + 1.26,
        ab.runwayCenter.z - fwdZ * startBack
      ),
      headingDeg: ab.runwayHeadingDeg,
      pitchDeg: 0,
      airspeedKts: 0,
      throttle: 0,
      gearDown: true,
      onGround: true,
    };
  }

  private sampleDemGrid(demIndex: number, u: number, v: number): number {
    const grid = this.demGrids[demIndex];
    if (!grid) return -32;
    const N = this.demGridSize;
    const fx = clamp(u, 0, 1) * (N - 1);
    const fz = clamp(v, 0, 1) * (N - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(N - 1, x0 + 1);
    const z1 = Math.min(N - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;

    const h00 = grid[z0 * N + x0];
    const h10 = grid[z0 * N + x1];
    const h01 = grid[z1 * N + x0];
    const h11 = grid[z1 * N + x1];

    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * tz;
  }

  /**
   * Cox's Bazar Marine Drive Scenic Coastal Highway (VGCB western shoreline)
   */
  public highwayCenterX(z: number): number {
    return -1380 + Math.sin(z * 0.00075) * 140;
  }

  public classifySurface(
    x: number,
    z: number
  ): 'runway' | 'carrier' | 'highway' | 'water' | 'terrain' {
    for (let i = 0; i < this.airbases.length; i++) {
      const ab = this.airbases[i];
      if (
        Math.abs(x - ab.runwayCenter.x) > ab.runwayLength &&
        Math.abs(z - ab.runwayCenter.z) > ab.runwayLength
      ) {
        continue;
      }
      const { localX, localZ } = this.worldToRunwayLocal(x, z, ab);
      if (ab.isCarrier) {
        if (Math.abs(localX) <= ab.runwayWidth * 0.62 && Math.abs(localZ) <= ab.runwayLength * 0.52) {
          return 'carrier';
        }
      } else {
        // Include runway strip + parallel taxiway apron
        if (
          Math.abs(localX) <= ab.runwayWidth * 0.62 &&
          Math.abs(localZ) <= ab.runwayLength * 0.52
        ) {
          return 'runway';
        }
        if (
          localX > ab.runwayWidth * 0.62 &&
          localX <= ab.runwayWidth * 2.4 &&
          Math.abs(localZ) <= ab.runwayLength * 0.36
        ) {
          return 'runway';
        }
      }
    }

    // Cox's Bazar Marine Drive Highway
    if (Math.abs(z) < 2800 && Math.abs(x - this.highwayCenterX(z)) <= 11.5) {
      return 'highway';
    }

    const groundY = this.getTerrainHeight(x, z);
    const waterY = this.getWaterSurfaceHeight(x, z);
    if (waterY !== null && groundY <= waterY + 0.25) {
      return 'water';
    }
    return 'terrain';
  }

  /**
   * Analytic ocean swell height. Must match the vertex waves in the ocean
   * shader exactly (same frequencies/amplitudes) so physics water height and
   * the rendered surface agree. Wavelengths are deliberately long swell
   * (1.0–2.3 km): the 92 km ocean plane has ~523 m between vertices, so
   * shorter waves would alias between vertices. Fine chop lives in the
   * fragment-shader ripple normals instead.
   */
  public getOceanWaveHeight(x: number, z: number, t = this.currentElapsed): number {
    const w1 = Math.sin(x * 0.0022 + z * 0.0016 + t * 1.32) * 0.62;
    const w2 = Math.sin(x * -0.0031 + z * 0.0026 + t * 1.72) * 0.36;
    const w3 = Math.cos(x * 0.0046 - z * 0.0039 + t * 2.25) * 0.16;
    return w1 + w2 + w3;
  }

  public getWaterSurfaceHeight(x: number, z: number): number | null {
    if (
      this.waterHeightCache.x === x &&
      this.waterHeightCache.z === z &&
      this.waterHeightCache.elapsed === this.currentElapsed
    ) {
      return this.waterHeightCache.value;
    }

    // Carrier deck sits 21.5m above the sea, not submerged
    const carrier = this.airbases[6];
    if (
      Math.abs(x - carrier.runwayCenter.x) < 240 &&
      Math.abs(z - carrier.runwayCenter.z) < 240
    ) {
      const { localX, localZ } = this.worldToRunwayLocal(x, z, carrier);
      if (Math.abs(localX) <= carrier.runwayWidth * 0.72 && Math.abs(localZ) <= carrier.runwayLength * 0.54) {
        this.waterHeightCache = { x, z, elapsed: this.currentElapsed, value: null };
        return null;
      }
    }

    const landH = this.getTerrainHeight(x, z);
    const value = landH < 1.15 ? this.getOceanWaveHeight(x, z, this.currentElapsed) : null;
    this.waterHeightCache = { x, z, elapsed: this.currentElapsed, value };
    return value;
  }

  /**
   * O(1) procedural EDEM height lookup across all 6 islands + Carrier flight deck!
   */
  public getTerrainHeight(x: number, z: number): number {
    if (this.terrainHeightCache.x === x && this.terrainHeightCache.z === z) {
      return this.terrainHeightCache.value;
    }

    // 1. Check Offshore Aircraft Carrier Flight Deck (DFC-01)
    const carrier = this.airbases[6];
    if (
      Math.abs(x - carrier.runwayCenter.x) < 240 &&
      Math.abs(z - carrier.runwayCenter.z) < 240
    ) {
      const { localX, localZ } = this.worldToRunwayLocal(x, z, carrier);
      if (
        Math.abs(localX) <= carrier.runwayWidth * 0.68 &&
        Math.abs(localZ) <= carrier.runwayLength * 0.53
      ) {
        this.terrainHeightCache = { x, z, value: carrier.elevation };
        return carrier.elevation;
      }
    }

    // 2. Check containing procedural DEM island
    let h = -32.0;
    for (let i = 0; i < 6; i++) {
      const ab = this.airbases[i];
      const span = ab.islandRadius;
      const dx = x - ab.centerX;
      const dz = z - ab.centerZ;
      if (Math.abs(dx) > span || Math.abs(dz) > span) continue;

      const u = dx / (span * 2) + 0.5;
      const v = dz / (span * 2) + 0.5;
      let islH = this.sampleDemGrid(ab.demIndex, u, v);

      // Add high-frequency natural rock/ridge micro-relief above sea level
      if (islH > 4.0) {
        const detailScale = smoothstep(4.0, 75.0, islH);
        const micro =
          ridged2D(x * 0.0018 + i * 3.7, z * 0.0018 - i * 2.1, 3) * 26.0 * detailScale;
        islH += micro;
      }

      // Cox's Bazar Marine Drive Highway grading on home island
      if (i === 0 && Math.abs(z) < 2850) {
        const hDist = Math.abs(x - this.highwayCenterX(z));
        if (hDist < 48) {
          const roadBlend =
            (1 - smoothstep(13, 46, hDist)) *
            smoothstep(-2850, -2600, z) *
            smoothstep(2850, 2600, z);
          islH = THREE.MathUtils.lerp(islH, 14.5, roadBlend);
        }
      }

      // Grade rotated Airbase Runway + Parallel Apron Plateau cleanly
      const { localX, localZ } = this.worldToRunwayLocal(x, z, ab);
      const absLX = Math.abs(localX - ab.runwayWidth * 0.55);
      const absLZ = Math.abs(localZ);
      const flatX = 1 - smoothstep(ab.runwayWidth * 2.3, ab.runwayWidth * 6.8, absLX);
      const flatZ = 1 - smoothstep(ab.runwayLength * 0.56, ab.runwayLength * 0.92, absLZ);
      const airbaseFlatten = flatX * flatZ;
      if (airbaseFlatten > 0.001) {
        islH = THREE.MathUtils.lerp(islH, ab.elevation, airbaseFlatten);
      }

      if (islH > h) h = islH;
    }

    this.terrainHeightCache = { x, z, value: h };
    return h;
  }

  private createMultiBiomeTerrainMaterial(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.03,
    });
    if (this.shaderUniforms.uDetailNormalMap.value) {
      mat.normalMap = this.shaderUniforms.uDetailNormalMap.value;
      mat.normalScale.set(0.35, 0.35);
    }

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.shaderUniforms.uTime;
      shader.uniforms.uShadowTint = this.shaderUniforms.uShadowTint;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          attribute float aBiomeId;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainNormalW;
          varying float vBiomeId;
          `
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vec4 terrainWP = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorldPos = terrainWP.xyz;
          vTerrainNormalW = normalize(mat3(modelMatrix) * objectNormal);
          vBiomeId = aBiomeId;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainNormalW;
          varying float vBiomeId;
          uniform float uTime;
          uniform vec3 uShadowTint;

          float thash(vec2 p) {
            vec3 p3 = fract(vec3(p.xyx) * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            return fract((p3.x + p3.y) * p3.z);
          }

          float tnoise(vec2 x) {
            vec2 i = floor(x);
            vec2 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(thash(i), thash(i + vec2(1.0, 0.0)), f.x),
              mix(thash(i + vec2(0.0, 1.0)), thash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }

          float tfbm(vec2 p) {
            float s = 0.0;
            float a = 0.5;
            for (int i = 0; i < 4; i++) {
              s += a * tnoise(p);
              p = p * 2.07 + vec2(13.1, 7.7);
              a *= 0.5;
            }
            return s;
          }
          `
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec2 wp = vTerrainWorldPos.xz;
          float h = vTerrainWorldPos.y;
          vec3 nW = normalize(vTerrainNormalW);
          float slope = 1.0 - clamp(nW.y, 0.0, 1.0);
          int biome = int(vBiomeId + 0.5);

          float macroN = tfbm(wp * 0.0015);
          float midN = tfbm(wp * 0.018);
          float microN = tnoise(wp * 0.22);
          float fineGrain = tnoise(wp * 1.15);
          float strata = tnoise(vec2(wp.x * 0.007 + wp.y * 0.004, h * 0.065));

          vec3 baseCol = vec3(0.16, 0.5, 0.17);
          vec3 rockCol = vec3(0.38, 0.39, 0.41);
          vec3 beachCol = vec3(0.82, 0.76, 0.60);
          float snowStart = 950.0;

          if (biome == 0) {
            // BANGLADESH (Cox's Bazar & Teknaf): Lush tropical emerald jungle, paddy fields & golden beach
            vec2 cellUv = wp * 0.0055 + vec2(macroN * 1.1);
            float cid = thash(floor(cellUv));
            vec3 paddy1 = vec3(0.14, 0.54, 0.16);
            vec3 paddy2 = vec3(0.3, 0.62, 0.18);
            vec3 jungle = mix(vec3(0.06, 0.34, 0.11), vec3(0.13, 0.46, 0.15), macroN);
            vec3 fields = mix(paddy1, paddy2, step(0.5, cid));
            float lowPlain = (1.0 - smoothstep(32.0, 95.0, h)) * (1.0 - smoothstep(0.05, 0.16, slope));
            baseCol = mix(jungle, fields, lowPlain * 0.78);
            rockCol = mix(vec3(0.44, 0.37, 0.29), vec3(0.56, 0.48, 0.36), strata);
            beachCol = mix(vec3(0.79, 0.71, 0.52), vec3(0.90, 0.84, 0.68), midN);
            snowStart = 2400.0;
          } else if (biome == 1) {
            // JAPAN (Mount Fuji): Cedar forest foothills, dark volcanic basalt & bright alpine snow crown
            vec3 cedar = mix(vec3(0.10, 0.27, 0.14), vec3(0.20, 0.38, 0.18), macroN);
            vec3 volcanic = mix(vec3(0.19, 0.19, 0.22), vec3(0.30, 0.28, 0.31), strata);
            baseCol = mix(cedar, volcanic, smoothstep(260.0, 620.0, h));
            rockCol = volcanic;
            beachCol = vec3(0.42, 0.42, 0.44);
            snowStart = 640.0;
          } else if (biome == 2) {
            // NORWAY (Lofoten Fjords): Tundra moss, cold slate granite spires & low arctic snowline
            vec3 tundra = mix(vec3(0.18, 0.30, 0.18), vec3(0.32, 0.38, 0.24), macroN);
            baseCol = tundra;
            rockCol = mix(vec3(0.26, 0.30, 0.36), vec3(0.45, 0.49, 0.55), strata);
            beachCol = vec3(0.54, 0.56, 0.58);
            snowStart = 175.0;
          } else if (biome == 3) {
            // GREECE (Santorini / Crete): Olive maquis scrub, sun-bleached white limestone & terracotta soil
            vec3 olive = mix(vec3(0.30, 0.41, 0.22), vec3(0.54, 0.47, 0.32), macroN);
            baseCol = olive;
            rockCol = mix(vec3(0.70, 0.67, 0.62), vec3(0.89, 0.87, 0.83), strata);
            beachCol = vec3(0.88, 0.83, 0.70);
            snowStart = 1050.0;
          } else if (biome == 4) {
            // SOCOTRA (Ember Mesa): Layered crimson/ochre desert sandstone, golden dunes & sparse scrub
            vec3 dune = mix(vec3(0.74, 0.53, 0.33), vec3(0.85, 0.67, 0.44), macroN);
            vec3 scrub = vec3(0.46, 0.43, 0.26);
            baseCol = mix(dune, scrub, smoothstep(0.62, 0.86, midN) * 0.45);
            rockCol = mix(vec3(0.56, 0.26, 0.17), vec3(0.76, 0.43, 0.26), strata);
            beachCol = vec3(0.86, 0.74, 0.54);
            snowStart = 3500.0;
          } else {
            // HAWAII (Kauai Na Pali): Vivid fluted emerald cliffs, red laterite streaks & coral sand
            vec3 lush = mix(vec3(0.08, 0.46, 0.13), vec3(0.22, 0.62, 0.17), macroN);
            baseCol = lush;
            rockCol = mix(vec3(0.34, 0.23, 0.19), vec3(0.24, 0.34, 0.22), strata);
            beachCol = vec3(0.91, 0.87, 0.75);
            snowStart = 2800.0;
          }

          // Multi-scale ground detail so altitude and speed cues stay razor-sharp at 15m and 3000m!
          float rockMask = smoothstep(0.16, 0.39, slope + max(0.0, h - 420.0) * 0.00045);
          vec3 col = mix(baseCol, rockCol, rockMask);

          // Coastal sandy beach & wet dark shoreline band
          float beachMask = (1.0 - smoothstep(1.5, 11.5, h)) * (1.0 - smoothstep(0.22, 0.45, slope));
          col = mix(col, beachCol, beachMask);
          float wetShore = 1.0 - smoothstep(0.0, 2.4, h);
          col *= mix(1.0, 0.68, wetShore);

          // Altitude snow accumulation (collects realistically on flatter shelves & upper peaks)
          float snowHeightMask = smoothstep(snowStart, snowStart + 240.0, h + midN * 65.0);
          float snowSlopeHold = 1.0 - smoothstep(0.28, 0.58, slope);
          float snowMask = clamp(snowHeightMask * (0.35 + 0.65 * snowSlopeHold), 0.0, 1.0);
          vec3 snowCol = mix(vec3(0.86, 0.91, 0.97), vec3(0.99, 0.995, 1.0), microN);
          col = mix(col, snowCol, snowMask);

          // Crisp micro-detail texture modulation for visceral low-altitude speed sensation
          col *= 0.92 + 0.15 * midN + 0.09 * (microN - 0.5) + 0.06 * (fineGrain - 0.5);
          // Gentle saturation lift for the painterly sunlit look
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          col = clamp(mix(vec3(luma), col, 1.14), 0.0, 1.0);

          // Underwater reef shelf transition
          if (h < 0.2) {
            col = mix(col, vec3(0.08, 0.34, 0.44), smoothstep(0.2, -14.0, h));
          }

          diffuseColor.rgb = col;
          `
        );
    };

    return mat;
  }

  private createOceanMaterial(): THREE.ShaderMaterial {
    const islandCenters = this.airbases
      .filter((a) => !a.isCarrier)
      .map((a) => new THREE.Vector3(a.centerX, a.centerZ, a.islandRadius));

    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTime: this.shaderUniforms.uTime,
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5) },
        uSunColor: { value: new THREE.Color('#fff9ed') },
        uSkyHorizon: { value: new THREE.Color('#8ec8f6') },
        uSkyZenith: { value: new THREE.Color('#072963') },
        uFogColor: { value: new THREE.Color('#97ccf5') },
        uFogDensity: { value: 0.000028 },
        uIslands: { value: islandCenters },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vWaveCrest;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float x = wp.x;
          float z = wp.z;
          float t = uTime;

          float w1 = sin(x * 0.0022 + z * 0.0016 + t * 1.32) * 0.62;
          float w2 = sin(x * -0.0031 + z * 0.0026 + t * 1.72) * 0.36;
          float w3 = cos(x * 0.0046 - z * 0.0039 + t * 2.25) * 0.16;
          wp.y += w1 + w2 + w3;

          // Analytic partial derivatives of the three swell components above.
          float dx =
            cos(x * 0.0022 + z * 0.0016 + t * 1.32) * 0.001364 -
            cos(x * -0.0031 + z * 0.0026 + t * 1.72) * 0.001116 -
            sin(x * 0.0046 - z * 0.0039 + t * 2.25) * 0.000736;
          float dz =
            cos(x * 0.0022 + z * 0.0016 + t * 1.32) * 0.000992 +
            cos(x * -0.0031 + z * 0.0026 + t * 1.72) * 0.000936 +
            sin(x * 0.0046 - z * 0.0039 + t * 2.25) * 0.000624;

          vNormalW = normalize(vec3(-dx * 2.6, 1.0, -dz * 2.6));
          vWorldPos = wp.xyz;
          vWaveCrest = clamp((w1 + w2 + w3) * 0.85, -1.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uIslands[6];

        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vWaveCrest;

        float ohash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float onoise(vec2 x) {
          vec2 i = floor(x);
          vec2 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(ohash(i), ohash(i + vec2(1.0, 0.0)), f.x),
            mix(ohash(i + vec2(0.0, 1.0)), ohash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 xz = vWorldPos.xz;
          float distCam = length(cameraPosition - vWorldPos);

          // High-frequency capillary sea ripples so low-level supersonic skimming feels blazing fast!
          float rip1 = onoise(xz * 0.14 + vec2(uTime * 0.75, -uTime * 0.45));
          float rip2 = onoise(xz * 0.52 - vec2(uTime * 0.9, uTime * 0.6));
          float detailFade = 1.0 - smoothstep(450.0, 5500.0, distCam);
          vec3 N = normalize(vNormalW + vec3((rip1 - 0.5) * 0.18 + (rip2 - 0.5) * 0.11, 0.0, (rip2 - 0.5) * 0.18) * detailFade);

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);

          // Shallow coastal lagoon turquoise glow around all 6 islands
          float shallowMask = 0.0;
          for (int i = 0; i < 6; i++) {
            float d = length(xz - uIslands[i].xy) / uIslands[i].z;
            shallowMask = max(shallowMask, 1.0 - smoothstep(0.62, 1.02, d));
          }

          vec3 deepSea = vec3(0.018, 0.12, 0.25);
          vec3 midSea = vec3(0.035, 0.25, 0.41);
          vec3 shallowTurquoise = vec3(0.07, 0.56, 0.58);
          vec3 waterBase = mix(mix(deepSea, midSea, clamp(vWaveCrest * 0.5 + 0.5, 0.0, 1.0)), shallowTurquoise, shallowMask * 0.72);

          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(reflect(-V, N).y * 0.85, 0.0, 1.0));
          vec3 col = mix(waterBase, skyRefl, clamp(0.12 + fresnel * 0.78, 0.0, 0.88));

          // Whitecaps & coastal surf foam
          float whitecap = smoothstep(0.56, 0.92, vWaveCrest + (rip1 - 0.45) * 0.45) * (0.25 + shallowMask * 0.65);
          col = mix(col, vec3(0.92, 0.97, 1.0), clamp(whitecap * 0.55, 0.0, 0.75));

          // Animated surf foam ring hugging the shoreline (shallow-water band edge)
          float foamBand = smoothstep(0.52, 0.72, shallowMask) * (1.0 - smoothstep(0.72, 0.94, shallowMask));
          float foamN = onoise(xz * 0.08 + vec2(uTime * 0.12, -uTime * 0.07));
          float foamPulse = 0.25 * sin(uTime * 0.9 + xz.x * 0.05 + xz.y * 0.04);
          float foam = foamBand * smoothstep(0.35, 0.75, foamN + foamPulse);
          col = mix(col, vec3(0.93, 0.98, 1.0), clamp(foam * 0.5, 0.0, 0.55));

          // Crisp sun glitter path across waves
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 220.0) * 2.4 + pow(max(dot(N, H), 0.0), 32.0) * 0.18;
          col += uSunColor * spec;

          float fogFactor = 1.0 - exp(-pow(distCam * uFogDensity * 0.88, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));

          gl_FragColor = vec4(col, 0.96);
        }
      `,
    });
  }

  private createRunwayTexture(rwyNumSouth: string, rwyNumNorth: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 2048;
    const ctx = canvas.getContext('2d')!;

    // Dark weathered military asphalt with subtle aggregate & tire rubber streak center
    ctx.fillStyle = '#252930';
    ctx.fillRect(0, 0, 256, 2048);

    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#2d323a');
    grad.addColorStop(0.25, '#23272e');
    grad.addColorStop(0.5, '#1b1e24');
    grad.addColorStop(0.75, '#23272e');
    grad.addColorStop(1, '#2d323a');
    ctx.fillStyle = grad;
    ctx.fillRect(14, 0, 228, 2048);

    // Side edge lines
    ctx.fillStyle = '#e5ebf2';
    ctx.fillRect(14, 24, 5, 2000);
    ctx.fillRect(237, 24, 5, 2000);

    // Centerline dashes
    for (let y = 220; y < 1828; y += 72) {
      ctx.fillRect(125, y, 6, 40);
    }

    // Piano key thresholds (both ends)
    for (let k = 0; k < 8; k++) {
      const x = 32 + k * 25;
      if (k === 3 || k === 4) continue;
      ctx.fillRect(x, 42, 14, 72);
      ctx.fillRect(x, 1934, 14, 72);
    }

    // Aiming point blocks
    ctx.fillRect(46, 290, 28, 95);
    ctx.fillRect(182, 290, 28, 95);
    ctx.fillRect(46, 1663, 28, 95);
    ctx.fillRect(182, 1663, 28, 95);

    // Runway designation numbers
    ctx.fillStyle = '#edf2f7';
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(rwyNumSouth, 128, 1895);
    ctx.save();
    ctx.translate(128, 155);
    ctx.rotate(Math.PI);
    ctx.fillText(rwyNumNorth, 0, 0);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    return tex;
  }

  private createBuildingFacadeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#cfd8e3';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#2d3b4e';
    for (let y = 14; y < 116; y += 26) {
      for (let x = 12; x < 116; x += 24) {
        ctx.fillRect(x, y, 13, 15);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private buildAllAirbasesAndCarrier(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3a404a, roughness: 0.86 });
    const hangarMat = new THREE.MeshStandardMaterial({
      color: 0x56616e,
      roughness: 0.55,
      metalness: 0.38,
    });
    const towerMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.12,
      metalness: 0.85,
    });
    const redLightMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const greenLightMat = new THREE.MeshBasicMaterial({ color: 0x30d158 });

    // Build all 6 land ICAO Military Airbases
    for (let i = 0; i < 6; i++) {
      const ab = this.airbases[i];
      const baseGrp = new THREE.Group();
      baseGrp.position.copy(ab.runwayCenter);
      baseGrp.rotation.y = THREE.MathUtils.degToRad(-ab.runwayHeadingDeg);

      const hdgNum = Math.round(((ab.runwayHeadingDeg % 360) + 360) % 360 / 10) || 36;
      const oppNum = ((hdgNum + 18 - 1) % 36) + 1;
      const rwyTex = this.createRunwayTexture(
        String(hdgNum).padStart(2, '0'),
        String(oppNum).padStart(2, '0')
      );

      const rwyMat = new THREE.MeshStandardMaterial({
        map: rwyTex,
        roughness: 0.82,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });

      const rwyMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(ab.runwayWidth, ab.runwayLength),
        rwyMat
      );
      rwyMesh.rotation.x = -Math.PI / 2;
      rwyMesh.position.y = 0.14;
      rwyMesh.receiveShadow = true;
      baseGrp.add(rwyMesh);

      // Parallel Taxiway + Fighter Dispersal Apron
      const apronW = ab.runwayWidth * 1.45;
      const apronL = ab.runwayLength * 0.68;
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(apronW, apronL), concreteMat);
      apron.rotation.x = -Math.PI / 2;
      apron.position.set(ab.runwayWidth * 1.38, 0.1, 0);
      apron.receiveShadow = true;
      baseGrp.add(apron);

      // Connector taxiways
      for (const tz of [-apronL * 0.42, 0, apronL * 0.42]) {
        const link = new THREE.Mesh(
          new THREE.PlaneGeometry(ab.runwayWidth * 0.8, 18),
          concreteMat
        );
        link.rotation.x = -Math.PI / 2;
        link.position.set(ab.runwayWidth * 0.72, 0.11, tz);
        baseGrp.add(link);
      }

      // Control Tower + Rotating S-Band Radar Dish
      const towerX = ab.runwayWidth * 2.15;
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(8, 24, 8), towerMat);
      shaft.position.set(towerX, 12, -35);
      shaft.castShadow = true;
      baseGrp.add(shaft);

      const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.4, 5.2, 8), glassMat);
      cab.position.set(towerX, 26.2, -35);
      baseGrp.add(cab);

      const roof = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.9, 8), concreteMat);
      roof.position.set(towerX, 29.2, -35);
      baseGrp.add(roof);

      const radarPivot = new THREE.Group();
      radarPivot.position.set(towerX, 31.2, -35);
      const dish = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.8, 0.5), towerMat);
      radarPivot.add(dish);
      baseGrp.add(radarPivot);
      this.radarDishes.push(radarPivot);

      // 3 Hardened Fighter Hangars along Apron
      const hangarGeo = new THREE.CylinderGeometry(13, 13, 28, 12, 1, false, 0, Math.PI);
      hangarGeo.rotateZ(Math.PI / 2);
      hangarGeo.rotateY(Math.PI / 2);
      for (let hIdx = -1; hIdx <= 1; hIdx++) {
        const hg = new THREE.Mesh(hangarGeo, hangarMat);
        hg.position.set(towerX + 6, 0.1, 75 + hIdx * 52);
        hg.castShadow = true;
        baseGrp.add(hg);
      }

      // Runway Edge Lights, Threshold Bars & 4-Unit PAPI Glide-Slope Array
      const lightGeo = new THREE.SphereGeometry(0.42, 6, 6);
      const halfL = ab.runwayLength * 0.48;
      const halfW = ab.runwayWidth * 0.54;
      for (let z = -halfL; z <= halfL; z += 75) {
        const l1 = new THREE.Mesh(lightGeo, this.runwayLightMat);
        l1.position.set(-halfW, 0.5, z);
        const l2 = new THREE.Mesh(lightGeo, this.runwayLightMat);
        l2.position.set(halfW, 0.5, z);
        baseGrp.add(l1, l2);
      }
      for (let tx = -halfW + 3; tx <= halfW - 3; tx += 5.5) {
        const g1 = new THREE.Mesh(lightGeo, greenLightMat);
        g1.position.set(tx, 0.5, halfL);
        const r1 = new THREE.Mesh(lightGeo, redLightMat);
        r1.position.set(tx, 0.5, -halfL);
        baseGrp.add(g1, r1);
      }
      // PAPI boxes (2 white, 2 red)
      for (let p = 0; p < 4; p++) {
        const papi = new THREE.Mesh(
          new THREE.SphereGeometry(0.65, 8, 8),
          p < 2 ? this.runwayLightMat : redLightMat
        );
        papi.position.set(-halfW - 7 - p * 3.2, 0.8, halfL - 155);
        baseGrp.add(papi);
      }

      // Animated Windsock Mast beside Runway Threshold
      const wsMast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 6.5, 6),
        concreteMat
      );
      wsMast.position.set(halfW + 14, 3.25, halfL - 95);
      baseGrp.add(wsMast);

      const wsPivot = new THREE.Group();
      wsPivot.position.set(halfW + 14, 6.3, halfL - 95);
      const sockGeo = new THREE.ConeGeometry(0.62, 3.2, 8, 1, true);
      sockGeo.rotateZ(-Math.PI / 2);
      sockGeo.translate(1.6, 0, 0);
      const sockMesh = new THREE.Mesh(
        sockGeo,
        new THREE.MeshStandardMaterial({
          color: 0xff6b2b,
          roughness: 0.65,
          side: THREE.DoubleSide,
        })
      );
      wsPivot.add(sockMesh);
      baseGrp.add(wsPivot);
      this.windsocks.push(wsPivot);

      this.airbasesGroup.add(baseGrp);
    }

    // Cox's Bazar Marine Drive Visual Asphalt Ribbon
    const hwyPts: THREE.Vector3[] = [];
    for (let z = -2750; z <= 2750; z += 55) {
      hwyPts.push(new THREE.Vector3(this.highwayCenterX(z), 14.72, z));
    }
    const hwyGeo = new THREE.BufferGeometry();
    const hwyVerts: number[] = [];
    for (let i = 0; i < hwyPts.length - 1; i++) {
      const p0 = hwyPts[i];
      const p1 = hwyPts[i + 1];
      const hw = 10.0;
      hwyVerts.push(
        p0.x - hw, p0.y, p0.z,
        p0.x + hw, p0.y, p0.z,
        p1.x + hw, p1.y, p1.z,
        p0.x - hw, p0.y, p0.z,
        p1.x + hw, p1.y, p1.z,
        p1.x - hw, p1.y, p1.z
      );
    }
    hwyGeo.setAttribute('position', new THREE.Float32BufferAttribute(hwyVerts, 3));
    hwyGeo.computeVertexNormals();
    const hwyMesh = new THREE.Mesh(
      hwyGeo,
      new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.84 })
    );
    this.airbasesGroup.add(hwyMesh);

    // Build Offshore 3D Aircraft Carrier (DFC-01) + Escort Destroyer!
    const cvn = this.airbases[6];
    this.carrierGroup.position.set(cvn.runwayCenter.x, 0, cvn.runwayCenter.z);
    this.carrierGroup.rotation.y = THREE.MathUtils.degToRad(-cvn.runwayHeadingDeg);

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x39424e,
      roughness: 0.52,
      metalness: 0.45,
    });
    const deckTex = this.createRunwayTexture('35', '17');
    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: 0.78,
      metalness: 0.14,
    });

    // Lower hull + flared flight deck
    const hull = new THREE.Mesh(new THREE.BoxGeometry(40, 21.2, 318), hullMat);
    hull.position.set(0, 10.4, 0);
    hull.castShadow = true;
    this.carrierGroup.add(hull);

    const flightDeck = new THREE.Mesh(
      new THREE.BoxGeometry(cvn.runwayWidth * 1.38, 1.4, cvn.runwayLength),
      deckMat
    );
    flightDeck.position.set(0, cvn.elevation - 0.65, 0);
    flightDeck.receiveShadow = true;
    this.carrierGroup.add(flightDeck);

    // Starboard Carrier Island Superstructure + Phased-Array Radar Tower
    const islandBridge = new THREE.Mesh(new THREE.BoxGeometry(11, 18, 38), hullMat);
    islandBridge.position.set(22, cvn.elevation + 9, 18);
    islandBridge.castShadow = true;
    this.carrierGroup.add(islandBridge);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.5, 14, 8), hullMat);
    mast.position.set(22, cvn.elevation + 24, 18);
    this.carrierGroup.add(mast);

    const cvnRadar = new THREE.Group();
    cvnRadar.position.set(22, cvn.elevation + 31.5, 18);
    cvnRadar.add(new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.0, 0.7), towerMat));
    this.carrierGroup.add(cvnRadar);
    this.radarDishes.push(cvnRadar);

    // Optical Landing System ("Meatball") + Deck Edge Lights
    const olsLight = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), greenLightMat);
    olsLight.position.set(-22, cvn.elevation + 1.8, 70);
    this.carrierGroup.add(olsLight);

    // Wake foam trail behind carrier
    const wake = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 420),
      new THREE.MeshBasicMaterial({
        color: 0xe6f6ff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(0, 0.65, 320);
    this.carrierGroup.add(wake);

    // Escort Guided-Missile Destroyer cruising 340m off starboard beam
    const ddg = new THREE.Group();
    ddg.position.set(340, 0, -60);
    const ddgHull = new THREE.Mesh(new THREE.BoxGeometry(18, 11, 148), hullMat);
    ddgHull.position.y = 5.2;
    const ddgSuper = new THREE.Mesh(new THREE.BoxGeometry(13, 12, 44), hullMat);
    ddgSuper.position.set(0, 14, -8);
    ddg.add(ddgHull, ddgSuper);
    this.carrierGroup.add(ddg);
  }

  private buildIslandMeshAtResolution(ab: IslandAirbase, biomeIndex: number, segs: number): THREE.Mesh {
    const size = ab.islandRadius * 2.0;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const biomeArr = new Float32Array(pos.count);

    for (let v = 0; v < pos.count; v++) {
      const wx = ab.centerX + pos.getX(v);
      const wz = ab.centerZ + pos.getZ(v);
      pos.setY(v, this.getTerrainHeight(wx, wz));
      biomeArr[v] = biomeIndex;
    }

    geo.setAttribute('aBiomeId', new THREE.BufferAttribute(biomeArr, 1));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.terrainMat);
    mesh.receiveShadow = segs >= 64;
    mesh.castShadow = false;
    return mesh;
  }

  private rebuildIslandsAndScenery(): void {
    for (const lod of this.islandLods) {
      lod.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      this.islandGroup.remove(lod);
    }
    this.islandLods = [];

    const segs0 = this.currentQuality.islandMeshSegments;
    const segs1 = Math.max(48, Math.round(segs0 * 0.44));
    const segs2 = 24;

    for (let i = 0; i < 6; i++) {
      const ab = this.airbases[i];
      const lod = new THREE.LOD();
      lod.position.set(ab.centerX, 0, ab.centerZ);

      lod.addLevel(this.buildIslandMeshAtResolution(ab, i, segs0), 0);
      lod.addLevel(this.buildIslandMeshAtResolution(ab, i, segs1), 9800);
      lod.addLevel(this.buildIslandMeshAtResolution(ab, i, segs2), 19500);

      this.islandGroup.add(lod);
      this.islandLods.push(lod);
    }

    this.rebuildInstancedTreesAndTowns();
  }

  private rebuildInstancedTreesAndTowns(): void {
    while (this.sceneryGroup.children.length > 0) {
      const ch = this.sceneryGroup.children[0] as THREE.Mesh;
      if (ch.geometry) ch.geometry.dispose();
      this.sceneryGroup.remove(ch);
    }

    const totalTrees = this.currentQuality.treeCount;
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.55, 3.6, 5);
    trunkGeo.translate(0, 1.8, 0);
    const pineGeo = new THREE.ConeGeometry(3.2, 9.2, 6);
    pineGeo.translate(0, 7.2, 0);
    const lushGeo = new THREE.DodecahedronGeometry(3.8, 0);
    lushGeo.translate(0, 6.2, 0);

    this.treeTrunksMesh = new THREE.InstancedMesh(
      trunkGeo,
      new THREE.MeshStandardMaterial({ color: 0x4b3624, roughness: 0.9 }),
      totalTrees
    );
    this.pineCanopyMesh = new THREE.InstancedMesh(
      pineGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
      totalTrees
    );
    this.lushCanopyMesh = new THREE.InstancedMesh(
      lushGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }),
      totalTrees
    );

    const dummy = new THREE.Object3D();
    const zeroDummy = new THREE.Object3D();
    zeroDummy.scale.setScalar(0.0001);
    zeroDummy.updateMatrix();
    const col = new THREE.Color();

    let placed = 0;
    let seed = 17;
    const maxAttempts = totalTrees * 5;
    for (let att = 0; att < maxAttempts && placed < totalTrees; att++) {
      seed++;
      const islIdx = seed % 6;
      // Arid Red-Rock island has sparse vegetation
      if (islIdx === 4 && hash2(seed, 3.1) > 0.16) continue;

      const ab = this.airbases[islIdx];
      const rx = (hash2(seed, 11.7) * 2 - 1) * ab.islandRadius * 0.82;
      const rz = (hash2(seed, 23.3) * 2 - 1) * ab.islandRadius * 0.82;
      const wx = ab.centerX + rx;
      const wz = ab.centerZ + rz;

      const { localX, localZ } = this.worldToRunwayLocal(wx, wz, ab);
      if (
        Math.abs(localX) < ab.runwayWidth * 4.5 &&
        Math.abs(localZ) < ab.runwayLength * 0.82
      ) {
        continue;
      }

      const h = this.getTerrainHeight(wx, wz);
      const maxTreeAlt = islIdx === 2 ? 165 : islIdx === 1 ? 580 : 650;
      if (h < 9 || h > maxTreeAlt) continue;

      const scale = 0.85 + hash2(seed, 41.9) * 1.05;
      dummy.position.set(wx, h - 0.3, wz);
      dummy.rotation.set(0, hash2(seed, 59.1) * Math.PI * 2, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();

      this.treeTrunksMesh.setMatrixAt(placed, dummy.matrix);

      const usePine = islIdx === 1 || islIdx === 2 || (islIdx === 3 && hash2(seed, 7.7) > 0.5);
      if (usePine) {
        col.setHSL(0.34 + hash2(seed, 9.2) * 0.04, 0.42, islIdx === 2 ? 0.24 : 0.2);
        this.pineCanopyMesh.setMatrixAt(placed, dummy.matrix);
        this.pineCanopyMesh.setColorAt(placed, col);
        this.lushCanopyMesh.setMatrixAt(placed, zeroDummy.matrix);
      } else {
        col.setHSL(0.28 + hash2(seed, 8.4) * 0.07, 0.58, 0.26 + hash2(seed, 4.4) * 0.08);
        this.lushCanopyMesh.setMatrixAt(placed, dummy.matrix);
        this.lushCanopyMesh.setColorAt(placed, col);
        this.pineCanopyMesh.setMatrixAt(placed, zeroDummy.matrix);
      }
      placed++;
    }

    this.treeTrunksMesh.count = placed;
    this.pineCanopyMesh.count = placed;
    this.lushCanopyMesh.count = placed;
    this.treeTrunksMesh.instanceMatrix.needsUpdate = true;
    this.pineCanopyMesh.instanceMatrix.needsUpdate = true;
    this.lushCanopyMesh.instanceMatrix.needsUpdate = true;
    if (this.pineCanopyMesh.instanceColor) this.pineCanopyMesh.instanceColor.needsUpdate = true;
    if (this.lushCanopyMesh.instanceColor) this.lushCanopyMesh.instanceColor.needsUpdate = true;

    this.sceneryGroup.add(this.treeTrunksMesh, this.pineCanopyMesh, this.lushCanopyMesh);

    // Coastal towns & island settlements
    const maxBld = this.currentQuality.buildingCount;
    const bldGeo = new THREE.BoxGeometry(14, 11, 14);
    bldGeo.translate(0, 5.5, 0);
    this.buildingsMesh = new THREE.InstancedMesh(bldGeo, this.settlementWallMat, maxBld);

    let bPlaced = 0;
    for (let att = 0; att < maxBld * 6 && bPlaced < maxBld; att++) {
      const s = 9000 + att;
      const islIdx = att % 6;
      const ab = this.airbases[islIdx];
      const clusterAngle = (att % 5) * 1.25 + islIdx;
      const clusterDist = ab.islandRadius * (0.34 + (att % 3) * 0.14);
      const wx =
        ab.centerX +
        Math.cos(clusterAngle) * clusterDist +
        (hash2(s, 2.2) - 0.5) * 520;
      const wz =
        ab.centerZ +
        Math.sin(clusterAngle) * clusterDist +
        (hash2(s, 5.5) - 0.5) * 520;

      const { localX, localZ } = this.worldToRunwayLocal(wx, wz, ab);
      if (
        Math.abs(localX) < ab.runwayWidth * 5.2 &&
        Math.abs(localZ) < ab.runwayLength * 0.9
      ) {
        continue;
      }

      const h = this.getTerrainHeight(wx, wz);
      if (h < 7 || h > 115) continue;

      const sx = 0.75 + hash2(s, 14.1) * 0.9;
      const sy = 0.7 + hash2(s, 19.8) * (islIdx === 0 || islIdx === 1 ? 2.1 : 1.1);
      const sz = 0.75 + hash2(s, 27.4) * 0.9;
      dummy.position.set(wx, h - 0.4, wz);
      dummy.rotation.set(0, hash2(s, 31.2) * Math.PI, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      this.buildingsMesh.setMatrixAt(bPlaced, dummy.matrix);

      if (islIdx === 3) col.setHex(0xf8fafc); // Santorini crisp whitewash
      else if (islIdx === 4) col.setHex(0xd9a87e); // Desert sandstone mudbrick
      else if (islIdx === 2) col.setHex(0xc85a48); // Norwegian rorbuer red cabins
      else col.setHex(0xdbe3ec);
      this.buildingsMesh.setColorAt(bPlaced, col);
      bPlaced++;
    }

    this.buildingsMesh.count = bPlaced;
    this.buildingsMesh.instanceMatrix.needsUpdate = true;
    if (this.buildingsMesh.instanceColor) this.buildingsMesh.instanceColor.needsUpdate = true;
    this.sceneryGroup.add(this.buildingsMesh);
  }

  public applyPreset(preset: AtmospherePreset, sunDirection: THREE.Vector3): void {
    this.shaderUniforms.uNightLights.value = preset.nightLights;
    this.shaderUniforms.uShadowTint.value.copy(preset.cloudShadowColor);
    this.settlementWallMat.emissiveIntensity = preset.nightLights * 0.85;

    this.waterMat.uniforms.uSunDir.value.copy(sunDirection);
    this.waterMat.uniforms.uSunColor.value.copy(preset.sunColor);
    this.waterMat.uniforms.uSkyHorizon.value.copy(preset.skyHorizon);
    this.waterMat.uniforms.uSkyZenith.value.copy(preset.skyZenith);
    this.waterMat.uniforms.uFogColor.value.copy(preset.fogColor);
    this.waterMat.uniforms.uFogDensity.value = preset.fogDensity;
  }

  public applyGraphicsQuality(quality: GraphicsConfig): void {
    const segChanged = this.currentQuality.islandMeshSegments !== quality.islandMeshSegments;
    const treeChanged = this.currentQuality.treeCount !== quality.treeCount;
    this.currentQuality = quality;
    if (segChanged || treeChanged) {
      this.rebuildIslandsAndScenery();
    }
  }

  public update(elapsed: number, focusPos: THREE.Vector3): void {
    this.currentElapsed = elapsed;
    this.shaderUniforms.uTime.value = elapsed;

    // Snap ocean plane to large grid steps around camera so waves NEVER swim while horizon stays infinite
    const snap = 520;
    this.oceanMesh.position.x = Math.round(focusPos.x / snap) * snap;
    this.oceanMesh.position.z = Math.round(focusPos.z / snap) * snap;

    for (let i = 0; i < this.radarDishes.length; i++) {
      this.radarDishes[i].rotation.y = elapsed * 1.45 + i;
    }
    for (let i = 0; i < this.windsocks.length; i++) {
      this.windsocks[i].rotation.y = 0.35 + Math.sin(elapsed * 2.8 + i) * 0.16;
      this.windsocks[i].rotation.z = Math.sin(elapsed * 5.2 + i * 1.3) * 0.08;
    }
    let activeNear = 0;
    for (let i = 0; i < this.islandLods.length; i++) {
      if (this.islandLods[i].getCurrentLevel() <= 1) activeNear++;
    }
    this.activeChunkCount = Math.max(1, activeNear);
  }
}
