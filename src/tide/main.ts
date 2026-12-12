/// <reference types="vite/client" />
import * as T from 'three';
import { Flight, Mode, clamp, rad, ease, gates, bearing } from './flight';
import { world, land } from './world';
import { plane } from './plane';
const $ = (id: string) => document.getElementById(id)!;
const val = (id: string) => ($(id) as HTMLInputElement).value;
const checked = (id: string) => ($(id) as HTMLInputElement).checked;
const mobile = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
const local = location.protocol === 'file:';
const canvas = $('view') as HTMLCanvasElement;
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(56, 1, 0.18, 16000);
const drawWorld = world(scene),
  model = plane();
const cockpit = new T.Group();
camera.add(cockpit);
scene.add(camera);
const arch = new T.Mesh(
  new T.TorusGeometry(0.49, 0.013, 10, 44, Math.PI),
  new T.MeshBasicMaterial({ color: 0x233242 }),
);
arch.position.set(0, -0.185, -0.72);
arch.scale.y = 0.91;
cockpit.add(arch);
const dash = new T.Mesh(new T.BoxGeometry(1.5, 0.35, 0.08), new T.MeshBasicMaterial({ color: 0x132232 }));
dash.position.set(0, -0.412, -0.81);
cockpit.add(dash);
const display = document.createElement('canvas');
display.width = 640;
display.height = 128;
const instrument = new T.CanvasTexture(display);
instrument.colorSpace = T.SRGBColorSpace;
const screenPanel = new T.Mesh(
  new T.PlaneGeometry(0.59, 0.118),
  new T.MeshBasicMaterial({ map: instrument }),
);
screenPanel.position.set(0, -0.307, -0.76);
cockpit.add(screenPanel);
function instruments() {
  const c = display.getContext('2d')!;
  c.fillStyle = '#081320';
  c.fillRect(0, 0, 640, 128);
  c.save();
  c.beginPath();
  c.rect(225, 4, 190, 120);
  c.clip();
  c.translate(320, 64);
  c.rotate(-f.bank);
  c.translate(0, f.pitch * 174);
  c.fillStyle = '#427fab';
  c.fillRect(-260, -360, 520, 360);
  c.fillStyle = '#946238';
  c.fillRect(-260, 0, 520, 360);
  c.fillStyle = 'white';
  c.fillRect(-180, -1, 360, 2);
  for (let i = -6; i <= 6; i++) c.fillRect(-18, i * 18, 36, 2);
  c.restore();
  c.fillStyle = '#ffd16a';
  c.fillRect(267, 64, 36, 5);
  c.fillRect(337, 64, 36, 5);
  c.fillStyle = '#79f5dc';
  c.font = 'bold 32px monospace';
  c.fillText(Math.round(f.speed * 1.944) + ' KT', 18, 53);
  c.fillText(Math.round(f.y * 3.281) + ' FT', 436, 53);
  c.font = '22px monospace';
  c.fillStyle = '#e2eced';
  c.fillText('LOAD ' + f.load.toFixed(1) + ' G', 18, 96);
  c.fillText((f.speed * Math.sin(f.path)).toFixed(1) + ' M/S', 436, 96);
  instrument.needsUpdate = true;
}
scene.add(model.root);
model.root.traverse((o) => {
  if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true;
});
renderer.shadowMap.type = T.PCFSoftShadowMap;
let f = new Flight('cloud'),
  playing = false,
  view = 0,
  orbit = 0,
  look = 0,
  elapsed = 0,
  adaptive = mobile ? 1.25 : 1.5,
  frames = 0,
  sample = 0,
  fps = 0;
