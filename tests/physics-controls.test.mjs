import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Automated Unit, Integration & Physics/Control Benchmark Suite for DREAM FLIGHT v4.0
 * Dynamically transpiles the actual TypeScript physics, aircraft & terrain modules
 * and verifies control directions, FBW anti-flip protection, supersonic Mach physics,
 * flaps, autopilot, carrier arrestor wires, frame-rate invariance & procedural DEM integrity.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const tmpDir = path.join(rootDir, '.test-build');

function compileTsModulesForNode() {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  const files = [
    'src/types.ts',
    'src/utils/noise.ts',
    'src/aircraft/AircraftModel.ts',
    'src/flight/FlightPhysics.ts',
    'src/controls/InputManager.ts',
    'src/world/TerrainSystem.ts',
  ];

  for (const rel of files) {
    const srcPath = path.join(rootDir, rel);
    let code = fs.readFileSync(srcPath, 'utf8');
    // Rewrite relative TS imports to .mjs for Node ESM execution
    code = code.replace(/from\s+['"](\.[^'"]+)['"]/g, (_m, p1) => `from '${p1}.mjs'`);
    const out = ts.transpileModule(code, {
      fileName: srcPath,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    });
    const dstPath = path.join(tmpDir, rel.replace(/\.ts$/, '.mjs'));
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.writeFileSync(dstPath, out.outputText);
  }
}

compileTsModulesForNode();

const THREE = await import('three');
const { FlightPhysics } = await import(path.join(tmpDir, 'src/flight/FlightPhysics.mjs'));
const { AIRCRAFT_SPECS } = await import(path.join(tmpDir, 'src/aircraft/AircraftModel.mjs'));
const { ISLAND_AIRBASES } = await import(path.join(tmpDir, 'src/world/TerrainSystem.mjs'));
const {
  mapKeyboardPitchFromCodes,
  mapTouchStickPitch,
  processGamepadAxisValue,
  gyroTiltToPitchRoll,
  PITCH_CONTROL_LABEL,
  CONTROL_CONVENTION,
} = await import(path.join(tmpDir, 'src/controls/InputManager.mjs'));

function makeNeutralInputs(overrides = {}) {
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleDelta: 0,
    throttleDirect: null,
    afterburner: false,
    airbrake: false,
    fireMissile: false,
    fireCannon: false,
    deployFlare: false,
    barrelRollDir: 0,
    cycleFlaps: false,
    toggleParkingBrake: false,
    toggleAutopilot: false,
    trimDelta: 0,
    toggleDiagnostics: false,
    toggleGear: false,
    switchCamera: false,
    cycleWeather: false,
    cycleTime: false,
    cycleAircraft: false,
    toggleZoom: false,
    toggleMap: false,
    resetAircraft: false,
    togglePause: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    activeSource: 'keyboard',
    menuNav: {
      up: false,
      down: false,
      left: false,
      right: false,
      confirm: false,
      back: false,
      prevTab: false,
      nextTab: false,
    },
    ...overrides,
  };
}

const flatGround = () => 26.0;
const noWater = () => null;
const runwaySurf = () => 'runway';

test('1. Pitch UP (+1) climbs nose-up and NEVER flips upside down in Assisted FBW mode', () => {
  const phys = new FlightPhysics();
  phys.setVariant('raptor');
  phys.setAssistOptions({ flightMode: 'assisted' });
  phys.spawn({
    position: new THREE.Vector3(0, 800, 0),
    headingDeg: 0,
    pitchDeg: 0,
    airspeedKts: 420,
    throttle: 0.9,
    gearDown: false,
    onGround: false,
  });

  const startAlt = phys.telemetry.altitudeM;
  // Hold FULL pitch UP (+1) continuously for 12 seconds!
  for (let i = 0; i < 12 * 60; i++) {
    phys.update(1 / 60, makeNeutralInputs({ pitch: 1.0, afterburner: true }), flatGround, noWater, runwaySurf, 0);
    // Must NEVER invert (up.y must remain strictly positive and pitch <= 80 deg)!
    assert.ok(
      phys.telemetry.up.y > 0.15,
      `Aircraft inverted during climb at step ${i}: up.y=${phys.telemetry.up.y}`
    );
    assert.ok(
      phys.telemetry.pitchDeg <= 80,
      `Pitch exceeded FBW envelope: ${phys.telemetry.pitchDeg}`
    );
  }
  assert.ok(
    phys.telemetry.altitudeM > startAlt + 1200,
    `Expected strong climb (>1200m gain), got ${phys.telemetry.altitudeM - startAlt}m`
  );
});

