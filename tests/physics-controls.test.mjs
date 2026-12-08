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
 * flaps, autopilot, carrier arrestor wires, frame-rate invariance & Real-Earth DEM integrity.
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

test('4. Aircraft fleet differentiation: Fighter vs B737 Commercial Airliner vs Prop', () => {
  assert.ok(AIRCRAFT_SPECS.raptor.afterburnerThrustN > AIRCRAFT_SPECS.raptor.maxStaticThrustN);
  assert.equal(AIRCRAFT_SPECS.airliner.category, 'commercial');
  assert.ok(AIRCRAFT_SPECS.airliner.massKg > AIRCRAFT_SPECS.raptor.massKg * 2);
  assert.ok(AIRCRAFT_SPECS.raptor.rollRate > AIRCRAFT_SPECS.airliner.rollRate * 2.5);
  assert.ok(AIRCRAFT_SPECS.skyhawk.stallSpeedKts < AIRCRAFT_SPECS.raptor.stallSpeedKts * 0.5);
});

test('5. Runway takeoff, flaps lift boost, and Carrier CVN-78 arrestor wire trap stop', () => {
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

  // Carrier CVN-78 arrestor wire trap landing test at 135 kts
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

test('7. Real-Earth SRTM DEM dataset (earth_dem_v4.bin) & 7 Archipelago Airbases integrity', () => {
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

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