const read = (key: string) => {
  try {
    return localStorage.getItem('tw-' + key);
  } catch {
    return null;
  }
};
const save = (key: string, v: string) => {
  try {
    localStorage.setItem('tw-' + key, v);
  } catch {}
};
const prefs = document.querySelectorAll<HTMLInputElement>('#settings input,#settings select');
prefs.forEach((el) => {
  const prev = read(el.id);
  if (prev !== null) {
    if (el.type === 'checkbox') el.checked = prev === 'true';
    else el.value = prev;
  }
});
function resize() {
  const w = innerWidth,
    h = innerHeight,
    d = devicePixelRatio || 1;
  const factor =
    val('res') === 'Adaptive'
      ? Math.min(d, adaptive)
      : val('res') === 'Native'
        ? d
        : val('res') === 'Ultra'
          ? Math.max(2, d)
          : 0.86;
  renderer.setPixelRatio(
    Math.min(
      factor,
      Math.sqrt((val('res') === 'Ultra' ? 12000000 : 8000000) / (w * h)),
      renderer.capabilities.maxTextureSize / Math.max(w, h),
    ),
  );
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = +val('shadows') > 0;
  model.red.color.set(val('paint'));
}
window.addEventListener('resize', resize);
resize();
let tiltX = 0,
  tiltY = 0,
  center: number[] | undefined,
  tilting = false;
function motion(e: DeviceOrientationEvent) {
  if (e.beta == null || e.gamma == null) return;
  const a = (screen.orientation?.angle ?? 0) * rad;
  const x = e.gamma * Math.cos(a) + e.beta * Math.sin(a),
    y = e.beta * Math.cos(a) - e.gamma * Math.sin(a);
  if (!center || center[2] !== a) center = [x, y, a];
  tiltX = clamp(bearing((x - center[0]) * rad) / (28 * rad));
  tiltY = clamp(bearing((y - center[1]) * rad) / (25 * rad));
  tilting = true;
}
$('apply').onclick = async () => {
  prefs.forEach((el) => save(el.id, el.type === 'checkbox' ? String(el.checked) : el.value));
  resize();
  center = undefined;
  tilting = false;
  window.removeEventListener('deviceorientation', motion);
  if (val('steer') === 'Tilt') {
    try {
      const sensor = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<string>;
      };
      if (sensor.requestPermission && (await sensor.requestPermission()) !== 'granted') throw Error();
      window.addEventListener('deviceorientation', motion);
    } catch {
      tilting = false;
    }
  }
  $('settings').hidden = true;
};
$('tune').onclick = $('adjust').onclick = () => {
  $('settings').hidden = false;
};
$('mode').onchange = () => {
  const best = read('best');
  $('desc').textContent = {
    cloud: 'Fly above the forest canopy between tall banks of sunlit clouds.',
    tour: 'Start above the bay and explore the mountain passes at your own pace.',
    race:
      'Fly through ten amber gates in order. ' +
      (best ? 'Best time ' + best + ' s.' : 'Beat the clock around the islands.'),
    runway: 'Apply full power. At 60 knots pull back gently to climb.',
    approach: 'Line up with the runway, reduce power and raise the nose just before touchdown.',
  }[val('mode') as Mode];
};
const keys = new Set<string>();
let stickX = 0,
  stickY = 0,
  braking = false,
  padCam = false,
  padPause = false;
const active = new Map<string, number>();
function drag(id: string, move: (e: PointerEvent) => void, release: () => void) {
  const el = $(id);
  el.onpointerdown = (e) => {
    if (!playing || active.has(id)) return;
    active.set(id, e.pointerId);
    el.setPointerCapture(e.pointerId);
    move(e);
  };
  el.onpointermove = (e) => {
    if (active.get(id) === e.pointerId) move(e);
  };
  el.onlostpointercapture =
    el.onpointerup =
    el.onpointercancel =
      (e) => {
        if (active.get(id) === e.pointerId) {
          active.delete(id);
          release();
        }
      };
}
function neutral() {
  stickX = stickY = 0;
  $('knob').style.transform = '';
}
drag(
  'stick',
  (e) => {
    const r = $('stick').getBoundingClientRect(),
      x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    const radius = r.width * 0.34,
      d = Math.max(radius, Math.hypot(x, y));
    stickX = x / d;
    stickY = y / d;
    $('knob').style.transform = 'translate(' + stickX * radius + 'px,' + stickY * radius + 'px)';
  },
  neutral,
);
drag(
  'thr',
  (e) => {
    const r = $('thr').getBoundingClientRect();
    f.power = clamp((r.bottom - e.clientY) / r.height, 0, 1);
  },
  () => {},
);
drag(
  'brake',
  () => {
    braking = true;
  },
  () => {
    braking = false;
  },
);
let x0 = 0,
  y0 = 0;