test('2. Steer LEFT (roll = -1) banks left cleanly and NEVER flips upside down in Assisted/Arcade FBW', () => {
  const phys = new FlightPhysics();
  phys.setVariant('viper');
  phys.setAssistOptions({ flightMode: 'assisted' });
  phys.spawn({
    position: new THREE.Vector3(0, 900, 0),
    headingDeg: 0,
    pitchDeg: 2,
    airspeedKts: 380,
    throttle: 0.82,
    gearDown: false,
    onGround: false,
  });

  // Hold FULL LEFT (-1) continuously for 12 seconds!
  for (let i = 0; i < 12 * 60; i++) {
    phys.update(1 / 60, makeNeutralInputs({ roll: -1.0 }), flatGround, noWater, runwaySurf, 0);
    assert.ok(
      Math.abs(phys.telemetry.rollDeg) <= 66,
      `Bank exceeded FBW limit and risked flipping: rollDeg=${phys.telemetry.rollDeg}`
    );
    assert.ok(
      phys.telemetry.up.y > 0.35,
      `Aircraft banked too close to knife-edge/inverted during left turn: up.y=${phys.telemetry.up.y}`
    );
  }
  // Verify left bank angle is negative (left wing down) and heading turned left
  assert.ok(phys.telemetry.rollDeg < -45, `Expected crisp left fighter bank, got ${phys.telemetry.rollDeg}`);

  // Release stick -> wings must auto-stabilize smoothly back near 0 deg!
  for (let i = 0; i < 4 * 60; i++) {
    phys.update(1 / 60, makeNeutralInputs({ roll: 0 }), flatGround, noWater, runwaySurf, 0);
  }
  assert.ok(
    Math.abs(phys.telemetry.rollDeg) < 8,
    `Expected wings to roll back level when stick centered, got ${phys.telemetry.rollDeg}`
  );
});

test('3. Supersonic Fighter Afterburner accelerates past Mach 1.0 and triggers Sonic Boom', () => {
  const phys = new FlightPhysics();
  phys.setVariant('raptor');
  phys.spawn({
    position: new THREE.Vector3(0, 1500, 0),
    headingDeg: 0,
    pitchDeg: 0,
    airspeedKts: 560,
    throttle: 1.0,
    gearDown: false,
    onGround: false,
  });

  let boomDetected = false;
  for (let i = 0; i < 18 * 60; i++) {
    phys.update(
      1 / 60,
      makeNeutralInputs({ throttleDirect: 1.0, afterburner: true }),
      flatGround,
      noWater,
      runwaySurf,
      0
    );
    if (phys.telemetry.sonicBoomJustTriggered) boomDetected = true;
  }

  assert.ok(phys.telemetry.mach > 1.05, `Expected supersonic Mach > 1.05, got ${phys.telemetry.mach}`);
  assert.ok(boomDetected, 'Expected sonicBoomJustTriggered when crossing Mach 1.0');
});

test('4. Aircraft fleet differentiation: Fighter vs B787 Commercial Airliner vs Prop', () => {
  assert.ok(AIRCRAFT_SPECS.raptor.afterburnerThrustN > AIRCRAFT_SPECS.raptor.maxStaticThrustN);
  assert.equal(AIRCRAFT_SPECS.airliner.category, 'commercial');
  assert.ok(AIRCRAFT_SPECS.airliner.massKg > AIRCRAFT_SPECS.raptor.massKg * 2);
  assert.ok(AIRCRAFT_SPECS.raptor.rollRate > AIRCRAFT_SPECS.airliner.rollRate * 2.5);
  assert.ok(AIRCRAFT_SPECS.skyhawk.stallSpeedKts < AIRCRAFT_SPECS.raptor.stallSpeedKts * 0.5);
});

