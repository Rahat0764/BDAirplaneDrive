import { build } from 'vite';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import config from '../vite.config.mjs';
import { deflateSync } from 'node:zlib';
await build({
  ...config,
  configFile: false,
  build: {
    ...config.build,
    rollupOptions: { input: ['index.html', 'classic.html'], ...config.build.rollupOptions },
  },
});
const pack = await build({
  ...config,
  configFile: false,
  build: {
    write: false,
    lib: { entry: 'src/tide/main.ts', formats: ['iife'], name: 'Tidewing' },
    target: 'es2020',
    minify: 'esbuild',
  },
});
const html = await readFile('index.html', 'utf8');
const standalone = html
  .replace('<link rel="manifest" href="/manifest.json">', '')
  .replace(
    '<script type="module" src="/src/tide/main.ts"></script>',
    () => '<script>' + (pack[0] ?? pack).output[0].code.replaceAll('</script', '<\\/script') + '</script>',
  );
await writeFile('dist/Tidewing.html', standalone);
const assets = (await readdir('dist/assets')).map((name) => '/assets/' + name);
const version = createHash('sha256')
  .update(standalone + assets.join())
  .digest('hex')
  .slice(0, 14);
const worker = await readFile('public/sw.js', 'utf8');
await writeFile(
  'dist/sw.js',
  worker.replace('VERSION_ID', version).replace('/*ASSETS*/', JSON.stringify(assets).slice(1, -1)),
);
// Rasterize the angular wing insignia directly, without platform-specific tooling.
function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type), data]);
  let crc = -1;
  for (const v of payload) {
    crc ^= v;
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const out = Buffer.alloc(payload.length + 8);
  out.writeUInt32BE(data.length);
  payload.copy(out, 4);
  out.writeUInt32BE(~crc >>> 0, out.length - 4);
  return out;
}
for (const n of [192, 512]) {
  const hdr = Buffer.alloc(13);
  hdr.writeUInt32BE(n);
  hdr.writeUInt32BE(n, 4);
  hdr[8] = 8;
  hdr[9] = 2;
  const rgb = Buffer.alloc(n * (1 + 3 * n));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = Math.abs(x / n - 0.5),
        b = y / n;
      const lit = (b > 0.31 && b < 0.8 - 1.26 * a && b > 0.51 - 2 * a) || (b > 0.2 && b < 0.42 - 2 * a);
      rgb.writeUIntBE(lit ? 0xffca57 : 0x102338, y * (1 + 3 * n) + 1 + x * 3, 3);
    }
  await writeFile(
    'dist/' + n + '.png',
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', hdr),
      chunk('IDAT', deflateSync(rgb)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}