drag(
  'view',
  (e) => {
    if (e.type === 'pointerdown') {
      x0 = e.clientX;
      y0 = e.clientY;
    }
    orbit -= (e.clientX - x0) * 0.008;
    look = clamp(look + (e.clientY - y0) * 0.006, -0.3, 1.1);
    x0 = e.clientX;
    y0 = e.clientY;
  },
  () => {},
);
function clear() {
  keys.clear();
  active.clear();
  neutral();
  braking = false;
  look = orbit = 0;
}
function cycle() {
  view = (view + 1) % 3;
  orbit = look = 0;
  hudTime = 0;
}
$('cam').onclick = cycle;
$('flaps').onclick = () => {
  f.flap = 1 - f.flap;
};
let audio: AudioContext | undefined, engine: OscillatorNode, volume: GainNode;
function startAudio() {
  if (!checked('sound') || !window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    engine = audio.createOscillator();
    volume = audio.createGain();
    const filter = audio.createBiquadFilter();
    filter.frequency.value = 370;
    engine.type = 'sawtooth';
    engine.connect(filter).connect(volume).connect(audio.destination);
    volume.gain.value = 0;
    engine.start();
  }
  audio.resume().catch(() => {});
}
function pause() {
  if (!playing) return;
  clear();
  playing = false;
  $('hud').hidden = true;
  $('stop').hidden = false;
  $('reason').textContent = f.result || 'Flight paused';
  $('resume').hidden = !!f.result;
  if (f.result === 'Circuit complete' && f.time < Number(read('best') || Infinity))
    save('best', f.time.toFixed(2));
  $('stats').textContent =
    f.time.toFixed(2) +
    ' s  ·  ' +
    (f.mode === 'race'
      ? f.gate + ' / 10 gates'
      : f.sink
        ? f.sink.toFixed(2) + ' m/s sink'
        : Math.round(f.speed * 1.944) + ' kt');
  if (audio) volume.gain.setTargetAtTime(0, audio.currentTime, 0.05);
}
function fly(restart: boolean) {
  if (val('steer') === 'Tilt' && !tilting) {
    window.addEventListener('deviceorientation', motion);
    center = undefined;
  }
  if (restart) {
    acc = 0;
    frames = sample = 0;
    f = new Flight(val('mode') as Mode);
    view = 0;
  }
  startAudio();
  clear();
  playing = true;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  $('home').hidden = $('stop').hidden = true;
  $('hud').hidden = false;
  $('touch').hidden = !mobile;
  $('tip').hidden = mobile;
}
$('fly').onclick = $('again').onclick = () => fly(true);
$('resume').onclick = () => fly(false);
$('pause').onclick = pause;
$('exit').onclick = () => {
  $('stop').hidden = true;
  $('home').hidden = false;
  f = new Flight('cloud');
  view = 0;
  $('mode').dispatchEvent(new Event('change'));
};
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.onkeydown = (e) => {
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (!$('settings').hidden) $('apply').click();
    else if (playing) pause();
    else if (!$('stop').hidden && !f.result) fly(false);
    return;
  }
  if (!playing) return;
  if (e.code === 'Space') e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyC') cycle();
  if (e.code === 'KeyG') f.flap = 1 - f.flap;
};
window.onkeyup = (e) => keys.delete(e.code);
const key = (...k: string[]) => +k.some((s) => keys.has(s));
const curve = (a: number) => {
  const v = clamp((Math.abs(a) - 0.064) / 0.936, 0, 1);
  return Math.sign(a) * (0.58 * v + 0.42 * v * v * v);
};
let acc = 0;
function simulate(dt: number) {
  const pad = navigator.getGamepads?.()[0],
    buttons = pad?.buttons;
  if (buttons?.[3]?.pressed && !padCam) cycle();
  padCam = !!buttons?.[3]?.pressed;
  if (buttons?.[9]?.pressed && !padPause) {
    padPause = true;
    pause();
    return;
  }
  padPause = !!buttons?.[9]?.pressed;
  const useTilt = tilting && val('steer') === 'Tilt' && !active.has('stick');
  const gain = Number(val('gain')) / 100;
  const roll =
    key('KeyD', 'ArrowRight') -
    key('KeyA', 'ArrowLeft') +
    curve(useTilt ? tiltX : stickX) +
    curve(pad?.axes[0] || 0);
  const pull =
    key('KeyS', 'ArrowDown') -
    key('KeyW', 'ArrowUp') +
    curve(useTilt ? tiltY : stickY) +
    curve(pad?.axes[1] || 0);
  const rudder = key('KeyE') - key('KeyQ') + curve(pad?.axes[2] || 0);
  const power =
    key('KeyR', 'ShiftLeft') -
    key('KeyF', 'ControlLeft') +
    (buttons?.[7]?.value || 0) -
    (buttons?.[6]?.value || 0);
  const brake = braking || !!key('KeyB', 'Space') || !!buttons?.[0]?.pressed;
  acc += dt;
  while (acc >= 1 / 120) {
    f.power = clamp(f.power + power / 180, 0, 1);
    f.step(
      1 / 120,
      clamp(roll * gain),
      clamp(pull * gain) * (checked('invert') ? 1 : -1),
      rudder,
      brake,
      val('handling') === 'Manual',
      land,
    );
    acc -= 1 / 120;
  }
  if (f.result) {
    pause();
    return;
  }
  if (audio) {
    engine.frequency.setTargetAtTime(32 + f.rpm * 81, audio.currentTime, 0.07);
    volume.gain.setTargetAtTime(checked('sound') ? 0.038 + 0.047 * f.rpm : 0, audio.currentTime, 0.08);
  }
  if (!active.has('view')) {
    look = ease(look, 0, 5, dt);
    orbit = ease(orbit, 0, 5, dt);
  }
}
let hudTime = 0;
function hud() {
  if (view === 2) instruments();
  const pct = Math.round(f.power * 100) + '%';
  $('info').innerHTML = [
    ['KT', Math.round(f.speed * 1.944)],
    ['FT', Math.round(f.y * 3.281)],
    ['HDG', String(((Math.round(f.heading / rad) % 360) + 360) % 360).padStart(3, '0')],
    ['PWR', pct],
    ...(checked('fps') ? [['FPS', fps]] : []),
  ]
    .map(([a, b]) => '<div><span>' + a + '</span>' + b + '</div>')
    .join('');
  $('bar').style.height = $('pct').textContent = pct;
  $('flaps').classList.toggle('on', !!f.flap);
  $('brake').classList.toggle('on', braking);
  let msg = '';
  if (f.mode === 'race') {
    const [x, y, z] = gates[f.gate];
    const angle = bearing(Math.atan2(x - f.x, f.z - z) - f.heading) / rad;
    msg =
      f.gate +
      1 +
      '/10  ·  ' +
      f.time.toFixed(1) +
      ' s  ·  ' +
      (angle > 4 ? '→' : angle < -4 ? '←' : '↑') +
      ' ' +
      Math.round(Math.hypot(x - f.x, z - f.z)) +
      ' m  ·  ' +
      (Math.abs(y - f.y) < 5
        ? 'Level'
        : (y > f.y ? 'Climb ' : 'Descend ') + Math.round(Math.abs(y - f.y)) + ' m');
  } else if (f.ground) msg = f.speed > 30 ? 'Pull back gently' : 'Throttle up · Rotate at 60 kt';
  else if (f.mode === 'approach')
    msg =
      (f.z < 2410 ? 'Ease forward, then flare · ' : 'Final · ') +
      Math.round(f.y - 5) +
      ' m above strip  ·  ' +
      (Math.sin(f.path) * f.speed).toFixed(1) +
      ' m/s';
  else if (f.time < 6)
    msg = mobile ? 'Left stick to steer · Right slider for power' : 'Drag to look around · Esc to pause';
  if (f.stall) msg = 'STALL · Lower nose and add power';
  else if (!f.ground && land(f.x, f.z) > 12 && f.y - land(f.x, f.z) < 65) msg = 'Terrain · Pull up';
  else if (val('steer') === 'Tilt' && !tilting && f.time < 5) msg = 'Tilt unavailable · Stick active';
  $('guide').hidden = !msg;
  $('guide').textContent = msg;
}
const target = new T.Vector3(),
  offset = new T.Vector3(),
  up = new T.Vector3(0, 1, 0);
