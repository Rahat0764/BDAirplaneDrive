import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../aircraft/AircraftModel';
import {
  AircraftVariantId,
  BiomeId,
  ControlInputs,
  FlightAssistOptions,
  FlightTelemetry,
  IslandId,
} from '../types';
import { clamp, noise2D } from '../utils/noise';

const KTS_PER_MS = 1.94384;
const MS_PER_KTS = 1 / KTS_PER_MS;
const FT_PER_M = 3.28084;
const GRAVITY = 9.81;
const SEA_LEVEL_RHO = 1.225;
const SEA_LEVEL_TEMP_K = 288.15;
const PHYSICS_STEP = 1 / 120;
const TRIM_AOA_RAD = 0.014;

export interface SpawnPreset {
  position: THREE.Vector3;
  headingDeg: number;
  pitchDeg: number;
  airspeedKts: number;
  throttle: number;
  gearDown: boolean;
  onGround: boolean;
  fuelPercent?: number;
}

export class FlightPhysics {
  public readonly telemetry: FlightTelemetry;

  private options: FlightAssistOptions = {
    flightMode: 'assisted',
    altitudeAssist: false,
    autoTrim: true,
    coordinatedTurnAssist: true,
    collisionDamage: true,
    stallSimulation: true,
    regionalWeatherAuto: true,
    cameraShakeScale: 0.65,
  };

  private variant: AircraftVariantId = 'raptor';
  private smoothedPitchIn = 0;
  private smoothedRollIn = 0;
  private smoothedYawIn = 0;
  private spooledThrustNorm = 0;
  private spooledAfterburner = 0;
  private turbulenceClock = 0;
  private crashCooldown = 0;
  private wasOnGround = false;
  private scrapeCooldown = 0;
  private prevMach = 0;
  private tireSmokeDecay = 0;

  private angVelPitch = 0;
  private angVelRoll = 0;
  private angVelYaw = 0;
  private gearCompression = 0;
  private crashSliding = false;
  private navTargetWorldPos: THREE.Vector3 | null = null;
  private lastPhysicsStepMs = 0;

