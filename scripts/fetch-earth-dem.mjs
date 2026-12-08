import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Fetches REAL Earth Digital Elevation Model (DEM) tiles from AWS Open Data Terrarium
 * (SRTM / ETOPO1 / GMTED real-world elevation dataset: heightM = R*256 + G + B/256 - 32768)
 * for 6 iconic real-world regions and packs a fast binary Float16/Uint16 heightmap atlas
 * (`public/data/earth_dem_v4.bin`) for zero-lag 60fps 3D terrain rendering & O(1) physics!
 */

const GRID_SIZE = 128; // 128x128 per island x 6 islands = 98,304 elevation samples (196.6 KB binary!)

const REGIONS = [
  {
    id: 'vgcb',
    name: "Cox's Bazar & Teknaf Coast (Bangladesh)",
    lat: 21.08,
    lon: 92.16,
    zoom: 10,
    spanDeg: 0.28,
    elevScale: 2.6, // Accentuate Teknaf coastal hills while preserving real ridge geometry
    maxPeakTarget: 460,
  },
  {
    id: 'rjfj',
    name: 'Mount Fuji & Suruga Sector (Japan)',
    lat: 35.3606,
    lon: 138.7274,
    zoom: 10,
    spanDeg: 0.34,
    elevScale: 0.62,
    maxPeakTarget: 2250,
  },
  {
    id: 'enlk',
    name: 'Lofoten Alpine Fjords (Norway)',
    lat: 68.18,
    lon: 13.75,
    zoom: 10,
    spanDeg: 0.34,
    elevScale: 1.45,
    maxPeakTarget: 1380,
  },
  {
    id: 'lgsr',
    name: 'Aegean White Mountains & Caldera (Greece)',
    lat: 35.29,
    lon: 24.08,
    zoom: 10,
    spanDeg: 0.32,
    elevScale: 0.72,
    maxPeakTarget: 1420,
  },
  {
    id: 'oysq',
    name: 'Haggier Red-Rock Escarpment (Socotra)',
    lat: 12.56,
    lon: 54.02,
    zoom: 10,
    spanDeg: 0.32,
    elevScale: 1.05,
    maxPeakTarget: 1320,
  },
  {
    id: 'phli',
    name: 'Kauai Na Pali Volcanic Ridges (Hawaii)',
    lat: 22.09,
    lon: -159.56,
    zoom: 10,
    spanDeg: 0.30,
    elevScale: 0.92,
    maxPeakTarget: 1360,
  },
];

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buf) {
  if (buf[0] !== 0x89 || buf[1] !== 0x50) {
    throw new Error('Invalid PNG header');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 2;
  const idatChunks = [];

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth} colorType=${colorType}`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const pixels = new Uint8Array(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    const prevStart = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const byte = raw[rowStart + x];
      const left = x >= bpp ? pixels[outStart + x - bpp] : 0;
      const up = y > 0 ? pixels[prevStart + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[prevStart + x - bpp] : 0;

      let val = byte;
      if (filter === 1) val = (byte + left) & 0xff;
      else if (filter === 2) val = (byte + up) & 0xff;
      else if (filter === 3) val = (byte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paethPredictor(left, up, upLeft)) & 0xff;
      pixels[outStart + x] = val;
    }
  }

  return { width, height, bpp, pixels };
}

function latLonToTileFloat(lat, lon, zoom) {
  const n = Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

const tileCache = new Map();

async function getTerrariumTile(z, tx, ty) {
  const key = `${z}/${tx}/${ty}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx}/${ty}.png`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed tile ${url}: ${res.status}`);
  const arr = Buffer.from(await res.arrayBuffer());
  const decoded = decodePng(arr);
  tileCache.set(key, decoded);
  return decoded;
}