test('5. Runway takeoff, flaps lift boost, and Carrier DFC-01 arrestor wire trap stop', () => {
  const phys = new FlightPhysics();
  phys.setVariant('viper');
  // Ground takeoff roll on VGCB Runway 36
  phys.spawn({
    position: new THREE.Vector3(-420, 27.26, 1500),
    headingDeg: 0,
    pitchDeg: 0,
    airspeedKts: 0,
    throttle: 0,
    gearDown: true,
    onGround: true,
  });

  for (let i = 0; i < 14 * 60; i++) {
    const pitchUp = phys.telemetry.airspeedKts > 128 ? 0.65 : 0;
    phys.update(
      1 / 60,
      makeNeutralInputs({ throttleDirect: 1.0, afterburner: true, pitch: pitchUp }),
      flatGround,
      noWater,
      runwaySurf,
      0
    );
  }
  assert.equal(phys.telemetry.onGround, false, 'Fighter should lift off from runway');
  assert.ok(phys.telemetry.aglM > 40, `Expected positive climb AGL > 40m, got ${phys.telemetry.aglM}`);

  // Carrier DFC-01 arrestor wire trap landing test at 135 kts
  const carrierGround = () => 21.5;
  const carrierSurf = () => 'carrier';
  phys.spawn({
    position: new THREE.Vector3(4800, 22.76, -4100),
    headingDeg: 352,
    pitchDeg: 0,
    airspeedKts: 135,
    throttle: 0,
    gearDown: true,
    onGround: true,
  });

  for (let i = 0; i < 4 * 60; i++) {
    phys.update(
      1 / 60,
      makeNeutralInputs({ throttleDirect: 0, airbrake: true }),
      carrierGround,
      noWater,
      carrierSurf,
      0
    );
  }
  assert.ok(
    phys.telemetry.groundSpeedKts < 5,
    `Carrier arrestor wire should stop 135kt jet within 4s, remaining=${phys.telemetry.groundSpeedKts}`
  );
});

test('6. Frame-rate independence (30 FPS vs 120 FPS fixed-substep consistency) & finite state', () => {
  const runAtHz = (hz) => {
    const p = new FlightPhysics();
    p.setVariant('raptor');
    p.spawn({
      position: new THREE.Vector3(0, 1000, 0),
      headingDeg: 0,
      pitchDeg: 3,
      airspeedKts: 350,
      throttle: 0.8,
      gearDown: false,
      onGround: false,
    });
    const steps = 3 * hz;
    for (let i = 0; i < steps; i++) {
      p.update(1 / hz, makeNeutralInputs({ pitch: 0.3, roll: 0.4 }), flatGround, noWater, runwaySurf, 0);
    }
    return p.telemetry;
  };

  const t30 = runAtHz(30);
  const t120 = runAtHz(120);
  assert.ok(Number.isFinite(t30.airspeedKts) && Number.isFinite(t120.airspeedKts));
  assert.ok(
    Math.abs(t30.airspeedKts - t120.airspeedKts) < 4.0,
    `Airspeed diverged between 30Hz (${t30.airspeedKts}) and 120Hz (${t120.airspeedKts})`
  );
  assert.ok(
    Math.abs(t30.altitudeM - t120.altitudeM) < 12.0,
    `Altitude diverged between 30Hz (${t30.altitudeM}) and 120Hz (${t120.altitudeM})`
  );
});

test('7. Procedural DEM dataset (earth_dem_v4.bin) & 7 Archipelago Airbases integrity', () => {
  const demPath = path.join(rootDir, 'public/data/earth_dem_v4.bin');
  assert.ok(fs.existsSync(demPath), 'earth_dem_v4.bin must exist in public/data/');
  const buf = fs.readFileSync(demPath);
  assert.equal(buf.toString('ascii', 0, 4), 'EDEM');
  const regionCount = buf.readUInt32LE(8);
  const gridSize = buf.readUInt32LE(12);
  assert.equal(regionCount, 6);
  assert.equal(gridSize, 128);
  assert.equal(buf.length, 16 + 6 * 128 * 128 * 2);
  assert.equal(ISLAND_AIRBASES.length, 7);

  // Verify Mount Fuji DEM grid (region index 1) contains genuine >1400m volcanic peak!
  let fujiPeak = -999;
  const fujiStart = 16 + 1 * 128 * 128 * 2;
  for (let i = 0; i < 128 * 128; i++) {
    const h = buf.readInt16LE(fujiStart + i * 2) * 0.25;
    if (h > fujiPeak) fujiPeak = h;
  }
  assert.ok(fujiPeak > 1400, `Expected Mount Fuji peak > 1400m in DEM, got ${fujiPeak}m`);
});