  // SI aerodynamic state (zero per-frame heap allocations)
  private aeroAirspeed = 0;
  private aeroTrueAirspeed = 0;
  private aeroGroundSpeed = 0;
  private aeroSoundSpeed = 340.29;
  private aeroMach = 0;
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
  private readonly tmpLevelUp = new THREE.Vector3();
  private readonly tmpLevelRight = new THREE.Vector3();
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
      position: new THREE.Vector3(-420, 27.26, 1560),
      quaternion: new THREE.Quaternion(),
      velocity: new THREE.Vector3(0, 0, 0),
      forward: new THREE.Vector3(0, 0, -1),
      right: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      airspeedMs: 0,
      airspeedKts: 0,
      trueAirspeedKts: 0,
      groundSpeedKts: 0,
      mach: 0,
      altitudeM: 27.26,
      altitudeFt: 27.26 * FT_PER_M,
      aglM: 1.26,
      verticalSpeedFpm: 0,
      headingDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
      aoaDeg: 0,
      sideslipDeg: 0,
      climbAngleDeg: 0,
      flightPathDir: new THREE.Vector3(0, 0, -1),
      latitudeDeg: 21.08,
      longitudeDeg: 92.16,
      throttle: 0,
      afterburnerActive: false,
      afterburnerAmount: 0,
      rpmNormalized: 0.22,
      fuelPercent: 100,
      engineFailed: false,
      gearDown: true,
      gearDeployAnim: 1.0,
      gearDamaged: false,
      flapStage: 0,
      flapAnim: 0,
      parkingBrake: false,
      elevatorTrim: 0,
      autopilot: {
        enabled: false,
        altitudeHold: true,
        targetAltitudeM: 1200,
        headingHold: true,
        targetHeadingDeg: 0,
        navToWaypoint: true,
        speedHold: true,
        targetSpeedKts: 360,
      },
      airbrakeActive: false,
      airbrakeAnim: 0.0,
      onGround: true,
      surfaceType: 'runway',
      stalling: false,
      overspeed: false,
      pullUpWarning: false,
      crashed: false,
      hullIntegrity: 100,
      cloudDensity: 0,
      waterSkimIntensity: 0,
      tireSmokeIntensity: 0,
      gForce: 1.0,
      aileronInput: 0,
      elevatorInput: 0,
      rudderInput: 0,
      gearCompression: 0.08,
      nearestAirbaseId: 'vgcb',
      nearestAirbaseIcao: 'VGCB',
      nearestAirbaseName: "Cox's Bazar Air Force Base",
      nearestAirbaseDistM: 0,
      activeBiome: 'tropical_bengal',
      sonicBoomJustTriggered: false,
      liftForceN: 0,
      dragForceN: 0,
      thrustForceN: 0,
      haptics: {
        touchdownIntensity: 0,
        scrapeIntensity: 0,
        groundRollSpeedNorm: 0,
        weaponFirePulse: 0,
        explosionPulse: 0,
      },
    };

    this.spawn({
      position: new THREE.Vector3(-420, 420, 1280),
      headingDeg: 0,
      pitchDeg: 2.0,
      airspeedKts: 320,
      throttle: 0.72,
      gearDown: false,
      onGround: false,
    });
  }

  public setVariant(variant: AircraftVariantId): void {
    this.variant = variant;
  }

  public getVariant(): AircraftVariantId {
    return this.variant;
  }

  public setAssistOptions(partial: Partial<FlightAssistOptions>): void {
    this.options = { ...this.options, ...partial };
  }

  public getAssistOptions(): FlightAssistOptions {
    return { ...this.options };
  }

  public setNavTarget(pos: THREE.Vector3 | null): void {
    this.navTargetWorldPos = pos ? pos.clone() : null;
  }

  public getLastPhysicsTimeMs(): number {
    return this.lastPhysicsStepMs;
  }

  public applyCombatDamage(amount: number): void {
    if (!this.options.collisionDamage) return;
    const t = this.telemetry;
    t.hullIntegrity = clamp(t.hullIntegrity - amount, 0, 100);
    t.haptics.explosionPulse = clamp(amount / 35, 0.35, 1.0);
    if (t.hullIntegrity <= 0) {
      t.crashed = true;
      this.crashCooldown = 2.8;
      this.crashSliding = true;
    } else if (t.hullIntegrity < 28 && this.options.flightMode === 'realistic') {
      t.engineFailed = true;
    }
  }

  public setEngineFailure(failed: boolean): void {
    this.telemetry.engineFailed = failed;
  }

  public toggleAutopilot(): boolean {
    const ap = this.telemetry.autopilot;
    ap.enabled = !ap.enabled;
    if (ap.enabled) {
      ap.targetAltitudeM = Math.max(180, Math.round(this.telemetry.altitudeM / 10) * 10);
      ap.targetHeadingDeg = Math.round(this.telemetry.headingDeg);
      const spec = AIRCRAFT_SPECS[this.variant];
      ap.targetSpeedKts = Math.max(
        spec.stallSpeedKts * 1.45,
        Math.min(spec.maxSpeedKts * 0.92, Math.round(this.telemetry.airspeedKts))
      );
    }
    return ap.enabled;
  }

  public cycleFlaps(): 0 | 1 | 2 {
    const next = ((this.telemetry.flapStage + 1) % 3) as 0 | 1 | 2;
    this.telemetry.flapStage = next;
    return next;
  }

  public updateGeoAndNearestBase(
    lat: number,
    lon: number,
    baseId: IslandId,
    icao: string,
    name: string,
    distM: number,
    biome: BiomeId
  ): void {
    const t = this.telemetry;
    t.latitudeDeg = lat;
    t.longitudeDeg = lon;
    t.nearestAirbaseId = baseId;
    t.nearestAirbaseIcao = icao;
    t.nearestAirbaseName = name;
    t.nearestAirbaseDistM = distM;
    t.activeBiome = biome;
  }

  /**
   * Computes full-circle signed bank angle [-PI, +PI] around forward axis without asin 90-deg ambiguity!
   * Positive = Right wing down (Right bank); Negative = Left wing down (Left bank).
   */
  private computeTrueBankRad(): number {
    this.tmpLevelUp
      .copy(this.worldUp)
      .addScaledVector(this.tmpForward, -this.tmpForward.y);
    const lenSq = this.tmpLevelUp.lengthSq();
    if (lenSq < 1e-5) return 0;
    this.tmpLevelUp.divideScalar(Math.sqrt(lenSq));
    this.tmpLevelRight.crossVectors(this.tmpForward, this.tmpLevelUp).normalize();
    const sinBank = -this.tmpRight.dot(this.tmpLevelUp);
    const cosBank = this.tmpRight.dot(this.tmpLevelRight);
    return Math.atan2(sinBank, cosBank);
  }

  private computeAero(
    spec: (typeof AIRCRAFT_SPECS)[AircraftVariantId],
    windVelocity: THREE.Vector3 | undefined,
    weatherTurbulence: number
  ): void {
    const t = this.telemetry;

    this.tmpAirVel.copy(t.velocity);
    if (windVelocity) this.tmpAirVel.sub(windVelocity);

    const gustScale = weatherTurbulence * 2.4 + t.cloudDensity * 1.25;
    if (gustScale > 0.001 && !t.onGround) {
      this.tmpAirVel.x += noise2D(this.turbulenceClock * 1.31, 12.3) * gustScale;
      this.tmpAirVel.y += noise2D(this.turbulenceClock * 1.73, 6.8) * gustScale * 0.36;
      this.tmpAirVel.z += noise2D(this.turbulenceClock * 1.13, 21.6) * gustScale;
    }

    this.aeroGroundSpeed = Math.hypot(t.velocity.x, t.velocity.z);
    this.aeroTrueAirspeed = this.tmpAirVel.length();
    if (this.aeroTrueAirspeed > 0.1) {
      this.tmpVelDir.copy(this.tmpAirVel).divideScalar(this.aeroTrueAirspeed);
    } else {
      this.tmpVelDir.copy(this.tmpForward);
    }

    // ISA atmosphere model up to 18,000 m (troposphere + lower stratosphere)
    const altitude = clamp(t.position.y, 0, 18000);
    const tempK =
      altitude <= 11000
        ? SEA_LEVEL_TEMP_K - 0.0065 * altitude
        : 216.65;
    this.aeroSoundSpeed = Math.sqrt(1.4 * 287.05 * tempK);
    this.aeroRho =
      altitude <= 11000
        ? SEA_LEVEL_RHO * Math.pow(tempK / SEA_LEVEL_TEMP_K, 4.2561)
        : 0.3639 * Math.exp(-(altitude - 11000) / 6341.6);

    // Indicated Airspeed (IAS) scales with sqrt(rho / rho0); TAS is true velocity through air
    this.aeroAirspeed = this.aeroTrueAirspeed * Math.sqrt(this.aeroRho / SEA_LEVEL_RHO);
    this.aeroMach = this.aeroTrueAirspeed / Math.max(this.aeroSoundSpeed, 200);
    this.aeroQ = 0.5 * this.aeroRho * this.aeroTrueAirspeed * this.aeroTrueAirspeed;

    const u = this.tmpAirVel.dot(this.tmpForward);
    const vRight = this.tmpAirVel.dot(this.tmpRight);
    const wUp = this.tmpAirVel.dot(this.tmpUp);
    this.aeroAoA = clamp(Math.atan2(-wUp, Math.max(u, 0.2)), -1.15, 1.15);
    this.aeroBeta = Math.asin(clamp(vRight / Math.max(this.aeroTrueAirspeed, 0.2), -1, 1));

    // Flaps increase camber lift (CL0 & CLmax) and add drag
    const flapFrac = t.flapAnim; // 0..1
    const effCl0 = spec.cl0 + flapFrac * 0.44;
    const effClMax = spec.clMax + flapFrac * 0.52;

    this.aeroStallSpeed = Math.sqrt(
      (2 * spec.massKg * GRAVITY) / Math.max(this.aeroRho * spec.wingAreaM2 * effClMax, 0.001)
    );

    const criticalAoA = (effClMax - effCl0) / spec.clAlphaPerRad;
    const negativeCriticalAoA = (effClMax * 0.62 + effCl0) / spec.clAlphaPerRad;
    let cl = effCl0 + spec.clAlphaPerRad * this.aeroAoA;
    if (this.aeroAoA > criticalAoA) {
      cl = effClMax - Math.min(0.75, (this.aeroAoA - criticalAoA) * 2.4);
    } else if (this.aeroAoA < -negativeCriticalAoA) {
      cl = -effClMax * 0.62 + Math.min(0.45, (-this.aeroAoA - negativeCriticalAoA) * 1.8);
    }

    const speedStallDepth = clamp(
      (this.aeroStallSpeed - this.aeroTrueAirspeed) / Math.max(this.aeroStallSpeed * 0.32, 1),
      0,
      1
    );
    const aoaStallDepth = clamp(
      Math.max(
        (this.aeroAoA - criticalAoA) / 0.14,
        (-this.aeroAoA - negativeCriticalAoA) / 0.14
      ),
      0,
      1
    );
    this.aeroStallDepth = Math.max(speedStallDepth, aoaStallDepth);

    // Wing-in-ground effect within 1 wingspan of surface
    let geLiftFactor = 1;
    let geInducedFactor = 1;
    if (this.lastSurfaceY !== null) {
      const heightAboveSurface = t.position.y - this.lastSurfaceY;
      if (heightAboveSurface > 0 && heightAboveSurface < spec.wingSpan) {
        const geAmount = 1 - heightAboveSurface / spec.wingSpan;
        geLiftFactor = 1 + 0.16 * geAmount;
        geInducedFactor = 1 - 0.42 * geAmount;
      }
    }

    // Damage penalty reduces wing efficiency
    const healthFactor = 0.72 + 0.28 * (t.hullIntegrity / 100);
    this.aeroCL = cl * geLiftFactor * healthFactor;

    const aspectRatio = (spec.wingSpan * spec.wingSpan) / spec.wingAreaM2;
    const inducedK = 1 / (Math.PI * aspectRatio * spec.oswaldEfficiency);

    // Transonic wave drag rise near Mach 0.92..1.18 (smaller on swept stealth fighters, steep on subsonic planes)
    let waveDrag = 0;
    if (this.aeroMach > 0.84) {
      const mExcess = this.aeroMach - 0.84;
      const peakShape = Math.exp(-Math.pow((this.aeroMach - 1.04) / 0.18, 2));
      const waveCoeff = spec.isFighter ? 0.016 : 0.11;
      waveDrag = waveCoeff * (peakShape + mExcess * 0.35);
    }

    this.aeroCD =
      spec.cd0 +
      inducedK * this.aeroCL * this.aeroCL * geInducedFactor +
      flapFrac * 0.044 +
      t.gearDeployAnim * (t.gearDamaged ? 0.032 : 0.016) +
      t.airbrakeAnim * (spec.isFighter ? 0.085 : 0.06) +
      waveDrag +
      this.aeroStallDepth * this.aeroStallDepth * 0.18 +
      this.aeroBeta * this.aeroBeta * 0.24;

    this.aeroLiftForce = this.aeroQ * spec.wingAreaM2 * this.aeroCL;
    this.aeroDragForce = this.aeroQ * spec.wingAreaM2 * this.aeroCD;
    this.aeroSideForce = -this.aeroQ * spec.wingAreaM2 * 0.62 * this.aeroBeta;

    // Propulsion: Turbofan / Afterburner Jet vs Propeller
    if (t.engineFailed || t.fuelPercent <= 0) {
      this.aeroThrustForce = 0;
    } else if (spec.isJet) {
      // Altitude air density scaling + supersonic inlet ram recovery for fighters
      const rhoRatio = Math.pow(this.aeroRho / SEA_LEVEL_RHO, spec.isFighter ? 0.52 : 0.72);
      const ramRecovery = spec.isFighter ? 1 + clamp(this.aeroMach, 0, 1.8) * 0.22 : 1.0;
      const dryThrust = this.spooledThrustNorm * spec.maxStaticThrustN;
      const abDelta = Math.max(0, spec.afterburnerThrustN - spec.maxStaticThrustN);
      const wetBoost = spec.hasAfterburner ? this.spooledAfterburner * abDelta : 0;
      this.aeroThrustForce = (dryThrust + wetBoost) * rhoRatio * ramRecovery * healthFactor;
    } else {
      const rhoRatio = Math.pow(this.aeroRho / SEA_LEVEL_RHO, 0.78);
      const propThrust =
        (spec.propEfficiency * spec.enginePowerW * rhoRatio) / Math.max(this.aeroTrueAirspeed, 9);
      this.aeroThrustForce =
        this.spooledThrustNorm * Math.min(spec.maxStaticThrustN, propThrust) * healthFactor;
    }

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
    t.right.set(1, 0, 0).applyQuaternion(t.quaternion).normalize();
    t.up.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();

    const speedMs = preset.airspeedKts * MS_PER_KTS;
    if (preset.onGround) {
      t.velocity.copy(t.forward).multiplyScalar(speedMs);
    } else {
      this.tmpVec
        .copy(t.forward)
        .multiplyScalar(Math.cos(TRIM_AOA_RAD))
        .addScaledVector(t.up, -Math.sin(TRIM_AOA_RAD))
        .normalize();
      t.velocity.copy(this.tmpVec).multiplyScalar(speedMs);
    }

    t.airspeedMs = speedMs;
    t.airspeedKts = preset.airspeedKts;
    t.trueAirspeedKts = preset.airspeedKts;
    t.groundSpeedKts = preset.airspeedKts;
    t.mach = speedMs / 340.29;
    t.altitudeM = preset.position.y;
    t.altitudeFt = preset.position.y * FT_PER_M;
    t.verticalSpeedFpm = 0;
    t.headingDeg = ((preset.headingDeg % 360) + 360) % 360;
    t.pitchDeg = preset.pitchDeg;
    t.rollDeg = 0;
    t.aoaDeg = 0;
    t.sideslipDeg = 0;
    t.climbAngleDeg = preset.pitchDeg;
    t.flightPathDir.copy(t.forward);
    t.throttle = preset.throttle;
    t.afterburnerActive = false;
    t.afterburnerAmount = 0;
    t.rpmNormalized = clamp(0.22 + preset.throttle * 0.78, 0, 1);
    t.fuelPercent = preset.fuelPercent ?? 100;
    t.engineFailed = false;
    t.gearDown = preset.gearDown;
    t.gearDeployAnim = preset.gearDown ? 1.0 : 0.0;
    t.gearDamaged = false;
    t.flapStage = preset.onGround ? 1 : 0;
    t.flapAnim = preset.onGround ? 0.45 : 0;
    t.parkingBrake = false;
    t.elevatorTrim = 0;
    t.autopilot.enabled = false;
    t.airbrakeActive = false;
    t.airbrakeAnim = 0;
    t.onGround = preset.onGround;
    t.surfaceType = preset.onGround ? 'runway' : 'air';
    t.stalling = false;
    t.overspeed = false;
    t.pullUpWarning = false;
    t.crashed = false;
    t.hullIntegrity = 100;
    t.waterSkimIntensity = 0;
    t.tireSmokeIntensity = 0;
    t.gForce = 1.0;
    t.sonicBoomJustTriggered = false;
    t.haptics.touchdownIntensity = 0;
    t.haptics.scrapeIntensity = 0;
    t.haptics.groundRollSpeedNorm = 0;
    t.haptics.weaponFirePulse = 0;
    t.haptics.explosionPulse = 0;

    this.wasOnGround = preset.onGround;
    this.smoothedPitchIn = 0;
    this.smoothedRollIn = 0;
    this.smoothedYawIn = 0;
    this.spooledThrustNorm = preset.throttle;
    this.spooledAfterburner = 0;
    this.angVelPitch = 0;
    this.angVelRoll = 0;
    this.angVelYaw = 0;
    this.gearCompression = preset.onGround ? 0.08 : 0;
    t.gearCompression = this.gearCompression;
    this.crashSliding = false;
    this.crashCooldown = 0;
    this.lastSurfaceY = null;
    this.prevMach = t.mach;
    this.tireSmokeDecay = 0;
    this.aeroAirspeed = speedMs;
    this.aeroTrueAirspeed = speedMs;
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
    classifySurface: (
      x: number,
      z: number
    ) => 'runway' | 'carrier' | 'highway' | 'water' | 'terrain',
    cloudDensity: number,
    weatherTurbulence = 0,
    windVelocity?: THREE.Vector3
  ): void {
    const t0 = performance.now();
    const frameDt = Math.min(rawDt, 0.05);
    const steps = Math.max(1, Math.min(6, Math.ceil(frameDt / PHYSICS_STEP)));
    const stepDt = frameDt / steps;
    const t = this.telemetry;

    t.haptics.touchdownIntensity = 0;
    t.haptics.scrapeIntensity = 0;
    t.haptics.groundRollSpeedNorm = 0;
    t.sonicBoomJustTriggered = false;

    let frameTouchdown = 0;
    let frameScrape = 0;
    let frameGroundRoll = 0;
    let frameSonicBoom = false;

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
      if (t.sonicBoomJustTriggered) frameSonicBoom = true;
      if (t.crashed) break;
    }

    t.haptics.touchdownIntensity = frameTouchdown;
    t.haptics.scrapeIntensity = frameScrape;
    t.haptics.groundRollSpeedNorm = frameGroundRoll;
    t.sonicBoomJustTriggered = frameSonicBoom;
    this.lastPhysicsStepMs = performance.now() - t0;
  }

  private stepOnce(
    dt: number,
    inputs: ControlInputs,
    getTerrainHeight: (x: number, z: number) => number,
    getWaterSurfaceHeight: (x: number, z: number) => number | null,
    classifySurface: (
      x: number,
      z: number
    ) => 'runway' | 'carrier' | 'highway' | 'water' | 'terrain',
    cloudDensity: number,
    weatherTurbulence: number,
    windVelocity: THREE.Vector3 | undefined,
    allowToggle: boolean
  ): void {
    const t = this.telemetry;
    const spec = AIRCRAFT_SPECS[this.variant];
    const mode = this.options.flightMode;
    const isArcade = mode === 'arcade';
    const isAssisted = mode === 'assisted';
    const isFbwProtected = isArcade || isAssisted;

    t.haptics.groundRollSpeedNorm = 0;
    t.waterSkimIntensity = 0;
    if (this.scrapeCooldown > 0) this.scrapeCooldown -= dt;
    if (this.tireSmokeDecay > 0) this.tireSmokeDecay = Math.max(0, this.tireSmokeDecay - dt * 1.4);
    t.tireSmokeIntensity = this.tireSmokeDecay;
    t.cloudDensity = cloudDensity;

    if (t.crashed) {
      this.crashCooldown -= dt;
      if (this.crashSliding) {
        const surfY = getTerrainHeight(t.position.x, t.position.z);
        const wY = getWaterSurfaceHeight(t.position.x, t.position.z);
        const effY = wY !== null ? Math.max(surfY, wY) : Math.max(0, surfY);
        this.lastSurfaceY = effY;
        t.velocity.multiplyScalar(Math.max(0, 1 - 2.2 * dt));
        if (t.velocity.y < 0) t.velocity.y = 0;
        t.position.addScaledVector(t.velocity, dt);
        const minY = effY + (t.gearDown ? 1.24 : 0.65) - Math.min(this.gearCompression, 0.25);
        if (t.position.y < minY) t.position.y = minY;
        t.airspeedMs = t.velocity.length();
        t.airspeedKts = t.airspeedMs * KTS_PER_MS;
        if (t.velocity.lengthSq() < 0.25) {
          t.velocity.set(0, 0, 0);
          this.crashSliding = false;
        }
      }
      if (inputs.resetAircraft || this.crashCooldown <= 0) {
        this.recoverInAir();
      }
      return;
    }

    // One-shot system toggles
    if (allowToggle) {
      if (inputs.toggleGear && !t.onGround && !t.gearDamaged) {
        t.gearDown = !t.gearDown;
      }
      if (inputs.cycleFlaps) {
        this.cycleFlaps();
      }
      if (inputs.toggleParkingBrake) {
        t.parkingBrake = !t.parkingBrake;
      }
      if (inputs.toggleAutopilot) {
        this.toggleAutopilot();
      }
    }

    if (inputs.trimDelta) {
      t.elevatorTrim = clamp(t.elevatorTrim + inputs.trimDelta * dt * 0.35, -1, 1);
    }

    // Smooth mechanical surface animations
    const targetGear = t.gearDown ? 1.0 : 0.0;
    t.gearDeployAnim += (targetGear - t.gearDeployAnim) * Math.min(1, dt * 2.8);

    const targetFlap = t.flapStage === 0 ? 0 : t.flapStage === 1 ? 0.45 : 1.0;
    t.flapAnim += (targetFlap - t.flapAnim) * Math.min(1, dt * 2.4);

    t.airbrakeActive = inputs.airbrake;
    const targetBrake = t.airbrakeActive ? 1.0 : 0.0;
    t.airbrakeAnim += (targetBrake - t.airbrakeAnim) * Math.min(1, dt * 6.0);

    // Throttle & Autopilot Speed Hold
    if (inputs.throttleDirect !== null) {
      t.throttle = clamp(inputs.throttleDirect, 0, 1);
    } else if (Math.abs(inputs.throttleDelta) > 0.001) {
      t.throttle = clamp(t.throttle + inputs.throttleDelta * dt * 0.65, 0, 1);
      if (t.parkingBrake && t.throttle > 0.5) {
        t.parkingBrake = false; // Auto-release parking brake on takeoff power push
      }
    } else if (t.autopilot.enabled && t.autopilot.speedHold && !t.onGround) {
      const spdErr = t.autopilot.targetSpeedKts - t.airspeedKts;
      t.throttle = clamp(t.throttle + clamp(spdErr * 0.012, -0.35, 0.35) * dt, 0.15, 0.96);
    }

    // Afterburner Thruster activation (fighter jets only)
    const abRequested =
      spec.hasAfterburner &&
      !t.engineFailed &&
      t.fuelPercent > 0 &&
      (inputs.afterburner || t.throttle > 0.88);
    t.afterburnerActive = abRequested;
    const targetAb = abRequested
      ? inputs.afterburner
        ? 1.0
        : clamp((t.throttle - 0.88) / 0.12, 0, 1)
      : 0.0;

    // Realistic turbine/prop spool lag (gradual acceleration, never instant velocity snap!)
    const spoolRate = spec.isFighter ? 2.6 : spec.isJet ? 1.5 : 3.2;
    this.spooledThrustNorm += (t.throttle - this.spooledThrustNorm) * Math.min(1, dt * spoolRate);
    this.spooledAfterburner += (targetAb - this.spooledAfterburner) * Math.min(1, dt * 3.8);
    t.afterburnerAmount = this.spooledAfterburner;

    const targetRpm = t.engineFailed || t.fuelPercent <= 0
      ? 0.04
      : clamp(
          0.22 + this.spooledThrustNorm * 0.78 + this.spooledAfterburner * 0.18,
          0.18,
          1.18
        );
    t.rpmNormalized += (targetRpm - t.rpmNormalized) * Math.min(1, dt * 3.8);

    // Fuel burn & Ground Runway Refuel/Repair
    if (!isArcade && !t.engineFailed && t.fuelPercent > 0) {
      const abFuelMult = 1 + this.spooledAfterburner * 2.4;
      const burnKg =
        spec.fuelBurnRateKgPerSec * (0.18 + 0.82 * this.spooledThrustNorm) * abFuelMult * dt;
      t.fuelPercent = Math.max(0, t.fuelPercent - (burnKg / Math.max(spec.fuelCapacityKg, 1)) * 100);
    }
    if (
      t.onGround &&
      (t.surfaceType === 'runway' || t.surfaceType === 'carrier') &&
      this.aeroGroundSpeed < 2.2
    ) {
      t.fuelPercent = Math.min(100, t.fuelPercent + dt * 18);
      t.hullIntegrity = Math.min(100, t.hullIntegrity + dt * 12);
      if (t.hullIntegrity > 50) {
        t.gearDamaged = false;
        t.engineFailed = false;
      }
    }

    // Current orientation basis
    this.tmpForward.set(0, 0, -1).applyQuaternion(t.quaternion).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(t.quaternion).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();

    const currentPitchRad = Math.asin(clamp(this.tmpForward.y, -1, 1));
    const currentBankRad = this.computeTrueBankRad();

    // Autopilot Flight Director (yields smoothly when pilot moves stick > 0.25)
    let cmdPitchIn = inputs.pitch;
    let cmdRollIn = inputs.roll;
    const manualStickMag = Math.max(Math.abs(inputs.pitch), Math.abs(inputs.roll));
    if (t.autopilot.enabled && !t.onGround && manualStickMag < 0.25) {
      if (t.autopilot.altitudeHold) {
        const altErr = t.autopilot.targetAltitudeM - t.position.y;
        const desiredClimbRad = clamp(altErr * 0.0022, -0.22, 0.26);
        cmdPitchIn = clamp((desiredClimbRad - currentPitchRad) * 2.6, -0.65, 0.75);
      }
      if (t.autopilot.headingHold || t.autopilot.navToWaypoint) {
        let targetHdg = t.autopilot.targetHeadingDeg;
        if (t.autopilot.navToWaypoint && this.navTargetWorldPos) {
          const dx = this.navTargetWorldPos.x - t.position.x;
          const dz = this.navTargetWorldPos.z - t.position.z;
          if (dx * dx + dz * dz > 40000) {
            targetHdg = ((THREE.MathUtils.radToDeg(Math.atan2(dx, -dz)) % 360) + 360) % 360;
            t.autopilot.targetHeadingDeg = Math.round(targetHdg);
          }
        }
        let hdgDiff = ((targetHdg - t.headingDeg + 540) % 360) - 180;
        hdgDiff = clamp(hdgDiff, -90, 90);
        if (isFbwProtected) {
          cmdRollIn = clamp(hdgDiff / 38, -0.72, 0.72);
        } else {
          const desiredBank = THREE.MathUtils.degToRad(clamp(hdgDiff * 0.9, -42, 42));
          cmdRollIn = clamp((desiredBank - currentBankRad) * 1.8, -0.65, 0.65);
        }
      }
    } else if (t.autopilot.enabled && manualStickMag > 0.55) {
      t.autopilot.enabled = false; // Crisp manual stick disconnect
    }

    // Actuator smoothing + servo rate limit
    const lagRate = isArcade ? 9.5 : isAssisted ? 6.4 : 4.9;
    const maxServoRate = isArcade ? 5.2 : isAssisted ? 3.4 : 2.7;
    const actuate = (cur: number, target: number) => {
      let step = (target - cur) * Math.min(1, dt * lagRate);
      const lim = maxServoRate * dt;
      step = clamp(step, -lim, lim);
      return cur + step;
    };
    this.smoothedPitchIn = actuate(this.smoothedPitchIn, cmdPitchIn);
    this.smoothedRollIn = actuate(this.smoothedRollIn, cmdRollIn);
    this.smoothedYawIn = actuate(this.smoothedYawIn, inputs.yaw);

    t.aileronInput = this.smoothedRollIn;
    t.elevatorInput = this.smoothedPitchIn;
    t.rudderInput = this.smoothedYawIn;

    const stallMs = spec.stallSpeedKts * MS_PER_KTS;
    const maxMs =
      (spec.hasAfterburner ? spec.afterburnerMaxKts : spec.maxSpeedKts) * MS_PER_KTS;
    this.computeAero(spec, windVelocity, weatherTurbulence);

    // Dynamic-pressure control surface authority (compressibility stiffening at high Mach)
    const qRef = 0.5 * SEA_LEVEL_RHO * Math.max(stallMs * 1.15, 25) ** 2;
    const lowSpeedWash =
      this.spooledThrustNorm * 320 * clamp(1 - this.aeroTrueAirspeed / Math.max(stallMs * 1.3, 1), 0, 1);
    const machStiffen = 1 / (1 + Math.max(0, this.aeroMach - 0.85) * 0.42);
    const damageCtrlScale = 0.65 + 0.35 * (t.hullIntegrity / 100);
    const authority =
      clamp((this.aeroQ + lowSpeedWash) / Math.max(qRef, 1), 0.24, 1.38) *
      machStiffen *
      damageCtrlScale;

    let pitchRateCmd = 0;
    let rollRateBodyZ = 0;
    let yawRateBodyY = -this.smoothedYawIn * spec.yawRate * authority;

    if (isFbwProtected && !t.onGround) {
      // =========================================================================
      // DIGITAL FLY-BY-WIRE ENVELOPE COMPUTER (Metalstorm / Sky Gamblers / F-16)
      // - Steer Left/Right => Crisp Bank-Angle Command up to maxBankRad (NO flipping upside down!)
      // - Push Up/Down => Smooth G-Limited Pitch Command with Attitude Envelope (-64°..+74°)
      // - Automatic Coordinated Turn Yaw + Bank G-Compensation so turns don't dive into the sea!
      // =========================================================================
      const maxBankDeg = spec.isFighter ? (isArcade ? 58 : 62) : 45;
      const maxBankRad = THREE.MathUtils.degToRad(maxBankDeg);

      if (inputs.barrelRollDir !== 0) {
        // Explicit Alt+A/D evasive 360° barrel roll override
        rollRateBodyZ = -inputs.barrelRollDir * spec.rollRate * 1.25;
      } else {
        const targetBankRad = this.smoothedRollIn * maxBankRad;
        const bankErr = targetBankRad - currentBankRad;
        const kpBank = spec.isFighter ? 4.2 : 3.1;
        const desiredBankRate = clamp(
          bankErr * kpBank,
          -spec.rollRate * 1.05,
          spec.rollRate * 1.05
        );
        // Remember: around local +Z, angVelRoll_Z = -d(bankRad)/dt!
        rollRateBodyZ = -desiredBankRate - this.angVelRoll * 0.22;
      }

      // Pitch Envelope Protection & Alpha/G Limiter
      const maxClimbRad = THREE.MathUtils.degToRad(spec.isFighter ? 74 : 46);
      const maxDiveRad = THREE.MathUtils.degToRad(spec.isFighter ? -64 : -42);

      // v4.1: progressive pitch curve + rate damping for a smooth, weighty
      // climb/dive transition instead of an abrupt nose snap.
      const pitchCurve =
        Math.sign(this.smoothedPitchIn) *
        Math.pow(Math.abs(this.smoothedPitchIn), 1.18);
      let pitchAuthority =
        pitchCurve * spec.pitchRate * authority - this.angVelPitch * 0.16;

      // Level-turn horizon support when banked with neutral pitch stick (neither climbs to 40° nor dives!)
      if (Math.abs(currentBankRad) > 0.08 && Math.abs(this.smoothedPitchIn) < 0.12) {
        const levelTurnPitch = 0.045;
        pitchAuthority += clamp((levelTurnPitch - currentPitchRad) * 1.6, -0.28, 0.34);
      }

      // Auto-level gentle pitch damping when stick is neutral in Arcade / Altitude Assist
      if (Math.abs(cmdPitchIn) < 0.06 && (isArcade || this.options.altitudeAssist)) {
        const cruisePitch = 0.022;
        pitchAuthority += clamp((cruisePitch - currentPitchRad) * 1.15, -0.45, 0.45);
      }

      // Soft pitch ceiling & floor arrestors (zero chance of looping past ±90° inverted!)
      if (pitchAuthority > 0 && currentPitchRad > maxClimbRad * 0.72) {
        const rem = clamp((maxClimbRad - currentPitchRad) / (maxClimbRad * 0.28), 0, 1);
        pitchAuthority *= rem;
      } else if (pitchAuthority < 0 && currentPitchRad < maxDiveRad * 0.72) {
        const rem = clamp((currentPitchRad - maxDiveRad) / (-maxDiveRad * 0.28), 0, 1);
        pitchAuthority *= rem;
      }
      if (currentPitchRad > maxClimbRad) {
        pitchAuthority -= (currentPitchRad - maxClimbRad) * 2.8;
      } else if (currentPitchRad < maxDiveRad) {
        pitchAuthority += (maxDiveRad - currentPitchRad) * 2.8;
      }

      // Structural G-Limiter protection
      const currentG = this.aeroLiftForce / (spec.massKg * GRAVITY);
      if (pitchAuthority > 0 && currentG > spec.maxG * 0.94) {
        pitchAuthority *= clamp(1 - (currentG - spec.maxG * 0.94) * 0.6, -0.1, 1);
      }

      pitchRateCmd = pitchAuthority + t.elevatorTrim * 0.25;

      // Assisted trim (Assisted mode + autoTrim option only): with the stick
      // centred, wings near level and no stall, the FBW slowly re-trims for
      // hands-off level flight. elevatorTrim acts as a pitch-rate offset
      // (x0.25 rad/s per unit), so the level-holding trim is -pitch*3.6,
      // eased in at 0.25/s so it never fights the pilot. Frozen while the
      // pilot is pitching, banked, stalling, on autopilot or on the ground.
      // Realistic keeps fully manual trim; Arcade already has auto-level.
      if (
        isAssisted &&
        this.options.autoTrim &&
        !t.onGround &&
        !t.autopilot.enabled &&
        !t.stalling &&
        Math.abs(cmdPitchIn) < 0.06 &&
        Math.abs(currentBankRad) < 0.15 &&
        Math.abs(currentPitchRad) > 0.02
      ) {
        const targetTrim = clamp(-currentPitchRad * 3.6, -1, 1);
        const trimStep = clamp(targetTrim - t.elevatorTrim, -0.25 * dt, 0.25 * dt);
        t.elevatorTrim = clamp(t.elevatorTrim + trimStep, -1, 1);
      }

      // Coordinated banked turn heading rotation around World Up
      if (this.options.coordinatedTurnAssist || isArcade) {
        const effSpeed = Math.max(this.aeroTrueAirspeed, 32);
        const turnRateWorld =
          -Math.tan(clamp(currentBankRad, -1.22, 1.22)) *
          (GRAVITY / effSpeed) *
          (isArcade ? 0.95 : 0.62);
        const worldTurnQuat = this.tmpQuat.setFromAxisAngle(this.worldUp, turnRateWorld * dt);
        t.quaternion.premultiply(worldTurnQuat);
      }
      // Slip damping on yaw
      yawRateBodyY += clamp(-this.aeroBeta * 1.4, -0.5, 0.5);
    } else if (!t.onGround) {
      // =========================================================================
      // REALISTIC 6-DOF SIMULATION MODE (Unrestricted 360° Aerobatics + Manual Trim)
      // =========================================================================
      const pitchCurveReal =
        Math.sign(this.smoothedPitchIn) *
        Math.pow(Math.abs(this.smoothedPitchIn), 1.15);
      pitchRateCmd =
        (pitchCurveReal + t.elevatorTrim * 0.45) * spec.pitchRate * authority;
      rollRateBodyZ = -this.smoothedRollIn * spec.rollRate * authority;

      // Natural weathercock & AoA aerodynamic restoring moments + rate damping
      yawRateBodyY += this.smoothedRollIn * 0.11 * authority; // adverse yaw
      pitchRateCmd += clamp((TRIM_AOA_RAD - this.aeroAoA) * 1.65, -0.7, 0.7);
      pitchRateCmd -= this.angVelPitch * 0.24;
      yawRateBodyY += clamp(-this.aeroBeta * 1.35, -0.7, 0.7);
      yawRateBodyY -= this.angVelYaw * 0.22;
      rollRateBodyZ += clamp(this.aeroBeta * 0.45, -0.3, 0.3);
    } else {
      // ON-GROUND NOSEWHEEL STEERING & ROTATION
      const steerFade =
        clamp(this.aeroGroundSpeed / 6, 0, 1) *
        clamp(1.25 - this.aeroGroundSpeed / 68, 0.22, 1);
      const groundSteer =
        (-this.smoothedYawIn - this.smoothedRollIn * 0.72) * 1.05 * steerFade;
      const steerQuat = this.tmpQuat.setFromAxisAngle(this.worldUp, groundSteer * dt);
      t.quaternion.premultiply(steerQuat);

      pitchRateCmd = Math.max(-0.16, this.smoothedPitchIn * spec.pitchRate * authority * 0.72);
      rollRateBodyZ = 0;
      yawRateBodyY = 0;
    }

    // Atmospheric & In-Cloud Turbulence
    this.turbulenceClock += dt * (0.55 + cloudDensity * 0.85 + weatherTurbulence * 0.75);
    const turbScale =
      (isArcade ? 0.012 : isAssisted ? 0.028 : 0.048) *
      (1.0 + cloudDensity * 1.45 + weatherTurbulence * 1.75) *
      clamp(this.aeroTrueAirspeed / 55, 0, 1);
    const turbRoll = noise2D(this.turbulenceClock, 1.7) * turbScale;
    const turbPitch = noise2D(this.turbulenceClock, 9.3) * turbScale * 0.65;

    // Stall behavior (nose-down pitch break + buffet roll)
    t.stalling =
      this.options.stallSimulation &&
      !isArcade &&
      !t.onGround &&
      this.aeroStallDepth > 0.04;
    if (t.stalling) {
      pitchRateCmd -= this.aeroStallDepth * (isAssisted ? 0.42 : 0.88);
      if (!isFbwProtected) {
        rollRateBodyZ +=
          noise2D(this.turbulenceClock * 3.5, 4.2) * this.aeroStallDepth * 0.35;
      }
    }

    // Smooth angular inertia integration
    const pitchBlend = Math.min(
      1,
      dt * (isArcade ? 9.5 : clamp(2.7 + this.aeroQ / 340, 2.7, 6.8))
    );
    const rollBlend = Math.min(
      1,
      dt * (isArcade ? 14 : clamp(4.2 + this.aeroQ / 220, 4.2, 11.0))
    );
    const yawBlend = Math.min(
      1,
      dt * (isArcade ? 12 : clamp(2.8 + this.aeroQ / 300, 2.8, 7.5))
    );
    this.angVelPitch += (pitchRateCmd - this.angVelPitch) * pitchBlend;
    this.angVelRoll += (rollRateBodyZ - this.angVelRoll) * rollBlend;
    this.angVelYaw += (yawRateBodyY - this.angVelYaw) * yawBlend;

    const qPitch = this.tmpQuat.setFromAxisAngle(
      this.axisX,
      (this.angVelPitch + turbPitch) * dt
    );
    t.quaternion.multiply(qPitch);
    const qYaw = this.tmpQuat2.setFromAxisAngle(this.axisY, this.angVelYaw * dt);
    t.quaternion.multiply(qYaw);
    const qRoll = this.tmpQuat3.setFromAxisAngle(
      this.axisZ,
      (this.angVelRoll + turbRoll) * dt
    );
    t.quaternion.multiply(qRoll).normalize();

    this.tmpForward.set(0, 0, -1).applyQuaternion(t.quaternion).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(t.quaternion).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();

    this.computeAero(spec, windVelocity, weatherTurbulence);

    // Arcade stall-prevention lift assist
    if (isArcade && !t.onGround && this.spooledThrustNorm > 0.25) {
      const assistedLift =
        spec.massKg *
        GRAVITY *
        clamp(this.aeroTrueAirspeed / Math.max(this.aeroStallSpeed * 0.82, 1), 0, 1) *
        0.96;
      this.aeroLiftForce = Math.max(this.aeroLiftForce, assistedLift);
    }

    // Linear 6-DOF Newton integration (F = m*a)
    const liftAccel = this.aeroLiftForce / spec.massKg;
    this.tmpForce.set(0, -GRAVITY, 0);
    this.tmpForce.addScaledVector(this.tmpForward, this.aeroThrustForce / spec.massKg);
    this.tmpForce.addScaledVector(this.tmpVelDir, -this.aeroDragForce / spec.massKg);
    this.tmpForce.addScaledVector(this.tmpLiftDir, liftAccel);
    this.tmpForce.addScaledVector(this.tmpRight, this.aeroSideForce / spec.massKg);

    t.velocity.addScaledVector(this.tmpForce, dt);

    const newSpeed = t.velocity.length();
    if (newSpeed > 0.5) {
      if (isArcade) {
        const alignBlend = Math.min(1, dt * 1.45);
        this.tmpVelDir.copy(t.velocity).divideScalar(newSpeed);
        this.tmpVelDir.lerp(this.tmpForward, alignBlend).normalize();
        t.velocity.copy(this.tmpVelDir).multiplyScalar(newSpeed);
      }
      const safetyMax = maxMs * 1.38;
      if (newSpeed > safetyMax) {
        t.velocity.multiplyScalar(safetyMax / newSpeed);
      }
    }

    // Overspeed warning & realistic structural flutter damage
    t.overspeed = this.aeroAirspeed > maxMs * 1.08;
    if (t.overspeed && mode === 'realistic' && this.options.collisionDamage) {
      t.hullIntegrity = Math.max(0, t.hullIntegrity - dt * 3.5);
    }

    t.position.addScaledVector(t.velocity, dt);

    // Expansive 48 km x 48 km Multi-Island Archipelago Theatre Boundary
    const boundaryR = 23500;
    const distSq = t.position.x * t.position.x + t.position.z * t.position.z;
    if (distSq > boundaryR * boundaryR) {
      const pull = this.tmpVec.set(-t.position.x, 0, -t.position.z).normalize();
      t.position.addScaledVector(pull, dt * Math.max(80, newSpeed));
    }

    // High-altitude stratospheric service ceiling (16,500 m / 54,100 ft!)
    if (t.position.y > 16500) {
      t.position.y = 16500;
      if (t.velocity.y > 0) t.velocity.y *= 0.4;
    }

    // =========================================================================
    // GROUND, CARRIER ARRESTOR WIRE, HIGHWAY & OCEAN HYDROPLANING PHYSICS
    // =========================================================================
    const rawGroundY = getTerrainHeight(t.position.x, t.position.z);
    const waterY = getWaterSurfaceHeight(t.position.x, t.position.z);
    const surfKind = classifySurface(t.position.x, t.position.z);
    const effectiveSurfaceY =
      waterY !== null ? Math.max(rawGroundY, waterY) : Math.max(0.0, rawGroundY);
    this.lastSurfaceY = effectiveSurfaceY;
    const groundSpeed = Math.hypot(t.velocity.x, t.velocity.z);

    if (surfKind === 'water' && waterY !== null) {
      const heightAboveWave = t.position.y - waterY;
      if (heightAboveWave < 8.5 && groundSpeed > 18) {
        t.waterSkimIntensity =
          clamp((8.5 - heightAboveWave) / 6.5, 0, 0.72) * clamp(groundSpeed / 75, 0, 1);
      }
    }

    const gearClearance = t.gearDown ? 1.26 : 0.65;
    const minCenterY = effectiveSurfaceY + gearClearance;

    if (t.position.y <= minCenterY) {
      const impactVertSpeed = Math.max(0, -t.velocity.y);
      const overWater = surfKind === 'water';
      const isPaved =
        surfKind === 'runway' || surfKind === 'carrier' || surfKind === 'highway';
      const postBankDeg = Math.abs(THREE.MathUtils.radToDeg(this.computeTrueBankRad()));
      const excessiveBank = postBankDeg > (isArcade ? 48 : 35);
      const fatalSinkThreshold = isArcade ? 19.0 : isAssisted ? 12.5 : 8.2;
      const hardImpact = impactVertSpeed > fatalSinkThreshold;
      const gearDamageImpact = impactVertSpeed > fatalSinkThreshold * 0.68;
      const gearUpStrike = !t.gearDown && !isArcade && !overWater;

      // Water crash for high-speed non-amphibious steep plunge
      if (
        overWater &&
        this.options.collisionDamage &&
        impactVertSpeed > (this.variant === 'skyhawk' ? 14 : 9.5)
      ) {
        t.crashed = true;
        t.hullIntegrity = 0;
        t.haptics.scrapeIntensity = 1.0;
        this.crashCooldown = 2.6;
        t.velocity.multiplyScalar(0.35);
        t.velocity.y = 0;
        this.crashSliding = true;
        return;
      }

      const bellyScrape = gearUpStrike && !hardImpact && !excessiveBank && !overWater;
      if (
        !overWater &&
        this.options.collisionDamage &&
        (excessiveBank || hardImpact || (gearUpStrike && !bellyScrape))
      ) {
        t.crashed = true;
        t.hullIntegrity = 0;
        t.haptics.scrapeIntensity = 1.0;
        this.crashCooldown = 2.6;
        t.velocity.y = 0;
        t.velocity.multiplyScalar(0.5);
        this.crashSliding = true;
        this.gearCompression = 0.25;
        return;
      }

      if (!this.wasOnGround && gearDamageImpact && this.options.collisionDamage && !isArcade) {
        t.gearDamaged = true;
        t.hullIntegrity = Math.max(15, t.hullIntegrity - 22);
      }

      if (bellyScrape) {
        t.haptics.scrapeIntensity = clamp(0.6 + impactVertSpeed * 0.08, 0.6, 1.0);
        t.velocity.multiplyScalar(Math.max(0, 1 - dt * 3.0));
        if (this.options.collisionDamage) {
          t.hullIntegrity = Math.max(10, t.hullIntegrity - dt * 14);
        }
      }

      if (overWater) {
        t.surfaceType = 'water';
        const submergeDepth = minCenterY - t.position.y;
        const speedNorm = clamp(groundSpeed / 52, 0, 1);
        const isAmphib = this.variant === 'skyhawk';

        const buoyancyAccel = submergeDepth * 28.0 + speedNorm * (isAmphib ? 6.2 : 4.2);
        t.velocity.y += (buoyancyAccel - t.velocity.y * 4.0) * dt;
        t.position.y = Math.max(effectiveSurfaceY + 0.45, t.position.y);

        const waterDrag =
          (isAmphib ? 0.24 : 0.48) +
          (t.airbrakeActive ? 0.95 : 0.0) +
          (t.gearDown && !isAmphib ? 0.35 : 0.0) +
          (groundSpeed < 8 ? 0.75 : 0);
        t.velocity.x *= Math.max(0, 1 - waterDrag * dt);
        t.velocity.z *= Math.max(0, 1 - waterDrag * dt);

        this.tmpEuler.setFromQuaternion(t.quaternion, 'YXZ');
        const waveBob = Math.sin(this.turbulenceClock * 3.2) * 0.035;
        this.tmpEuler.z *= Math.max(0, 1 - dt * 5.0);
        this.tmpEuler.x = THREE.MathUtils.lerp(
          this.tmpEuler.x,
          0.05 + waveBob,
          Math.min(1, dt * 4.5)
        );
        t.quaternion.setFromEuler(this.tmpEuler);

        t.waterSkimIntensity = clamp(0.45 + speedNorm * 0.55, 0.35, 1.0);
        t.onGround = speedNorm < 0.65;
        t.haptics.groundRollSpeedNorm = speedNorm * 0.55;
      } else {
        t.position.y = minCenterY;
        t.surfaceType = surfKind;

        if (!this.wasOnGround) {
          const tdForce = clamp(0.28 + (impactVertSpeed / 6.5) * 0.72, 0.28, 1.0);
          t.haptics.touchdownIntensity = tdForce;
          if (isPaved && groundSpeed > 24) {
            this.tireSmokeDecay = 1.0; // Puff of runway tire rubber smoke on touchdown!
          }
        }

        if (t.velocity.y < 0) t.velocity.y = 0;
        const verticalLiftAccel = liftAccel * this.tmpLiftDir.y;
        t.onGround = verticalLiftAccel < GRAVITY * 1.02;

        const rollNorm = clamp(groundSpeed / 70, 0, 1);
        t.haptics.groundRollSpeedNorm = isPaved ? rollNorm * 0.42 : rollNorm * 0.88;

        this.tmpEuler.setFromQuaternion(t.quaternion, 'YXZ');
        this.tmpEuler.z *= Math.max(0, 1 - dt * 8.5);
        this.tmpEuler.x = clamp(this.tmpEuler.x, -0.04, 0.26);
        t.quaternion.setFromEuler(this.tmpEuler);

        // Tire lateral cornering grip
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

        // Rolling resistance, wheel brakes, parking brake & Sky Carrier DFC-01 arrestor wire!
        const braking = t.airbrakeActive || t.parkingBrake || t.throttle < 0.08;
        let frictionMu =
          surfKind === 'runway' || surfKind === 'carrier'
            ? braking
              ? 0.52
              : 0.022
            : surfKind === 'highway'
              ? braking
                ? 0.48
                : 0.036
              : braking
                ? 0.68
                : 0.16;

        // Carrier tailhook arrestor wire trap when throttle reduced on DFC-01 flight deck!
        let arrestorDecel = 0;
        if (surfKind === 'carrier' && t.throttle < 0.6 && !t.afterburnerActive) {
          arrestorDecel = 25.0; // Smooth ~2.5G arrestor cable trap stops fighter in <160m!
        }

        if (t.parkingBrake && groundSpeed < 4 && t.throttle < 0.45) {
          t.velocity.x = 0;
          t.velocity.z = 0;
        } else {
          const normalLoadFactor = clamp(1 - verticalLiftAccel / GRAVITY, 0, 1);
          const currentGroundSpeed = Math.hypot(t.velocity.x, t.velocity.z);
          if (currentGroundSpeed > 0.01) {
            const totalDecel = frictionMu * GRAVITY * normalLoadFactor + arrestorDecel;
            const frictionScale = Math.max(0, 1 - (totalDecel * dt) / currentGroundSpeed);
            t.velocity.x *= frictionScale;
            t.velocity.z *= frictionScale;
          }
        }

        if (!this.wasOnGround && impactVertSpeed > 0.6) {
          this.gearCompression = clamp(0.08 + impactVertSpeed * 0.028, 0.08, 0.25);
          if (impactVertSpeed < 6.5) {
            t.velocity.y = clamp(impactVertSpeed * 0.08, 0, 0.75);
          }
        }
      }
    } else {
      t.onGround = false;
      t.surfaceType = 'air';
    }

    const targetComp = t.onGround ? 0.08 : 0;
    this.gearCompression += (targetComp - this.gearCompression) * Math.min(1, dt * 7);
    t.gearCompression = clamp(this.gearCompression, 0, 0.25);

    // Hard anti-sink surface clamp
    {
      const gc = t.gearDown ? 1.26 : 0.65;
      const isWaterSurf = surfKind === 'water' && waterY !== null;
      const hardMinY = isWaterSurf
        ? effectiveSurfaceY + 0.32
        : effectiveSurfaceY + gc - Math.min(this.gearCompression, 0.25);
      if (t.position.y < hardMinY) {
        t.position.y = hardMinY;
        if (t.velocity.y < 0) t.velocity.y = 0;
      }
    }

    // NaN / Infinity numerical stability guard
    if (
      !Number.isFinite(t.position.x) ||
      !Number.isFinite(t.position.y) ||
      !Number.isFinite(t.position.z) ||
      !Number.isFinite(t.velocity.x)
    ) {
      this.recoverInAir();
      return;
    }

    this.wasOnGround = t.onGround;

    // Finalize instrument telemetry
    this.tmpForward.set(0, 0, -1).applyQuaternion(t.quaternion).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(t.quaternion).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(t.quaternion).normalize();
    this.computeAero(spec, windVelocity, weatherTurbulence);

    t.forward.copy(this.tmpForward);
    t.right.copy(this.tmpRight);
    t.up.copy(this.tmpUp);

    const velLen = t.velocity.length();
    if (velLen > 1.0) {
      t.flightPathDir.copy(t.velocity).divideScalar(velLen);
    } else {
      t.flightPathDir.copy(this.tmpForward);
    }

    t.airspeedMs = this.aeroAirspeed;
    t.airspeedKts = this.aeroAirspeed * KTS_PER_MS;
    t.trueAirspeedKts = this.aeroTrueAirspeed * KTS_PER_MS;
    t.groundSpeedKts = this.aeroGroundSpeed * KTS_PER_MS;
    t.mach = this.aeroMach;

    if (this.prevMach < 1.0 && this.aeroMach >= 1.0) {
      t.sonicBoomJustTriggered = true;
    }
    this.prevMach = this.aeroMach;

    t.altitudeM = t.position.y;
    t.altitudeFt = t.position.y * FT_PER_M;
    t.aglM = Math.max(0, t.position.y - effectiveSurfaceY);
    t.verticalSpeedFpm = t.velocity.y * FT_PER_M * 60;

    const flatHeadingRad = Math.atan2(this.tmpForward.x, -this.tmpForward.z);
    t.headingDeg = ((THREE.MathUtils.radToDeg(flatHeadingRad) % 360) + 360) % 360;
    t.pitchDeg = THREE.MathUtils.radToDeg(Math.asin(clamp(this.tmpForward.y, -1, 1)));
    t.rollDeg = THREE.MathUtils.radToDeg(this.computeTrueBankRad());
    t.aoaDeg = THREE.MathUtils.radToDeg(this.aeroAoA);
    t.sideslipDeg = THREE.MathUtils.radToDeg(this.aeroBeta);
    t.climbAngleDeg = THREE.MathUtils.radToDeg(Math.asin(clamp(t.flightPathDir.y, -1, 1)));

    t.gForce = t.onGround
      ? 1.0
      : clamp(this.aeroLiftForce / (spec.massKg * GRAVITY), -3.5, spec.maxG + 1.5);

    // GPWS Pull-Up warning when descending rapidly near terrain with gear up
    t.pullUpWarning =
      !t.onGround &&
      !t.gearDown &&
      t.aglM < 165 &&
      t.velocity.y < -14;

    t.liftForceN = this.aeroLiftForce;
    t.dragForceN = this.aeroDragForce;
    t.thrustForceN = this.aeroThrustForce;
  }

  public recoverInAir(): void {
    const spec = AIRCRAFT_SPECS[this.variant];
    const safeY = Math.max(this.telemetry.position.y + 340, 620);
    this.spawn({
      position: new THREE.Vector3(this.telemetry.position.x, safeY, this.telemetry.position.z),
      headingDeg: this.telemetry.headingDeg,
      pitchDeg: 2.0,
      airspeedKts: Math.max(spec.cruiseSpeedKts * 0.85, spec.stallSpeedKts * 1.65),
      throttle: 0.72,
      gearDown: false,
      onGround: false,
    });
  }
}
