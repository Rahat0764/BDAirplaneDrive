import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false } });
try {
  const { InputManager } = await server.ssrLoadModule('/src/controls/InputManager.ts');
  globalThis.window = new EventTarget();
  const input = new InputManager(new EventTarget());
  input.touchStickX = 0.05;
  assert.equal(input.poll().roll, 0);
  input.touchStickX = 0.3;
  input.touchStickY = 0.4;
  const diagonal = input.poll();
  assert.ok(Math.abs(diagonal.roll / diagonal.pitch - 0.75) < 1e-6);
  assert.ok(diagonal.roll > 0 && diagonal.roll < 0.3);
  input.touchStickX = 1;
  input.touchStickY = 0;
  assert.equal(input.poll().roll, 1);
  input.touchStickX = 0;
  const press = code => window.dispatchEvent(Object.assign(new Event('keydown'), { code }));
  press('KeyA');
  assert.equal(input.poll().roll, -1);
  press('KeyX');
  assert.equal(input.poll().roll, -0.38);
  window.dispatchEvent(new Event('blur'));
  assert.equal(input.poll().roll, 0);
  console.log('Control checks passed');
} finally {
  await server.close();
}