let lastPreview = 0,
  last = performance.now(),
  follow = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000;
  last = now;
  if (document.hidden || !$('stop').hidden || !$('settings').hidden) return;
  const dt = Math.min(0.1, raw);
  elapsed += dt;
  if (!playing && !$('home').hidden && now - lastPreview < 1000 / 30) return;
  if (!playing) lastPreview = now;
  if (playing) {
    simulate(dt);
    if (!playing) return;
    sample += raw;
    frames++;
    if (sample > 1.25) {
      fps = Math.round(frames / sample);
      frames = sample = 0;
      const prev = adaptive;
      if (val('res') === 'Adaptive') {
        adaptive = clamp(
          adaptive + (fps < 36 ? -0.14 : fps > 55 ? 0.09 : 0),
          0.72,
          Math.min(2, devicePixelRatio || 1),
        );
        if (prev !== adaptive) resize();
      }
    }
    if (elapsed >= hudTime) {
      hud();
      hudTime = elapsed + 0.075;
    }
  }
  model.update(f, dt);
  const pos = model.root.position;
  cockpit.visible = view === 2;
  model.root.visible = view !== 2;
  camera.up.copy(up);
  if (!playing) {
    model.root.rotation.z = 0.14 + Math.sin(elapsed * 0.6) * 0.05;
    model.root.rotation.y = 0.48 + Math.sin(elapsed * 0.18) * 0.096;
    model.root.position.y += Math.sin(elapsed * 0.85) * 0.38;
    const portrait = camera.aspect < 1;
    camera.position.set(
      0,
      f.y + 2.25,
      f.z + (portrait ? 12 / camera.aspect : Math.max(13.5, 21 / camera.aspect)),
    );
    camera.lookAt(portrait ? 0 : -camera.aspect * 2.7, portrait ? f.y - 4 : f.y, f.z);
    follow = 0;
  } else if (view === 2) {
    camera.position.copy(pos).add(offset.set(0, 0.97, -0.69).applyQuaternion(model.root.quaternion));
    camera.quaternion.copy(model.root.quaternion);
    camera.rotateY(-orbit);
    camera.rotateX(-look);
  } else {
    follow += bearing(f.heading - follow) * (1 - Math.exp(-dt * 5.8));
    const d = (view === 0 ? 16 : 29) * Math.max(1, 0.97 / camera.aspect),
      angle = follow + orbit;
    const elev = clamp((f.mode === 'cloud' ? 0.31 : 0.23) - f.path * 0.65 + look, -0.3, 1.25);
    offset
      .set(-Math.sin(angle) * Math.cos(elev), Math.sin(elev), Math.cos(angle) * Math.cos(elev))
      .multiplyScalar(d);
    camera.position.copy(pos).add(offset);
    camera.position.y = Math.max(camera.position.y, land(camera.position.x, camera.position.z) + 1.2);
    target.copy(pos).add(offset.set(Math.sin(f.heading) * 4, 1.65 + 3 * f.path, -Math.cos(f.heading) * 4));
    camera.lookAt(target);
    camera.rotateZ(-f.bank * 0.21);
  }
  const fog = drawWorld(
    elapsed,
    camera,
    playing && f.mode === 'race' ? f.gate : -1,
    pos,
    val('detail'),
    +val('shadows'),
  );
  $('mist').style.opacity = (fog * 0.82).toFixed(2);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
$('classic').hidden = local;
if (local) $('status').textContent = 'Offline edition';
else if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker
    .register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      $('status').textContent = 'Offline ready';
    })
    .catch(() => {
      $('status').textContent = 'Online session';
    });
} else $('status').textContent = 'Online session';