test('8. Autopilot LNAV/Altitude hold, Realistic 6-DOF aerobatics & CPU Physics Benchmark', () => {
  const phys = new FlightPhysics();
  phys.setVariant('airliner');
  phys.spawn({
    position: new THREE.Vector3(0, 1100, 0),
    headingDeg: 10,
    pitchDeg: 0,
    airspeedKts: 340,
    throttle: 0.72,
    gearDown: false,
    onGround: false,
  });

  // Engage Autopilot to climb to 1250m and turn toward RJFJ (NE)
  phys.setNavTarget(new THREE.Vector3(12200, 38, -10800));
  phys.toggleAutopilot();
  phys.telemetry.autopilot.targetAltitudeM = 1250;

  const tStart = performance.now();
  const totalFrames = 600; // 10 seconds at 60 FPS (1,200 120Hz substeps)
  for (let i = 0; i < totalFrames; i++) {
    phys.update(1 / 60, makeNeutralInputs(), flatGround, noWater, runwaySurf, 0);
  }
  const totalMs = performance.now() - tStart;
  const avgMsPerFrame = totalMs / totalFrames;

  console.log(
    `[BENCHMARK] 600 frames (1,200 120Hz SI substeps): total=${totalMs.toFixed(2)}ms | avg=${avgMsPerFrame.toFixed(4)}ms/frame`
  );
  assert.ok(
    avgMsPerFrame < 1.5,
    `Physics CPU budget exceeded: ${avgMsPerFrame.toFixed(3)}ms/frame`
  );
  assert.ok(
    phys.telemetry.altitudeM > 1135,
    `Autopilot should climb toward 1250m target, got ${phys.telemetry.altitudeM}`
  );
  assert.ok(
    phys.telemetry.headingDeg > 20 && phys.telemetry.headingDeg < 80,
    `Autopilot LNAV should turn NE toward RJFJ (~48 deg), got ${phys.telemetry.headingDeg}`
  );

  // Realistic 6-DOF unrestricted mode allows full pitch past 75 deg without artificial clamp
  phys.setVariant('raptor');
  phys.setAssistOptions({ flightMode: 'realistic' });
  phys.spawn({
    position: new THREE.Vector3(0, 2000, 0),
    headingDeg: 0,
    pitchDeg: 65,
    airspeedKts: 520,
    throttle: 1.0,
    gearDown: false,
    onGround: false,
  });
  let maxPitchSeen = 0;
  for (let i = 0; i < 180; i++) {
    phys.update(1 / 60, makeNeutralInputs({ pitch: 1.0, afterburner: true }), flatGround, noWater, runwaySurf, 0);
    if (phys.telemetry.pitchDeg > maxPitchSeen) maxPitchSeen = phys.telemetry.pitchDeg;
    assert.ok(Number.isFinite(phys.telemetry.quaternion.w), 'Quaternion must remain finite through vertical');
  }
  assert.ok(maxPitchSeen > 82, `Realistic mode should permit vertical loop (>82 deg), got ${maxPitchSeen}`);
});

