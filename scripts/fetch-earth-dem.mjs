import fs from 'node:fs';
import path from 'node:path';

/**
 * PROCEDURAL island elevation generator for BDAirplaneDrive ("Dream Flight").
 *
 * This script generates `public/data/earth_dem_v4.bin` ENTIRELY LOCALLY from a
 * deterministic seeded noise model. It performs NO network access, downloads NO
 * tiles, and calls NO external API.
 *
 * The six islands are PROCEDURAL TERRAIN INSPIRED BY real-world places — they are
 * NOT surveyed SRTM / Terrarium / ETOPO elevation data and must never be described
 * as real-world measurements. Coordinates, place names and ICAO codes are flavour
 * labels for the fictional theatre, not surveyed geography.
 *
 * Determinism: a fixed master seed (20261208) drives every noise field, so
 * re-running this script regenerates byte-identical output.
 *
 * Output format (unchanged "EDEM v4", so TerrainSystem loads it as before):
 *   Header (16 bytes): magic "EDEM", version=4 (u32 LE), regionCount=6 (u32 LE),
 *                      gridSize=128 (u32 LE)
 *   Body: 6 x 128 x 128 Int16 LE values; heightMeters = int16 * 0.25
 *   Total: 16 + 6 * 128 * 128 * 2 = 196,624 bytes.
 *
 * Usage: `npm run fetch-dem` (script name kept for compatibility; it now
 * generates data locally instead of fetching anything).
 */

const GRID_SIZE = 128;
const MASTER_SEED = 20261208;

// ---------------------------------------------------------------------------
// Deterministic seeded noise (self-contained; mirrors src/utils/noise.ts)
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2i(ix, iz, seed) {
  let h =
    Math.imul(ix, 374761393) ^
    Math.imul(iz, 668265263) ^
    Math.imul(seed, 974634211);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(y);
  const fx = x - ix;
  const fz = y - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2i(ix, iz, seed);
  const b = hash2i(ix + 1, iz, seed);
  const c = hash2i(ix, iz + 1, seed);
  const d = hash2i(ix + 1, iz + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1; // [-1, 1]
}

function fbm(x, y, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 101);
    norm += amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum / norm; // ~[-1, 1]
}

function ridged(x, y, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let prev = 1.0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(valueNoise(x * freq, y * freq, seed + i * 131));
    n = n * n;
    sum += n * amp * prev;
    prev = clamp(n * 1.6, 0.25, 1.2);
    freq *= 2.12;
    amp *= 0.48;
  }
  return sum; // ~[0, 1]
}

