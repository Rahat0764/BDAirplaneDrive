// Background Web Worker for decoding procedural EDEM v4 DEM buffers
// (generated locally by scripts/fetch-earth-dem.mjs from seeded noise —
// NOT surveyed real-world elevation data) off the main thread so startup
// and progressive streaming stay stall-free.

self.onmessage = (ev: MessageEvent<{ buffer: ArrayBuffer }>) => {
  try {
    const buf = ev.data.buffer;
    if (!buf || buf.byteLength < 32) {
      self.postMessage({ ok: false });
      return;
    }
    const dv = new DataView(buf);
    const magic =
      String.fromCharCode(dv.getUint8(0)) +
      String.fromCharCode(dv.getUint8(1)) +
      String.fromCharCode(dv.getUint8(2)) +
      String.fromCharCode(dv.getUint8(3));
    if (magic !== 'EDEM') {
      self.postMessage({ ok: false });
      return;
    }

    const count = dv.getUint32(8, true);
    const gridSize = dv.getUint32(12, true);
    const grids: Float32Array[] = [];
    const transferList: ArrayBuffer[] = [];

    let byteOffset = 16;
    for (let i = 0; i < count; i++) {
      const grid = new Float32Array(gridSize * gridSize);
      for (let k = 0; k < grid.length; k++) {
        grid[k] = dv.getInt16(byteOffset, true) * 0.25;
        byteOffset += 2;
      }
      grids.push(grid);
      transferList.push(grid.buffer);
    }

    (self as unknown as Worker).postMessage({ ok: true, gridSize, grids }, transferList);
  } catch {
    self.postMessage({ ok: false });
  }
};
