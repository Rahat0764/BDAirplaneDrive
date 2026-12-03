import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../aircraft/AircraftModel';
import {
  AircraftVariantId,
  ControlInputs,
  FlightAssistOptions,
  FlightTelemetry,
} from '../types';
import { clamp, noise2D } from '../utils/noise';

const KTS_PER_MS = 1.94384;
const MS_PER_KTS = 1 / KTS_PER_MS;
const FT_PER_M = 3.28084;
const GRAVITY = 9.81;
const SEA_LEVEL_RHO = 1.225;
const PHYSICS_STEP = 1 / 120;
const TRIM_AOA_RAD = 0.012;

export interface SpawnPreset {
  position: THREE.Vector3;
  headingDeg: number;
  pitchDeg: number;
  airspeedKts: number;
  throttle: number;
  gearDown: boolean;
  onGround: boolean;
}

export class FlightPhysics {
  public readonly telemetry: FlightTelemetry;

  private options: FlightAssistOptions = {
    flightMode: 'simulation',
    altitudeAssist: false,
    collisionDamage: true,
    stallSimulation: true,
  };

  private variant: AircraftVariantId = 'cloudrunner';
  private smoothedPitchIn = 0;
  private smoothedRollIn = 0;
  private smoothedYawIn = 0;
  private turbulenceClock = 0;
  private crashCooldown = 0;
  private wasOnGround = false;
  private scrapeCooldown = 0;
  // v3 realism state
  private angVelPitch = 0;
  private angVelRoll = 0;
  private angVelYaw = 0;
  private gearCompression = 0;
  private crashSliding = false;
  // v3.1 real-metric aero state (SI units, reused without per-frame allocation)
  private aeroAirspeed = 0;
  private aeroGroundSpeed = 0;
  private aeroAoA = 0;
  private aeroBeta = 0;
  private aeroQ = 0;
  private aeroRho = SEA_LEVEL_RHO;
  private aeroCL = 0;
  private aeroCD = 0;
  private aeroLiftForce = 0;
  private aeroDragForce = 0;
  private aeroThrustForce = 0;
  private aeroSideForce = 0;
  private aeroStallSpeed = 0;
  private aeroStallDepth = 0;
  private lastSurfaceY: number | null = null;

  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpVelDir = new THREE.Vector3();
  private readonly tmpAirVel = new THREE.Vector3();
  private readonly tmpLiftDir = new THREE.Vector3();
  private readonly tmpForce = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpQuat2 = new THREE.Quaternion();
  private readonly tmpQuat3 = new THREE.Quaternion();
  private readonly tmpVec = new THREE.Vector3();
  private readonly axisX = new THREE.Vector3(1, 0, 0);
  private readonly axisY = new THREE.Vector3(0, 1, 0);
  private readonly axisZ = new THREE.Vector3(0, 0, 1);
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.telemetry = {
      position: new THREE.Vector3(0, 540, 480),
      quaternion: new THREE.Quaternion(),
      velocity: new THREE.Vector3(0, 0, -58),
      forward: new THREE.Vector3(0, 0, -1),
      up: new THREE.Vector3(0, 1, 0),
      airspeedMs: 58,
      airspeedKts: 58 * KTS_PER_MS,
      altitudeM: 540,
      altitudeFt: 540 * FT_PER_M,
      aglM: 510,
      verticalSpeedFpm: 0,
      headingDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
      throttle: 0.68,
      rpmNormalized: 0.72,
      gearDown: true,
      gearDeployAnim: 1.0,
      airbrakeActive: false,
      airbrakeAnim: 0.0,
      onGround: false,
      surfaceType: 'air',
      stalling: false,
      crashed: false,
      cloudDensity: 0,
      waterSkimIntensity: 0,
      gForce: 1.0,
      aileronInput: 0,
      elevatorInput: 0,
      rudderInput: 0,
      gearCompression: 0,
      haptics: {
        touchdownIntensity: 0,
        scrapeIntensity: 0,
        groundRollSpeedNorm: 0,
      },
    };

