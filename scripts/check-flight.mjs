import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { Flight, gates, clamp, bearing } = await server.ssrLoadModule('/src/tide/flight.ts');
  const step = (f, bank = 0, pitch = 0) => f.step(1 / 120, bank, pitch, 0, false, false, () => 4);
  const straight = new Flight('tour');
  for (let i = 0; i < 3600; i++) step(straight);
  assert(Math.abs(straight.y - 205) < 3);
  const turn = new Flight('tour');
  for (let i = 0; i < 400; i++) step(turn, 0.55);
  assert(turn.heading > 0.2 && turn.bank > 0.5);
  for (let i = 0; i < 240; i++) step(turn);
  assert(Math.abs(turn.bank) < 0.01);
  const takeoff = new Flight('runway');
  takeoff.power = 1;
  for (let i = 0; i < 2400; i++) step(takeoff, 0, takeoff.speed > 30 ? 0.31 : 0);
  assert(!takeoff.ground && takeoff.y > 20);
  const land = new Flight('approach');
  while (land.time < 80 && !land.result) {
    if (land.z < 2400) land.power = 0.12;
    step(land, 0, land.z < 2390 && land.y > 7 ? -0.095 : 0);
  }
  assert.equal(land.result, 'Silky touchdown');
  const miss = new Flight('race');
  miss.x = 60;
  for (let i = 0; i < 1400; i++) step(miss);
  assert.equal(miss.gate, 0);
  for (const power of [0.27, 0.4, 0.55, 0.66]) {
    const f = new Flight('race');
    f.power = power;
    while (f.time < 180 && !f.result) {
      const [x, y, z] = gates[f.gate],
        angle = bearing(Math.atan2(x - f.x, f.z - z) - f.heading);
      const target = Math.atan(
        (2 * f.speed * f.speed * Math.sin(angle)) / (9.81 * Math.max(190, Math.hypot(x - f.x, z - f.z))),
      );
      step(f, clamp(target / 1.13), clamp((y - f.y) * 0.015));
    }
    assert.equal(f.result, 'Circuit complete');
  }
  console.log('Flight checks passed');
} finally {
  await server.close();
}