async function sampleRealElevation(lat, lon, zoom) {
  const tf = latLonToTileFloat(lat, lon, zoom);
  const tx = Math.floor(tf.x);
  const ty = Math.floor(tf.y);
  const tile = await getTerrariumTile(zoom, tx, ty);
  const px = Math.min(tile.width - 1, Math.max(0, Math.floor((tf.x - tx) * tile.width)));
  const py = Math.min(tile.height - 1, Math.max(0, Math.floor((tf.y - ty) * tile.height)));
  const idx = (py * tile.width + px) * tile.bpp;
  const r = tile.pixels[idx];
  const g = tile.pixels[idx + 1];
  const b = tile.pixels[idx + 2];
  return r * 256 + g + b / 256 - 32768;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

async function main() {
  const outDir = path.resolve('public/data');
  fs.mkdirSync(outDir, { recursive: true });

  // Format: Header (16 bytes: magic "EDEM", version=4, count=6, gridSize=128)
  // Followed by 6 * 128 * 128 Int16 values (decimeters / 0.25m precision: heightMeters = int16 * 0.25)
  const totalSamples = REGIONS.length * GRID_SIZE * GRID_SIZE;
  const headerBytes = 16;
  const outBuf = Buffer.alloc(headerBytes + totalSamples * 2);
  outBuf.write('EDEM', 0, 4, 'ascii');
  outBuf.writeUInt32LE(4, 4);
  outBuf.writeUInt32LE(REGIONS.length, 8);
  outBuf.writeUInt32LE(GRID_SIZE, 12);

  let sampleOffset = headerBytes;

  for (const reg of REGIONS) {
    console.log(`Fetching real Earth SRTM/Terrarium DEM for ${reg.name} (${reg.lat}, ${reg.lon})...`);
    const rawGrid = new Float32Array(GRID_SIZE * GRID_SIZE);

    // Pre-warm needed tiles
    const minTile = latLonToTileFloat(reg.lat + reg.spanDeg * 0.5, reg.lon - reg.spanDeg * 0.5, reg.zoom);
    const maxTile = latLonToTileFloat(reg.lat - reg.spanDeg * 0.5, reg.lon + reg.spanDeg * 0.5, reg.zoom);
    for (let tx = Math.floor(minTile.x); tx <= Math.floor(maxTile.x); tx++) {
      for (let ty = Math.floor(minTile.y); ty <= Math.floor(maxTile.y); ty++) {
        await getTerrariumTile(reg.zoom, tx, ty);
      }
    }

    let maxElev = -99999;
    let minElev = 99999;
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      const v = gz / (GRID_SIZE - 1);
      const lat = reg.lat + (0.5 - v) * reg.spanDeg;
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const u = gx / (GRID_SIZE - 1);
        const lon = reg.lon + (u - 0.5) * reg.spanDeg;
        const elev = await sampleRealElevation(lat, lon, reg.zoom);
        rawGrid[gz * GRID_SIZE + gx] = elev;
        if (elev > maxElev) maxElev = elev;
        if (elev < minElev) minElev = elev;
      }
    }

    // Light 3x3 Gaussian-like smoothing pass to remove 8-bit quantization stair-stepping while keeping crisp real ridges
    const smoothed = new Float32Array(GRID_SIZE * GRID_SIZE);
    let peakAfterScale = 1;
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        let sum = 0;
        let wSum = 0;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = Math.min(GRID_SIZE - 1, Math.max(0, gz + dz));
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.min(GRID_SIZE - 1, Math.max(0, gx + dx));
            const w = dx === 0 && dz === 0 ? 4 : dx === 0 || dz === 0 ? 2 : 1;
            sum += rawGrid[nz * GRID_SIZE + nx] * w;
            wSum += w;
          }
        }
        let h = sum / wSum;
        // Preserve authentic land relief above sea level and softly taper outer edges into navigable ocean coastline!
        const nxNorm = (gx / (GRID_SIZE - 1)) * 2 - 1;
        const nzNorm = (gz / (GRID_SIZE - 1)) * 2 - 1;
        const radial = Math.hypot(nxNorm, nzNorm);
        const islandMask = 1.0 - smoothstep(0.66, 0.97, radial);

        // Shift base so coastal plains sit naturally above sea level inside the island mask
        const landBase = Math.max(-18, h);
        let shaped = (landBase > 0 ? Math.pow(landBase, 0.96) * reg.elevScale + 8.0 : landBase * 0.8);
        shaped = shaped * islandMask - (1.0 - islandMask) * 32.0;
        smoothed[gz * GRID_SIZE + gx] = shaped;
        if (shaped > peakAfterScale) peakAfterScale = shaped;
      }
    }

    const normScale = peakAfterScale > reg.maxPeakTarget ? reg.maxPeakTarget / peakAfterScale : 1.0;
    let finalMax = -9999;
    for (let i = 0; i < smoothed.length; i++) {
      const h = smoothed[i] > 0 ? smoothed[i] * normScale : smoothed[i];
      if (h > finalMax) finalMax = h;
      const quantized = Math.max(-32000, Math.min(32000, Math.round(h * 4)));
      outBuf.writeInt16LE(quantized, sampleOffset);
      sampleOffset += 2;
    }

    console.log(
      `  -> Raw SRTM [${minElev.toFixed(1)}m .. ${maxElev.toFixed(1)}m] | Shaped Island Peak: ${finalMax.toFixed(1)}m`
    );
  }

  const outPath = path.join(outDir, 'earth_dem_v4.bin');
  fs.writeFileSync(outPath, outBuf);
  console.log(`Saved ${outPath} (${(outBuf.length / 1024).toFixed(1)} KB, ${tileCache.size} real Earth DEM tiles decoded)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