    this.spawn({
      position: new THREE.Vector3(-12, 540, 480),
      headingDeg: 356,
      pitchDeg: 1.5,
      airspeedKts: 112,
      throttle: 0.68,
      gearDown: true,
      onGround: false,
    });
  }

  public setVariant(variant: AircraftVariantId): void {
    this.variant = variant;
  }

  public setAssistOptions(partial: Partial<FlightAssistOptions>): void {
    this.options = { ...this.options, ...partial };
  }

  public getAssistOptions(): FlightAssistOptions {
    return { ...this.options };
  }

  /**
   * Computes the SI-unit aerodynamic state from relative airflow.
   * Forces use q = 1/2 * rho * V^2, L = q*S*CL and D = q*S*CD.
   * tmpForward/tmpRight/tmpUp must already match the current orientation.
   */
  private computeAero(
    spec: (typeof AIRCRAFT_SPECS)[AircraftVariantId],
    windVelocity: THREE.Vector3 | undefined,
    weatherTurbulence: number
  ): void {
    const t = this.telemetry;

    this.tmpAirVel.copy(t.velocity);
    if (windVelocity) this.tmpAirVel.sub(windVelocity);

    const gustScale = weatherTurbulence * 2.1 + t.cloudDensity * 1.15;
    if (gustScale > 0.001 && !t.onGround) {
      this.tmpAirVel.x += noise2D(this.turbulenceClock * 1.31, 12.3) * gustScale;
      this.tmpAirVel.y += noise2D(this.turbulenceClock * 1.73, 6.8) * gustScale * 0.34;
      this.tmpAirVel.z += noise2D(this.turbulenceClock * 1.13, 21.6) * gustScale;
    }

    this.aeroGroundSpeed = Math.hypot(t.velocity.x, t.velocity.z);
    this.aeroAirspeed = this.tmpAirVel.length();
    if (this.aeroAirspeed > 0.1) {
      this.tmpVelDir.copy(this.tmpAirVel).divideScalar(this.aeroAirspeed);
    } else {
      this.tmpVelDir.copy(this.tmpForward);
    }

    const u = this.tmpAirVel.dot(this.tmpForward);
    const vRight = this.tmpAirVel.dot(this.tmpRight);
    const wUp = this.tmpAirVel.dot(this.tmpUp);
    this.aeroAoA = clamp(Math.atan2(-wUp, Math.max(u, 0.1)), -1.2, 1.2);
    this.aeroBeta = Math.asin(clamp(vRight / Math.max(this.aeroAirspeed, 0.1), -1, 1));

    const altitude = clamp(t.position.y, 0, 11000);
    this.aeroRho = SEA_LEVEL_RHO * Math.pow(Math.max(0.18, 1 - 2.25577e-5 * altitude), 4.2561);
    this.aeroQ = 0.5 * this.aeroRho * this.aeroAirspeed * this.aeroAirspeed;
    this.aeroStallSpeed = Math.sqrt(
      (2 * spec.massKg * GRAVITY) / Math.max(this.aeroRho * spec.wingAreaM2 * spec.clMax, 0.001)
    );

    const criticalAoA = (spec.clMax - spec.cl0) / spec.clAlphaPerRad;
    const negativeCriticalAoA = (spec.clMax * 0.58 + spec.cl0) / spec.clAlphaPerRad;
    let cl = spec.cl0 + spec.clAlphaPerRad * this.aeroAoA;
    if (this.aeroAoA > criticalAoA) {
      cl = spec.clMax - Math.min(0.68, (this.aeroAoA - criticalAoA) * 2.35);
    } else if (this.aeroAoA < -negativeCriticalAoA) {
      cl = -spec.clMax * 0.58 + Math.min(0.42, (-this.aeroAoA - negativeCriticalAoA) * 1.8);
    }

    const speedStallDepth = clamp(
      (this.aeroStallSpeed - this.aeroAirspeed) / Math.max(this.aeroStallSpeed * 0.35, 1),
      0,
      1
    );
    const aoaStallDepth = clamp(
      Math.max(
        (this.aeroAoA - criticalAoA) / 0.12,
        (-this.aeroAoA - negativeCriticalAoA) / 0.12
      ),
      0,
      1
    );
    this.aeroStallDepth = Math.max(speedStallDepth, aoaStallDepth);

    let geLiftFactor = 1;
    let geInducedFactor = 1;
    if (this.lastSurfaceY !== null) {
      const heightAboveSurface = t.position.y - this.lastSurfaceY;
      if (heightAboveSurface > 0 && heightAboveSurface < spec.wingSpan) {
        const geAmount = 1 - heightAboveSurface / spec.wingSpan;
        geLiftFactor = 1 + 0.14 * geAmount;
        geInducedFactor = 1 - 0.38 * geAmount;
      }
    }

    this.aeroCL = cl * geLiftFactor;
    const aspectRatio = (spec.wingSpan * spec.wingSpan) / spec.wingAreaM2;
    const inducedK = 1 / (Math.PI * aspectRatio * spec.oswaldEfficiency);
    this.aeroCD =
      spec.cd0 +
      inducedK * this.aeroCL * this.aeroCL * geInducedFactor +
      t.gearDeployAnim * 0.012 +
      t.airbrakeAnim * 0.055 +
      this.aeroStallDepth * this.aeroStallDepth * 0.16 +
      this.aeroBeta * this.aeroBeta * 0.22;

    this.aeroLiftForce = this.aeroQ * spec.wingAreaM2 * this.aeroCL;
    this.aeroDragForce = this.aeroQ * spec.wingAreaM2 * this.aeroCD;
    this.aeroSideForce = -this.aeroQ * spec.wingAreaM2 * 0.55 * this.aeroBeta;

    const propThrust =
      (spec.propEfficiency * spec.enginePowerW) / Math.max(this.aeroAirspeed, 7);
    this.aeroThrustForce = t.throttle * Math.min(spec.maxStaticThrustN, propThrust);

    this.tmpLiftDir.crossVectors(this.tmpRight, this.tmpVelDir);
    if (this.tmpLiftDir.lengthSq() < 1e-6) {
      this.tmpLiftDir.copy(this.tmpUp);
    } else {
      this.tmpLiftDir.normalize();
    }
  }

  public spawn(preset: SpawnPreset): void {
    const t = this.telemetry;
    t.position.copy(preset.position);

    const yawRad = THREE.MathUtils.degToRad(-preset.headingDeg);
    const pitchRad = THREE.MathUtils.degToRad(preset.pitchDeg);
    this.tmpEuler.set(pitchRad, yawRad, 0, 'YXZ');
    t.quaternion.setFromEuler(this.tmpEuler);

    t.forward.set(0, 0, -1).applyQuaternion(t.quaternion).normalize();
    t.up.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();

    const speedMs = preset.airspeedKts * MS_PER_KTS;
    if (preset.onGround) {
      t.velocity.copy(t.forward).multiplyScalar(speedMs);
    } else {
      // Airborne spawns start at trim angle of attack instead of zero-AoA sink.
      this.tmpVec
        .copy(t.forward)
        .multiplyScalar(Math.cos(TRIM_AOA_RAD))
        .addScaledVector(t.up, -Math.sin(TRIM_AOA_RAD))
        .normalize();
      t.velocity.copy(this.tmpVec).multiplyScalar(speedMs);
    }
    t.airspeedMs = speedMs;
    t.airspeedKts = preset.airspeedKts;
    t.altitudeM = preset.position.y;
    t.altitudeFt = preset.position.y * FT_PER_M;
    t.verticalSpeedFpm = 0;
    t.headingDeg = ((preset.headingDeg % 360) + 360) % 360;
    t.pitchDeg = preset.pitchDeg;
    t.rollDeg = 0;
    t.throttle = preset.throttle;
    t.rpmNormalized = clamp(0.2 + preset.throttle * 0.8, 0, 1);
    t.gearDown = preset.gearDown;
    t.gearDeployAnim = preset.gearDown ? 1.0 : 0.0;
    t.airbrakeActive = false;
    t.airbrakeAnim = 0;
    t.onGround = preset.onGround;
    t.surfaceType = preset.onGround ? 'runway' : 'air';
    t.stalling = false;
    t.crashed = false;
    t.waterSkimIntensity = 0;
    t.gForce = 1.0;
    t.haptics.touchdownIntensity = 0;
    t.haptics.scrapeIntensity = 0;
    t.haptics.groundRollSpeedNorm = 0;

    this.wasOnGround = preset.onGround;
    this.smoothedPitchIn = 0;
    this.smoothedRollIn = 0;
    this.smoothedYawIn = 0;
    this.angVelPitch = 0; this.angVelRoll = 0; this.angVelYaw = 0;
    this.gearCompression = preset.onGround ? 0.08 : 0;
    t.gearCompression = this.gearCompression;
    this.crashSliding = false;
    this.crashCooldown = 0;
    this.lastSurfaceY = null;
    this.aeroAirspeed = speedMs;
    this.aeroGroundSpeed = speedMs;
    this.aeroAoA = 0;
    this.aeroBeta = 0;
    this.aeroStallDepth = 0;
  }

  public update(
    rawDt: number,
    inputs: ControlInputs,
    getTerrainHeight: (x: number, z: number) => number,
    getWaterSurfaceHeight: (x: number, z: number) => number | null,
    classifySurface: (x: number, z: number) => 'runway' | 'highway' | 'water' | 'terrain',
    cloudDensity: number,
    weatherTurbulence = 0,
    windVelocity?: THREE.Vector3
  ): void {
    const frameDt = Math.min(rawDt, 0.05);
    const steps = Math.max(1, Math.min(6, Math.ceil(frameDt / PHYSICS_STEP)));
    const stepDt = frameDt / steps;
    const t = this.telemetry;

    t.haptics.touchdownIntensity = 0;
    t.haptics.scrapeIntensity = 0;
    t.haptics.groundRollSpeedNorm = 0;

    let frameTouchdown = 0;
    let frameScrape = 0;
    let frameGroundRoll = 0;
    for (let i = 0; i < steps; i++) {
      this.stepOnce(
        stepDt,
        inputs,
        getTerrainHeight,
        getWaterSurfaceHeight,
        classifySurface,
        cloudDensity,
        weatherTurbulence,
        windVelocity,
        i === 0
      );
      frameTouchdown = Math.max(frameTouchdown, t.haptics.touchdownIntensity);
      frameScrape = Math.max(frameScrape, t.haptics.scrapeIntensity);
      frameGroundRoll = Math.max(frameGroundRoll, t.haptics.groundRollSpeedNorm);
      if (t.crashed) break;
    }

    t.haptics.touchdownIntensity = frameTouchdown;
    t.haptics.scrapeIntensity = frameScrape;
    t.haptics.groundRollSpeedNorm = frameGroundRoll;
  }

  private stepOnce(
    dt: number,
    inputs: ControlInputs,
    getTerrainHeight: (x: number, z: number) => number,
    getWaterSurfaceHeight: (x: number, z: number) => number | null,
    classifySurface: (x: number, z: number) => 'runway' | 'highway' | 'water' | 'terrain',
    cloudDensity: number,
    weatherTurbulence: number,
    windVelocity: THREE.Vector3 | undefined,
    allowToggle: boolean
  ): void {
    const t = this.telemetry;
    const spec = AIRCRAFT_SPECS[this.variant];
    const isRelaxed = this.options.flightMode === 'relaxed';

    t.haptics.groundRollSpeedNorm = 0;
    t.waterSkimIntensity = 0;
    if (this.scrapeCooldown > 0) this.scrapeCooldown -= dt;

    t.cloudDensity = cloudDensity;

    if (t.crashed) {
      this.crashCooldown -= dt;
      // v3: slide to rest with friction over ~1-2s instead of instant freeze
      if (this.crashSliding) {
        const surfY = getTerrainHeight(t.position.x, t.position.z);
        const wY = getWaterSurfaceHeight(t.position.x, t.position.z);
        const effY = wY !== null ? Math.max(surfY, wY) : Math.max(0, surfY);
        this.lastSurfaceY = effY;
        const fric = 2.2;
        t.velocity.multiplyScalar(Math.max(0, 1 - fric * dt));
        if (t.velocity.y < 0) t.velocity.y = 0;
        t.position.addScaledVector(t.velocity, dt);
        const minY = effY + (t.gearDown ? 1.18 : 0.62) - Math.min(this.gearCompression, 0.25);
        if (t.position.y < minY) t.position.y = minY;
        t.airspeedMs = t.velocity.length(); t.airspeedKts = t.airspeedMs * KTS_PER_MS;
        if (t.velocity.lengthSq() < 0.25) { t.velocity.set(0,0,0); this.crashSliding = false; }
      }
      if (inputs.resetAircraft || this.crashCooldown <= 0) {
        this.recoverInAir();
      }
      return;
    }

    if (allowToggle && inputs.toggleGear && !t.onGround) {
      t.gearDown = !t.gearDown;
    }
    const targetGear = t.gearDown ? 1.0 : 0.0;
    t.gearDeployAnim += (targetGear - t.gearDeployAnim) * Math.min(1, dt * 2.8);

    t.airbrakeActive = inputs.airbrake;
    const targetBrake = t.airbrakeActive ? 1.0 : 0.0;
    t.airbrakeAnim += (targetBrake - t.airbrakeAnim) * Math.min(1, dt * 6.0);

    if (inputs.throttleDirect !== null) {
      t.throttle = clamp(inputs.throttleDirect, 0, 1);
    } else if (Math.abs(inputs.throttleDelta) > 0.001) {
      t.throttle = clamp(t.throttle + inputs.throttleDelta * dt * 0.55, 0, 1);
    }

    const targetRpm = clamp(0.18 + t.throttle * 0.82 + (t.airspeedMs / 95) * 0.08, 0.15, 1.05);
    t.rpmNormalized += (targetRpm - t.rpmNormalized) * Math.min(1, dt * 3.5);

    // v3 actuator lag + rate limit: surfaces lag the stick (~120-180ms sim, faster relaxed)
    const lagRate = isRelaxed ? 9.0 : 5.5;
    const maxRate = isRelaxed ? 5.0 : 3.4; // deflection units / sec
    const actuate = (cur: number, target: number) => {
      let step = (target - cur) * Math.min(1, dt * lagRate);
      const lim = maxRate * dt;
      step = clamp(step, -lim, lim);
      return cur + step;
    };
    this.smoothedPitchIn = actuate(this.smoothedPitchIn, inputs.pitch);
    this.smoothedRollIn = actuate(this.smoothedRollIn, inputs.roll);
    this.smoothedYawIn = actuate(this.smoothedYawIn, inputs.yaw);

    t.aileronInput = this.smoothedRollIn;
    t.elevatorInput = this.smoothedPitchIn;
    t.rudderInput = this.smoothedYawIn;

    this.tmpForward.set(0, 0, -1).applyQuaternion(t.quaternion).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(t.quaternion).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();

    this.tmpEuler.setFromQuaternion(t.quaternion, 'YXZ');
    const currentPitchRad = this.tmpEuler.x;
    const currentRollRad = -Math.asin(clamp(this.tmpRight.y, -1, 1));

    const stallMs = spec.stallSpeedKts * MS_PER_KTS;
    const maxMs = spec.maxSpeedKts * MS_PER_KTS;
    this.computeAero(spec, windVelocity, weatherTurbulence);

    // Control authority follows dynamic pressure; prop wash adds tail airflow at low speed.
    const qRef = 0.5 * SEA_LEVEL_RHO * stallMs * stallMs;
    const propWashQ =
      t.throttle * 260 * clamp(1 - this.aeroAirspeed / Math.max(stallMs * 1.35, 1), 0, 1);
    const authority = clamp((this.aeroQ + propWashQ) / Math.max(qRef, 1), 0.16, 1.35);
    let pitchRateCmd = this.smoothedPitchIn * spec.pitchRate * authority;
    let rollRateCmd = -this.smoothedRollIn * spec.rollRate * authority;
    let yawRateCmd = -this.smoothedYawIn * spec.yawRate * authority;
    if (!isRelaxed && !t.onGround) {
      yawRateCmd += this.smoothedRollIn * 0.16 * authority; // adverse yaw
      rollRateCmd += t.throttle * 0.006; // prop torque
      // Aerodynamic stability: pitch seeks trim AoA, yaw seeks the relative wind,
      // dihedral responds to sideslip, and mild spiral stability resists slow bank drift.
      pitchRateCmd += clamp((TRIM_AOA_RAD - this.aeroAoA) * 2.2, -0.8, 0.8);
      pitchRateCmd -= this.angVelPitch * 0.22;
      yawRateCmd += clamp(-this.aeroBeta * 1.15, -0.6, 0.6);
      yawRateCmd -= this.angVelYaw * 0.18;
      rollRateCmd += clamp(this.aeroBeta * 0.55, -0.35, 0.35);
      rollRateCmd += clamp(currentRollRad * 0.35, -0.18, 0.18);
    }

    if (!t.onGround) {
      if (isRelaxed) {
        const bankTurnRate =
          -Math.sin(currentRollRad) * (GRAVITY / Math.max(this.aeroAirspeed, 18)) * 0.5;
        const worldTurnQuat = this.tmpQuat.setFromAxisAngle(this.worldUp, bankTurnRate * dt);
        t.quaternion.premultiply(worldTurnQuat);
      }
      // Simulation mode turns from banked lift; no artificial yaw is added.
    } else {
      const steerFade =
        clamp(this.aeroGroundSpeed / 10, 0, 1) *
        clamp(1.18 - this.aeroGroundSpeed / 55, 0.32, 1);
      const groundSteer =
        (-this.smoothedYawIn - this.smoothedRollIn * 0.65) * 0.96 * steerFade;
      const steerQuat = this.tmpQuat.setFromAxisAngle(this.worldUp, groundSteer * dt);
      t.quaternion.premultiply(steerQuat);
      rollRateCmd *= 0.08;
    }

    if (isRelaxed && !t.onGround) {
      if (Math.abs(inputs.roll) < 0.08) {
        rollRateCmd += currentRollRad * 0.62;
      } else if (Math.abs(currentRollRad) > 1.18 && Math.sign(inputs.roll) === Math.sign(currentRollRad)) {
        rollRateCmd *= 0.25;
      }
      if (Math.abs(inputs.pitch) < 0.08) {
        const targetPitch = this.options.altitudeAssist
          ? clamp(-t.velocity.y * 0.025, -0.18, 0.22)
          : 0.02;
        pitchRateCmd += (targetPitch - currentPitchRad) * 0.85;
      }
    }

    this.turbulenceClock += dt * (0.55 + cloudDensity * 0.85 + weatherTurbulence * 0.7);
    const turbScale =
      (isRelaxed ? 0.016 : 0.052) *
      (1.0 + cloudDensity * 1.4 + weatherTurbulence * 1.65) *
      clamp(this.aeroAirspeed / 40, 0, 1);
    const turbRoll = noise2D(this.turbulenceClock, 1.7) * turbScale;
    const turbPitch = noise2D(this.turbulenceClock, 9.3) * turbScale * 0.65;

    t.stalling = this.options.stallSimulation && !t.onGround && this.aeroStallDepth > 0.02;
    if (t.stalling) {
      pitchRateCmd -= this.aeroStallDepth * (isRelaxed ? 0.35 : 0.78);
      rollRateCmd +=
        noise2D(this.turbulenceClock * 3.5, 4.2) *
        this.aeroStallDepth *
        (isRelaxed ? 0.08 : 0.32);
    }

    // Angular inertia/damping: response strengthens with dynamic pressure.
    const pitchBlend = Math.min(1, dt * (isRelaxed ? 10 : clamp(2.4 + this.aeroQ / 240, 2.4, 6.8)));
    const rollBlend = Math.min(1, dt * (isRelaxed ? 10 : clamp(2.8 + this.aeroQ / 220, 2.8, 7.5)));
    const yawBlend = Math.min(1, dt * (isRelaxed ? 10 : clamp(2.0 + this.aeroQ / 300, 2.0, 5.5)));
    this.angVelPitch += (pitchRateCmd - this.angVelPitch) * pitchBlend;
    this.angVelRoll += (rollRateCmd - this.angVelRoll) * rollBlend;
    this.angVelYaw += (yawRateCmd - this.angVelYaw) * yawBlend;
    const qPitch = this.tmpQuat.setFromAxisAngle(this.axisX, (this.angVelPitch + turbPitch) * dt);
    // reuse separate temps (tmpQuat is overwritten above, so use dedicated quats in sequence)
    t.quaternion.multiply(qPitch);
    const qYaw = this.tmpQuat2.setFromAxisAngle(this.axisY, this.angVelYaw * dt);
    t.quaternion.multiply(qYaw);
    const qRoll = this.tmpQuat3.setFromAxisAngle(this.axisZ, (this.angVelRoll + turbRoll) * dt);
    t.quaternion.multiply(qRoll).normalize();

    this.tmpForward.set(0, 0, -1).applyQuaternion(t.quaternion).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(t.quaternion).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();

    this.computeAero(spec, windVelocity, weatherTurbulence);

    if (isRelaxed && !t.onGround && t.throttle > 0.35) {
      const assistedLift =
        spec.massKg * GRAVITY * clamp(this.aeroAirspeed / Math.max(this.aeroStallSpeed, 1), 0, 1) * 0.96;
      this.aeroLiftForce = Math.max(this.aeroLiftForce, assistedLift);
    }

    const liftAccel = this.aeroLiftForce / spec.massKg;
    this.tmpForce.set(0, -GRAVITY, 0);
    this.tmpForce.addScaledVector(this.tmpForward, this.aeroThrustForce / spec.massKg);
    this.tmpForce.addScaledVector(this.tmpVelDir, -this.aeroDragForce / spec.massKg);
    this.tmpForce.addScaledVector(this.tmpLiftDir, liftAccel);
    this.tmpForce.addScaledVector(this.tmpRight, this.aeroSideForce / spec.massKg);

    t.velocity.addScaledVector(this.tmpForce, dt);

    const newSpeed = t.velocity.length();
    if (newSpeed > 0.5) {
      if (isRelaxed) {
        const alignBlend = Math.min(1, dt * 1.1);
        this.tmpVelDir.copy(t.velocity).divideScalar(newSpeed);
        this.tmpVelDir.lerp(this.tmpForward, alignBlend).normalize();
        t.velocity.copy(this.tmpVelDir).multiplyScalar(newSpeed);
      }
      // Safety bound only; drag, thrust and gravity set the normal speed envelope.
      const safetyMax = maxMs * 1.45;
      if (newSpeed > safetyMax) {
        t.velocity.multiplyScalar(safetyMax / newSpeed);
      }
    }

    t.position.addScaledVector(t.velocity, dt);

    // Wide open world boundary (includes expanded open sea!)
    const distSq = t.position.x * t.position.x + (t.position.z + 1500) * (t.position.z + 1500);
    if (distSq > 13500 * 13500) {
      const pull = this.tmpVec.set(-t.position.x, 0, -(t.position.z + 1500)).normalize();
      t.position.addScaledVector(pull, dt * 45);
    }

    if (t.position.y > 3600) {
      t.position.y = 3600;
      if (t.velocity.y > 0) t.velocity.y *= 0.5;
    }

    // Terrain, Highway, Runway & Dynamic Wave Water Physics!
    const rawGroundY = getTerrainHeight(t.position.x, t.position.z);
    const waterY = getWaterSurfaceHeight(t.position.x, t.position.z);
    const surfKind = classifySurface(t.position.x, t.position.z);
    const effectiveSurfaceY = waterY !== null ? Math.max(rawGroundY, waterY) : Math.max(0.0, rawGroundY);
    this.lastSurfaceY = effectiveSurfaceY;
    const groundSpeed = Math.hypot(t.velocity.x, t.velocity.z);

    // Low-altitude ground-effect water spray when skimming just above the sea!
    if (surfKind === 'water' && waterY !== null) {
      const heightAboveWave = t.position.y - waterY;
      if (heightAboveWave < 5.5 && groundSpeed > 14) {
        t.waterSkimIntensity =
          clamp((5.5 - heightAboveWave) / 4.2, 0, 0.55) * clamp(groundSpeed / 45, 0, 1);
      }
    }

    const gearClearance = t.gearDown ? 1.18 : 0.62;
    const minCenterY = effectiveSurfaceY + gearClearance;

    if (t.position.y <= minCenterY) {
      const impactVertSpeed = Math.max(0, -t.velocity.y);
      const overWater = surfKind === 'water';
      const isPaved = surfKind === 'runway' || surfKind === 'highway';
      const excessiveBank = Math.abs(THREE.MathUtils.radToDeg(currentRollRad)) > 34;
      const hardImpact = impactVertSpeed > (isRelaxed ? 13.0 : 7.5);
      const gearUpStrike = !t.gearDown && !isRelaxed && !overWater;

      const bellyScrape = gearUpStrike && !hardImpact && !excessiveBank && !overWater;
      if (this.options.collisionDamage && (excessiveBank || hardImpact || (gearUpStrike && !bellyScrape))) {
        t.crashed = true;
        t.haptics.scrapeIntensity = 1.0;
        this.crashCooldown = 2.6;
        // v3: keep momentum and slide to rest
        t.velocity.y = 0;
        t.velocity.multiplyScalar(0.55);
        this.crashSliding = true;
        this.gearCompression = 0.25;
        return;
      }
      if (bellyScrape) {
        t.haptics.scrapeIntensity = clamp(0.6 + impactVertSpeed * 0.08, 0.6, 1.0);
        t.velocity.multiplyScalar(Math.max(0, 1 - dt * 3.2)); // rapid scrape decel
      }

      if (overWater) {
        // REALISTIC HYDROPLANING, BUOYANCY & WAVE BOBBING PHYSICS!
        t.surfaceType = 'water';
        const submergeDepth = minCenterY - t.position.y;
        const speedNorm = clamp(groundSpeed / 48, 0, 1);

        // Buoyancy + hydrodynamic planing lift pushes smoothly along wave surface
        const buoyancyAccel = submergeDepth * 26.0 + speedNorm * 4.2;
        t.velocity.y += (buoyancyAccel - t.velocity.y * 3.8) * dt;
        t.position.y = Math.max(effectiveSurfaceY + 0.48, t.position.y);

        // v3 slow-speed draft: below ~8 m/s the hull sinks a bit and drag rises
        if (groundSpeed < 8) {
          t.position.y = Math.max(effectiveSurfaceY + 0.30, t.position.y - dt * 0.35);
        }
        // Realistic water drag slows aircraft gently while skimming
        const waterDrag =
          0.42 + (t.airbrakeActive ? 0.95 : 0.0) + (t.gearDown ? 0.25 : 0.0) + (groundSpeed < 8 ? 0.85 : 0);
        t.velocity.x *= Math.max(0, 1 - waterDrag * dt);
        t.velocity.z *= Math.max(0, 1 - waterDrag * dt);

        // Gentle wave-bobbing pitch & roll stabilization on water
        this.tmpEuler.setFromQuaternion(t.quaternion, 'YXZ');
        const waveBob = Math.sin(this.turbulenceClock * 3.2) * 0.04;
        this.tmpEuler.z *= Math.max(0, 1 - dt * 5.0);
        this.tmpEuler.x = THREE.MathUtils.lerp(this.tmpEuler.x, 0.055 + waveBob, Math.min(1, dt * 4.5));
        t.quaternion.setFromEuler(this.tmpEuler);

        t.waterSkimIntensity = clamp(0.45 + speedNorm * 0.55 + submergeDepth * 0.3, 0.35, 1.0);
        t.onGround = speedNorm < 0.72;
        t.haptics.groundRollSpeedNorm = speedNorm * 0.58;

        if (!this.wasOnGround || (impactVertSpeed > 2.5 && this.scrapeCooldown <= 0)) {
          t.haptics.scrapeIntensity = clamp(0.38 + impactVertSpeed * 0.09, 0.38, 0.95);
          this.scrapeCooldown = 0.26;
        }
      } else {
        t.position.y = minCenterY;
        t.surfaceType = surfKind;

        if (!this.wasOnGround) {
          const tdForce = clamp(0.28 + (impactVertSpeed / 6.0) * 0.72, 0.28, 1.0);
          t.haptics.touchdownIntensity = tdForce;
          if (!t.gearDown || excessiveBank) {
            t.haptics.scrapeIntensity = clamp(0.6 + impactVertSpeed * 0.08, 0.6, 1.0);
          }
        }

        if (t.velocity.y < 0) t.velocity.y = 0;
        const verticalLiftAccel = liftAccel * this.tmpLiftDir.y;
        t.onGround = verticalLiftAccel < GRAVITY * 1.01;

        const rollNorm = clamp(groundSpeed / 55, 0, 1);
        t.haptics.groundRollSpeedNorm = isPaved ? rollNorm * 0.42 : rollNorm * 0.85;

        this.tmpEuler.setFromQuaternion(t.quaternion, 'YXZ');
        this.tmpEuler.z *= Math.max(0, 1 - dt * 8);
        this.tmpEuler.x = clamp(this.tmpEuler.x, -0.05, 0.24);
        t.quaternion.setFromEuler(this.tmpEuler);

        // Tire lateral grip removes most sideways slip while rolling.
        const fwdLen = Math.hypot(this.tmpForward.x, this.tmpForward.z);
        if (fwdLen > 0.01) {
          const ux = this.tmpForward.x / fwdLen;
          const uz = this.tmpForward.z / fwdLen;
          const forwardSpeed = Math.max(0, t.velocity.x * ux + t.velocity.z * uz);
          const lateralX = t.velocity.x - ux * forwardSpeed;
          const lateralZ = t.velocity.z - uz * forwardSpeed;
          const lateralGrip = isPaved ? 0.94 : 0.78;
          t.velocity.x = ux * forwardSpeed + lateralX * (1 - lateralGrip);
          t.velocity.z = uz * forwardSpeed + lateralZ * (1 - lateralGrip);
        }

        // Rolling/braking friction is mu * normal load, so lift unloads the gear near liftoff.
        const braking = t.airbrakeActive || t.throttle < 0.1;
        const frictionMu =
          surfKind === 'runway'
            ? braking
              ? 0.38
              : 0.025
            : surfKind === 'highway'
              ? braking
                ? 0.42
                : 0.04
              : braking
                ? 0.55
                : 0.12;
        const normalLoadFactor = clamp(1 - verticalLiftAccel / GRAVITY, 0, 1);
        const currentGroundSpeed = Math.hypot(t.velocity.x, t.velocity.z);
        if (currentGroundSpeed > 0.01) {
          const frictionDecel = frictionMu * GRAVITY * normalLoadFactor;
          const frictionScale = Math.max(0, 1 - (frictionDecel * dt) / currentGroundSpeed);
          t.velocity.x *= frictionScale;
          t.velocity.z *= frictionScale;
        }
        // v3 suspension: rest compression on ground, bounce on touchdown
        if (!this.wasOnGround && impactVertSpeed > 0.5) {
          this.gearCompression = clamp(0.08 + impactVertSpeed * 0.028, 0.08, 0.25);
          if (impactVertSpeed < 6) t.velocity.y = clamp(impactVertSpeed * 0.10, 0, 0.9);
        }
      }
    } else {
      t.onGround = false;
      t.surfaceType = 'air';
    }

    // v3 suspension decay toward resting compression / zero in air
    const targetComp = t.onGround ? 0.08 : 0;
    this.gearCompression += (targetComp - this.gearCompression) * Math.min(1, dt * 7);
    t.gearCompression = clamp(this.gearCompression, 0, 0.25);

    // v3 HARD ground-penetration clamp (landing sink bug fix) for all surfaces
    {
      const gc = t.gearDown ? 1.18 : 0.62;
      const isWaterSurf = surfKind === 'water' && waterY !== null;
      const minDraft = isWaterSurf ? 0.30 : 0;
      const hardMinY = isWaterSurf
        ? effectiveSurfaceY + minDraft
        : effectiveSurfaceY + gc - Math.min(this.gearCompression, 0.25);
      if (t.position.y < hardMinY) {
        t.position.y = hardMinY;
        if (t.velocity.y < 0) t.velocity.y = this.gearCompression > 0.12 ? Math.min(0.6, -t.velocity.y * 0.08) : 0;
      }
    }

    this.wasOnGround = t.onGround;

    this.tmpForward.set(0, 0, -1).applyQuaternion(t.quaternion).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(t.quaternion).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();
    this.computeAero(spec, windVelocity, weatherTurbulence);
    t.stalling = this.options.stallSimulation && !t.onGround && this.aeroStallDepth > 0.02;

    t.forward.copy(this.tmpForward);
    t.up.copy(this.tmpUp);
    t.airspeedMs = this.aeroAirspeed;
    t.airspeedKts = t.airspeedMs * KTS_PER_MS;
    t.altitudeM = t.position.y;
    t.altitudeFt = t.position.y * FT_PER_M;
    t.aglM = Math.max(0, t.position.y - effectiveSurfaceY);
    t.verticalSpeedFpm = t.velocity.y * FT_PER_M * 60;

    const flatHeadingRad = Math.atan2(this.tmpForward.x, -this.tmpForward.z);
    t.headingDeg = ((THREE.MathUtils.radToDeg(flatHeadingRad) % 360) + 360) % 360;
    t.pitchDeg = THREE.MathUtils.radToDeg(Math.asin(clamp(this.tmpForward.y, -1, 1)));
    t.rollDeg = THREE.MathUtils.radToDeg(-Math.asin(clamp(this.tmpRight.y, -1, 1)));
    t.gForce = t.onGround
      ? 1
      : clamp(this.aeroLiftForce / (spec.massKg * GRAVITY), -1, 5);
  }

  public recoverInAir(): void {
    const safeY = Math.max(this.telemetry.position.y + 220, 480);
    this.spawn({
      position: new THREE.Vector3(this.telemetry.position.x, safeY, this.telemetry.position.z),
      headingDeg: this.telemetry.headingDeg,
      pitchDeg: 2.0,
      airspeedKts: 108,
      throttle: 0.68,
      gearDown: true,
      onGround: false,
    });
  }
}