test('9. Classic pitch mapping (pure helpers): stick DOWN / ArrowDown / S / gamepad DOWN = climb', () => {
  // Exact label the settings UI must render.
  assert.equal(PITCH_CONTROL_LABEL, 'Stick down = climb (classic Dream Flight)');
  assert.equal(CONTROL_CONVENTION.pitchLabel, PITCH_CONTROL_LABEL);
  assert.equal(CONTROL_CONVENTION.invertPitchDefault, false);

  // (b) Keyboard: ArrowDown and S climb (+1); ArrowUp and W dive (-1); opposites cancel.
  assert.equal(mapKeyboardPitchFromCodes(['ArrowDown']), 1);
  assert.equal(mapKeyboardPitchFromCodes(['KeyS']), 1);
  assert.equal(mapKeyboardPitchFromCodes(['ArrowUp']), -1);
  assert.equal(mapKeyboardPitchFromCodes(['KeyW']), -1);
  assert.equal(mapKeyboardPitchFromCodes(['ArrowDown', 'ArrowUp']), 0);
  assert.equal(mapKeyboardPitchFromCodes(['KeyW', 'KeyS']), 0);
  assert.equal(mapKeyboardPitchFromCodes([]), 0);

  // Touch: stick dragged DOWN (touchStickY = +1, screen coords) = climb; UP = dive.
  assert.ok(mapTouchStickPitch(1.0) > 0.9, `stick DOWN must climb, got ${mapTouchStickPitch(1.0)}`);
  assert.ok(mapTouchStickPitch(-1.0) < -0.9, `stick UP must dive, got ${mapTouchStickPitch(-1.0)}`);
  assert.equal(mapTouchStickPitch(0), 0);

  // Gamepad: raw W3C axis +1 (stick pushed DOWN) = climb; -1 (UP) = dive; deadzone holds centre.
  assert.ok(processGamepadAxisValue(1.0, 0, 0.1, 1.0) > 0.9);
  assert.ok(processGamepadAxisValue(-1.0, 0, 0.1, 1.0) < -0.9);
  assert.equal(processGamepadAxisValue(0.05, 0, 0.1, 1.0), 0);
  assert.equal(processGamepadAxisValue(-0.05, 0, 0.1, 1.0), 0);

  // Gyro (W3C beta/gamma): top tilted TOWARD the player = climb in every orientation.
  // Portrait: beta grows as the top tips toward the user -> +pitch.
  assert.ok(gyroTiltToPitchRoll(60, 0, 0).pitchRawDeg > 0);
  assert.equal(gyroTiltToPitchRoll(60, 0, 0).pitchRawDeg, 60);
  // Landscape-primary (90): gamma is the pitch axis, +gamma = top toward player.
  assert.equal(gyroTiltToPitchRoll(0, 26, 90).pitchRawDeg, 26);
  // Landscape-secondary (270): same motion reads as -gamma.
  assert.equal(gyroTiltToPitchRoll(0, 26, 270).pitchRawDeg, -26);
  // Roll sign also flips with orientation: portrait +gamma = bank right.
  assert.equal(gyroTiltToPitchRoll(0, 20, 0).rollRawDeg, 20);
  assert.equal(gyroTiltToPitchRoll(20, 0, 90).rollRawDeg, -20);
});

test('10. (a) Touch stick dragged DOWN produces a climb in the physics step', () => {
  const phys = new FlightPhysics();
  phys.setVariant('raptor');
  phys.setAssistOptions({ flightMode: 'assisted' });
  phys.spawn({
    position: new THREE.Vector3(0, 800, 0),
    headingDeg: 0,
    pitchDeg: 0,
    airspeedKts: 350,
    throttle: 0.8,
    gearDown: false,
    onGround: false,
  });
  const pitchFromStickDown = mapTouchStickPitch(1.0); // stick fully DOWN
  assert.ok(pitchFromStickDown > 0, 'stick DOWN must map to positive pitch');
  const startAlt = phys.telemetry.altitudeM;
  for (let i = 0; i < 3 * 60; i++) {
    phys.update(1 / 60, makeNeutralInputs({ pitch: pitchFromStickDown }), flatGround, noWater, runwaySurf, 0);
  }
  assert.ok(phys.telemetry.pitchDeg > 10, `stick DOWN should pitch nose up, got ${phys.telemetry.pitchDeg} deg`);
  assert.ok(phys.telemetry.altitudeM > startAlt + 100, `stick DOWN should climb, gained ${phys.telemetry.altitudeM - startAlt}m`);
});

test('11. (b) Keyboard ArrowDown climbs and ArrowUp dives in the physics step', () => {
  const runKey = (codes) => {
    const phys = new FlightPhysics();
    phys.setVariant('raptor');
    phys.setAssistOptions({ flightMode: 'assisted' });
    phys.spawn({
      position: new THREE.Vector3(0, 800, 0),
      headingDeg: 0,
      pitchDeg: 0,
      airspeedKts: 350,
      throttle: 0.8,
      gearDown: false,
      onGround: false,
    });
    const pitch = mapKeyboardPitchFromCodes(codes);
    for (let i = 0; i < 3 * 60; i++) {
      phys.update(1 / 60, makeNeutralInputs({ pitch }), flatGround, noWater, runwaySurf, 0);
    }
    return phys.telemetry;
  };
  const down = runKey(['ArrowDown']);
  const up = runKey(['ArrowUp']);
  assert.ok(down.pitchDeg > 10, `ArrowDown must climb, got pitch ${down.pitchDeg} deg`);
  assert.ok(up.pitchDeg < -10, `ArrowUp must dive, got pitch ${up.pitchDeg} deg`);
});