function terrace(v, steps) {
  const s = v * steps;
  const base = Math.floor(s);
  const frac = s - base;
  return (base + smoothstep(0.72, 1.0, frac)) / steps;
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

// ---------------------------------------------------------------------------
// Island definitions.
//
// ids / order / demIndex MUST stay in sync with TerrainSystem.ISLAND_AIRBASES.
// Airbase geometry below mirrors that table so runway plateaus are baked into
// the DEM itself (TerrainSystem.getTerrainHeight also flattens runways at
// runtime, so this is a second safety net, not the only one).
// ---------------------------------------------------------------------------

const ISLANDS = [
  {
    id: 'vgcb',
    name: 'River Delta — inspired by Cox\'s Bazar, Bangladesh',
    seed: 11,
    centerX: 0,
    centerZ: 0,
    radius: 5200,
    runway: { x: -420, z: 980, headingDeg: 0, length: 1420, width: 42, elevation: 26.0 },
    shape: (nx, nz, s) => {
      // Flat green delta plain with braided river channels and low edge hills.
      const r = Math.hypot(nx, nz);
      let h = 7 + fbm(nx * 3.1 + s, nz * 3.1, 4, s) * 9 + fbm(nx * 9.0, nz * 9.0, 3, s + 5) * 3.5;
      h += ridged(nx * 1.8 + 7.3, nz * 1.8, 3, s + 9) * 72 * smoothstep(0.42, 0.8, r);
      // Three braided rivers running north-south, carved to just below sea level.
      for (let k = 0; k < 3; k++) {
        const cx =
          -0.55 + k * 0.52 + 0.18 * Math.sin(nz * 3.1 + k * 2.4) + 0.1 * Math.sin(nz * 7.3 + k * 1.7);
        const carve = 1 - smoothstep(0.0, 0.055, Math.abs(nx - cx));
        h = lerp(h, -1.5, carve * 0.92);
      }
      return h;
    },
  },
  {
    id: 'rjfj',
    name: 'Alpine Volcano — inspired by Mount Fuji, Japan',
    seed: 23,
    centerX: 12200,
    centerZ: -10800,
    radius: 5600,
    runway: { x: 11900, z: -7600, headingDeg: 90, length: 1360, width: 40, elevation: 38.0 },
    shape: (nx, nz, s) => {
      // High jagged volcanic cone with ridged flanks and carved valleys.
      // Peak ~2050 m (the test suite requires this grid's peak > 1400 m).
      const d = Math.hypot(nx * 1.05, (nz + 0.08) * 1.05);
      const cone = Math.pow(Math.max(0, 1 - d * 1.28), 1.7) * 2050;
      let h = cone;
      h += ridged(nx * 2.6 + 3.1, nz * 2.6, 4, s) * 380 * smoothstep(0.1, 0.45, d);
      h += fbm(nx * 5.0, nz * 5.0, 4, s + 3) * 90;
      h -= smoothstep(0.6, 0.85, fbm(nx * 2.2 + 9.0, nz * 2.2, 3, s + 7)) * 260 * smoothstep(0.25, 0.6, d);
      return h;
    },
  },
  {
    id: 'enlk',
    name: 'Fjord Coast — inspired by Lofoten, Norway',
    seed: 37,
    centerX: -11600,
    centerZ: -12400,
    radius: 5200,
    runway: { x: -11150, z: -9850, headingDeg: 330, length: 1280, width: 38, elevation: 22.0 },
    shape: (nx, nz, s) => {
      // Steep ridged mountains cut by deep narrow fjord inlets open to the sea.
      let h =
        ridged(nx * 2.2 + 11.0, nz * 2.2, 5, s) * 1250 +
        fbm(nx * 4.0, nz * 4.0, 4, s + 4) * 140;
      const fjords = [
        [-1.05, -0.35, 0.15, -0.1, 0.075],
        [0.95, 0.55, -0.1, 0.25, 0.065],
        [-0.2, 1.05, -0.05, 0.0, 0.085],
      ];
      for (const [ax, az, bx, bz, halfW] of fjords) {
        const d = distToSegment(nx, nz, ax, az, bx, bz);
        const carve = 1 - smoothstep(halfW * 0.35, halfW, d);
        h = lerp(h, -26, carve);
      }
      return h;
    },
  },
  {
    id: 'lgsr',
    name: 'Caldera Island — inspired by the Aegean, Greece',
    seed: 51,
    centerX: -13200,
    centerZ: 3400,
    radius: 5000,
    runway: { x: -12750, z: 5650, headingDeg: 340, length: 1280, width: 38, elevation: 40.0 },
    shape: (nx, nz, s) => {
      // Volcanic ring ridge around a sunken caldera bowl with a low crater floor.
      const d = Math.hypot(nx, nz);
      const ring = Math.exp(-((d - 0.52) * (d - 0.52)) / 0.03) * 620;
      let h = ring + ridged(nx * 2.4 + 17.0, nz * 2.4, 4, s) * 200 + fbm(nx * 4.5, nz * 4.5, 3, s + 6) * 55;
      h = lerp(h, 55, smoothstep(0.42, 0.18, d));
      h = lerp(h, 18, smoothstep(0.22, 0.05, d) * 0.8);
      return h;
    },
  },
  {
    id: 'oysq',
    name: 'Red Desert — inspired by Socotra / Arabian Sea',
    seed: 67,
    centerX: 13400,
    centerZ: 4600,
    radius: 5200,
    runway: { x: 12450, z: 7050, headingDeg: 45, length: 1360, width: 40, elevation: 34.0 },
    shape: (nx, nz, s) => {
      // Rolling dunes, flat-topped terraced mesas and dry wadi channels.
      let h = 34 + fbm(nx * 2.0 + 5.0, nz * 2.0, 3, s) * 55 + fbm(nx * 6.5, nz * 6.5, 3, s + 2) * 18;
      const mesaWeight = smoothstep(-0.2, 0.55, nx * 0.7 + nz * 0.3);
      h += terrace(ridged(nx * 1.6 + 13.0, nz * 1.6, 3, s + 8), 4) * 620 * mesaWeight;
      // Two dry wadis (carved, but staying above sea level).
      for (let k = 0; k < 2; k++) {
        const cx = -0.35 + k * 0.7 + 0.22 * Math.sin(nz * 2.6 + k * 3.1);
        const carve = 1 - smoothstep(0.0, 0.07, Math.abs(nx - cx));
        h -= carve * 30;
      }
      return h;
    },
  },
  {
    id: 'phli',
    name: 'Tropical Volcano — inspired by Kauai, Hawaii',
    seed: 83,
    centerX: -600,
    centerZ: 13800,
    radius: 5100,
    runway: { x: -650, z: 11250, headingDeg: 0, length: 1320, width: 38, elevation: 24.0 },
    shape: (nx, nz, s) => {
      // Lush volcanic cone with fluted ridges; lagoon shallows are handled by
      // the ocean-floor term below (shallow shelf instead of a -32 m drop-off).
      const d = Math.hypot(nx * 1.1, nz * 1.1);
      let h = Math.pow(Math.max(0, 1 - d * 1.25), 1.6) * 1150;
      h += ridged(nx * 3.2 + 21.0, nz * 3.2, 4, s) * 260 * smoothstep(0.05, 0.4, d);
      h += fbm(nx * 5.5, nz * 5.5, 3, s + 4) * 60;
      return h;
    },
    lagoon: true,
  },
];

// Runway plateau weight, mirroring TerrainSystem.getTerrainHeight() exactly:
// localX = lateral offset, localZ = longitudinal offset in the runway frame.
function runwayFlattenWeight(nx, nz, isl) {
  const wx = isl.centerX + nx * isl.radius;
  const wz = isl.centerZ + nz * isl.radius;
  const rw = isl.runway;
  const dx = wx - rw.x;
  const dz = wz - rw.z;
  const rad = (rw.headingDeg * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  const localX = dx * cosH + dz * sinH;
  const localZ = dx * sinH - dz * cosH;
  const absLX = Math.abs(localX - rw.width * 0.55);
  const absLZ = Math.abs(localZ);
  const flatX = 1 - smoothstep(rw.width * 2.3, rw.width * 6.8, absLX);
  const flatZ = 1 - smoothstep(rw.length * 0.56, rw.length * 0.92, absLZ);
  return flatX * flatZ;
}

// Bilinear sample of a finished grid (used for the runway-site sanity check).
function sampleGrid(grid, u, v) {
  const N = GRID_SIZE;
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
  return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
}

function main() {
  // Touch the PRNG so the master seed is visibly part of the pipeline.
  const rng = mulberry32(MASTER_SEED);
  const masterJitter = rng();
  console.log(
    `Generating procedural EDEM v4 DEM (seed ${MASTER_SEED}, jitter ${masterJitter.toFixed(6)}) — no network, no downloads.`
  );

  const outDir = path.resolve('public/data');
  fs.mkdirSync(outDir, { recursive: true });

  const totalSamples = ISLANDS.length * GRID_SIZE * GRID_SIZE;
  const headerBytes = 16;
  const outBuf = Buffer.alloc(headerBytes + totalSamples * 2);
  outBuf.write('EDEM', 0, 4, 'ascii');
  outBuf.writeUInt32LE(4, 4);
  outBuf.writeUInt32LE(ISLANDS.length, 8);
  outBuf.writeUInt32LE(GRID_SIZE, 12);

  let sampleOffset = headerBytes;
  const grids = [];

  for (const isl of ISLANDS) {
    const grid = new Float32Array(GRID_SIZE * GRID_SIZE);
    let minH = Infinity;
    let maxH = -Infinity;
    let landSamples = 0;

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      const nz = (gz / (GRID_SIZE - 1)) * 2 - 1;
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const nx = (gx / (GRID_SIZE - 1)) * 2 - 1;
        const r = Math.hypot(nx, nz);
        const mask = 1 - smoothstep(0.66, 0.97, r);

        // Ocean floor: -32 m everywhere, except a shallow -5 m lagoon shelf
        // ringing the tropical island (phli) so its coast reads as lagoon.
        let oceanFloor = -32;
        if (isl.lagoon) {
          oceanFloor = -32 + 27 * smoothstep(0.98, 0.78, r);
        }

        let h = isl.shape(nx, nz, isl.seed) * mask + oceanFloor * (1 - mask);

        // Bake the runway plateau into the DEM itself.
        const fw = runwayFlattenWeight(nx, nz, isl);
        if (fw > 0.001) {
          h = lerp(h, isl.runway.elevation, fw);
        }

        h = clamp(h, -32, 3200);
        grid[gz * GRID_SIZE + gx] = h;
        if (h > maxH) maxH = h;
        if (h < minH) minH = h;
        if (h > 0.5) landSamples++;
      }
    }

    // Runway-site sanity check: bilinear sample at the runway centre must be
    // at the runway elevation (the plateau above guarantees this).
    const rwU = (isl.runway.x - isl.centerX) / (isl.radius * 2) + 0.5;
    const rwV = (isl.runway.z - isl.centerZ) / (isl.radius * 2) + 0.5;
    const rwH = sampleGrid(grid, rwU, rwV);
    const rwOk = Math.abs(rwH - isl.runway.elevation) < 1.0;

    for (let i = 0; i < grid.length; i++) {
      const quantized = Math.max(-32000, Math.min(32000, Math.round(grid[i] * 4)));
      outBuf.writeInt16LE(quantized, sampleOffset);
      sampleOffset += 2;
    }
    grids.push(grid);

    console.log(
      `  ${isl.id} ${isl.name}\n` +
        `     range [${minH.toFixed(1)}m .. ${maxH.toFixed(1)}m] | land ${(100 * landSamples / grid.length).toFixed(1)}% | ` +
        `runway @ ${rwH.toFixed(1)}m (target ${isl.runway.elevation}m) ${rwOk ? 'OK' : 'MISMATCH'}`
    );
    if (!rwOk) {
      throw new Error(`Runway plateau check failed for ${isl.id}: got ${rwH}m`);
    }
  }

  const outPath = path.join(outDir, 'earth_dem_v4.bin');
  fs.writeFileSync(outPath, outBuf);
  console.log(
    `Saved ${outPath} (${(outBuf.length / 1024).toFixed(1)} KB, ${ISLANDS.length} procedural islands, EDEM v4)`
  );
}

main();