test('12. (c) Gamepad stick pushed DOWN (axis +1) climbs, pushed UP (axis -1) dives', () => {
  const runAxis = (axis) => {
    const phys = new FlightPhysics();
    phys.setVariant('raptor');
    phys.setAssistOptions({ flightMode: 'assisted' });
    phys.spawn({
      position: new THREE.Vector3(0, 800, 0),
      headingDeg: 0,
      pitchDeg: 0,
      airspeedKts: 350,
      throttle: 0.8,
      gearDown: false,
      onGround: false,
    });
    // Raw axis straight through the (non-negating) gamepad mapping.
    const pitch = processGamepadAxisValue(axis, 0, 0.1, 1.0);
    for (let i = 0; i < 3 * 60; i++) {
      phys.update(1 / 60, makeNeutralInputs({ pitch }), flatGround, noWater, runwaySurf, 0);
    }
    return phys.telemetry;
  };
  const down = runAxis(1.0);
  const up = runAxis(-1.0);
  assert.ok(down.pitchDeg > 10, `gamepad DOWN (axis +1) must climb, got pitch ${down.pitchDeg} deg`);
  assert.ok(up.pitchDeg < -10, `gamepad UP (axis -1) must dive, got pitch ${up.pitchDeg} deg`);
});

test('13. (d) Full pull-up in Assisted mode NEVER flips upside down over 5s (airliner, low envelope)', () => {
  const phys = new FlightPhysics();
  phys.setVariant('airliner');
  phys.setAssistOptions({ flightMode: 'assisted' });
  phys.spawn({
    position: new THREE.Vector3(0, 1500, 0),
    headingDeg: 0,
    pitchDeg: 0,
    airspeedKts: 300,
    throttle: 0.85,
    gearDown: false,
    onGround: false,
  });
  for (let i = 0; i < 5 * 60; i++) {
    phys.update(1 / 60, makeNeutralInputs({ pitch: 1.0 }), flatGround, noWater, runwaySurf, 0);
    assert.ok(phys.telemetry.up.y > 0.15, `airliner inverted at step ${i}: up.y=${phys.telemetry.up.y}`);
    assert.ok(phys.telemetry.pitchDeg <= 55, `airliner pitch exceeded FBW envelope: ${phys.telemetry.pitchDeg}`);
  }
  assert.ok(phys.telemetry.pitchDeg > 25, `expected sustained climb attitude, got ${phys.telemetry.pitchDeg} deg`);
});

test('14. (e) Banked turn coordinates: heading follows the bank, no flip, wings level on release', () => {
  const runBank = (roll) => {
    const phys = new FlightPhysics();
    phys.setVariant('raptor');
    phys.setAssistOptions({ flightMode: 'assisted' });
    phys.spawn({
      position: new THREE.Vector3(0, 1200, 0),
      headingDeg: 90,
      pitchDeg: 0,
      airspeedKts: 380,
      throttle: 0.8,
      gearDown: false,
      onGround: false,
    });
    for (let i = 0; i < 6 * 60; i++) {
      phys.update(1 / 60, makeNeutralInputs({ roll }), flatGround, noWater, runwaySurf, 0);
      assert.ok(phys.telemetry.up.y > 0.3, `banked turn flipped at step ${i}: up.y=${phys.telemetry.up.y}`);
      assert.ok(Math.abs(phys.telemetry.rollDeg) <= 66, `bank exceeded FBW limit: ${phys.telemetry.rollDeg}`);
    }
    return phys.telemetry;
  };
  const right = runBank(0.6);
  assert.ok(right.rollDeg > 20, `right stick must bank right, got ${right.rollDeg} deg`);
  assert.ok(right.headingDeg > 90, `right bank must turn heading right from 90, got ${right.headingDeg}`);
  const left = runBank(-0.6);
  assert.ok(left.rollDeg < -20, `left stick must bank left, got ${left.rollDeg} deg`);
  assert.ok(left.headingDeg < 90, `left bank must turn heading left from 90, got ${left.headingDeg}`);
});

test('15. (f) Stall at low speed produces a progressive nose drop, not a flip (Assisted)', () => {
  const phys = new FlightPhysics();
  phys.setVariant('raptor');
  phys.setAssistOptions({ flightMode: 'assisted' });
  phys.spawn({
    position: new THREE.Vector3(0, 2000, 0),
    headingDeg: 0,
    pitchDeg: 10,
    airspeedKts: 80, // well below the raptor's ~108 kt stall speed
    throttle: 0.25,
    gearDown: false,
    onGround: false,
  });
  let sawStall = false;
  let minPitch = 10;
  for (let i = 0; i < 5 * 60; i++) {
    phys.update(1 / 60, makeNeutralInputs(), flatGround, noWater, runwaySurf, 0);
    if (phys.telemetry.stalling) sawStall = true;
    if (phys.telemetry.pitchDeg < minPitch) minPitch = phys.telemetry.pitchDeg;
    assert.ok(phys.telemetry.up.y > 0.5, `stall flipped the aircraft at step ${i}: up.y=${phys.telemetry.up.y}`);
    assert.ok(Math.abs(phys.telemetry.rollDeg) < 30, `stall rolled the aircraft: ${phys.telemetry.rollDeg} deg`);
  }
  assert.ok(sawStall, 'low-speed flight must raise the stall warning state');
  assert.ok(minPitch < 7, `stall must drop the nose progressively (min pitch ${minPitch} deg, started at 10)`);
});

test('16. Flight modes really change physics: Arcade is stall-resistant, Realistic is not', () => {
  const runLowSpeed = (mode) => {
    const phys = new FlightPhysics();
    phys.setVariant('raptor');
    phys.setAssistOptions({ flightMode: mode });
    phys.spawn({
      position: new THREE.Vector3(0, 2000, 0),
      headingDeg: 0,
      pitchDeg: 8,
      airspeedKts: 80,
      throttle: 0.5,
      gearDown: false,
      onGround: false,
    });
    let stalled = false;
    for (let i = 0; i < 5 * 60; i++) {
      phys.update(1 / 60, makeNeutralInputs(), flatGround, noWater, runwaySurf, 0);
      if (phys.telemetry.stalling) stalled = true;
    }
    return { stalled, alt: phys.telemetry.altitudeM, pitch: phys.telemetry.pitchDeg };
  };
  const arcade = runLowSpeed('arcade');
  const realistic = runLowSpeed('realistic');
  assert.equal(arcade.stalled, false, 'Arcade must not raise the stall state at low speed');
  assert.equal(realistic.stalled, true, 'Realistic must stall at 80 kt with neutral stick');
  assert.ok(
    arcade.alt > realistic.alt,
    `Arcade lift assist must lose less altitude (${arcade.alt.toFixed(0)}m) than Realistic (${realistic.alt.toFixed(0)}m)`
  );
});

test('17. Assisted autoTrim re-trims hands-off flight toward level; off means attitude holds', () => {
  const runHandsOff = (autoTrim) => {
    const phys = new FlightPhysics();
    phys.setVariant('raptor');
    phys.setAssistOptions({ flightMode: 'assisted', autoTrim });
    phys.spawn({
      position: new THREE.Vector3(0, 2000, 0),
      headingDeg: 0,
      pitchDeg: 15,
      airspeedKts: 320,
      throttle: 0.8,
      gearDown: false,
      onGround: false,
    });
    let minTrim = 0;
    for (let i = 0; i < 8 * 60; i++) {
      phys.update(1 / 60, makeNeutralInputs(), flatGround, noWater, runwaySurf, 0);
      if (phys.telemetry.elevatorTrim < minTrim) minTrim = phys.telemetry.elevatorTrim;
    }
    return { pitch: phys.telemetry.pitchDeg, minTrim, trim: phys.telemetry.elevatorTrim };
  };
  const assisted = runHandsOff(true);
  assert.ok(assisted.minTrim < -0.1, `autoTrim must drive trim nose-down, min trim was ${assisted.minTrim}`);
  assert.ok(assisted.pitch < 8, `autoTrim must ease hands-off pitch toward level, ended at ${assisted.pitch} deg (started 15)`);
  const manual = runHandsOff(false);
  assert.equal(manual.trim, 0, 'with autoTrim off the trim must stay untouched');
  assert.ok(manual.pitch > 12, `with autoTrim off the attitude must hold, ended at ${manual.pitch} deg (started 15)`);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
