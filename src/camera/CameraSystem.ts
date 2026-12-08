import * as THREE from 'three';
import { AIRCRAFT_SPECS, AircraftModel } from '../aircraft/AircraftModel';
import { CameraModeId, ControlInputs, FlightTelemetry } from '../types';
import { clamp, noise2D } from '../utils/noise';
import { ISLAND_AIRBASES } from '../world/TerrainSystem';

const CAMERA_ORDER: CameraModeId[] = [
  'chase',
  'cockpit',
  'wing',
  'flyby',
  'tower',
  'cinematic',
  'freelook',
];

export const CAMERA_LABELS: Record<CameraModeId, string> = {
  chase: 'Tactical Chase',
  cockpit: '1st-Person Cockpit',
  wing: 'Over-Wing Action',
  flyby: 'Supersonic Flyby',
  tower: 'ATC Tower Track',
  cinematic: 'Cinematic Director',
  freelook: '360° Free Orbit',
};

const ZOOM_TIERS: Array<{ label: string; mult: number }> = [
  { label: 'Close', mult: 0.88 },
  { label: 'Balanced', mult: 1.12 },
  { label: 'Wide', mult: 1.46 },
];

export class CameraSystem {
  public readonly camera: THREE.PerspectiveCamera;
  private mode: CameraModeId = 'chase';
  private zoomTierIndex = 1;
  private hangarShowcaseActive = false;

  private smoothedPos = new THREE.Vector3(0, 430, 1305);
  private smoothedTarget = new THREE.Vector3(0, 420, 1240);
  private smoothedUp = new THREE.Vector3(0, 1, 0);
  private currentFov = 52;
  private initialized = false;

  private orbitYaw = 0.55;
  private orbitPitch = 0.22;
  private orbitDistance = 19.5;
  private cockpitYaw = 0;
  private cockpitPitch = -0.02;

  private flybyAnchor = new THREE.Vector3();
  private flybyTimer = 0;

  private directorTimer = 0;
  private directorShotIndex = 0;
  private menuShowcaseAngle = 0;
  private shakeClock = 0;

  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private readonly desiredUp = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();

  constructor(aspect: number) {
    const initialFov = aspect > 1.35 ? 52 : 58;
    this.currentFov = initialFov;
    this.camera = new THREE.PerspectiveCamera(initialFov, aspect, 0.25, 58000);
  }

  private isLandscape(): boolean {
    return this.camera.aspect > 1.35;
  }

  private getLandscapeScale(): number {
    const a = this.camera.aspect;
    if (a <= 1.2) return 1.0;
    const t = clamp((a - 1.2) / 0.95, 0, 1);
    return THREE.MathUtils.lerp(1.0, 0.72, t);
  }

  public getMode(): CameraModeId {
    return this.mode;
  }

  public setHangarShowcase(active: boolean): void {
    this.hangarShowcaseActive = active;
  }

  public setMode(mode: CameraModeId): void {
    this.mode = mode;
    if (mode === 'cockpit') {
      this.cockpitYaw = 0;
      this.cockpitPitch = -0.02;
    } else if (mode === 'cinematic') {
      this.directorTimer = 0;
    } else if (mode === 'flyby') {
      this.flybyTimer = 0;
    }
  }

  public cycleMode(): CameraModeId {
    const idx = CAMERA_ORDER.indexOf(this.mode);
    const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    this.setMode(next);
    return next;
  }

  public cycleZoomPreset(): string {
    this.zoomTierIndex = (this.zoomTierIndex + 1) % ZOOM_TIERS.length;
    return ZOOM_TIERS[this.zoomTierIndex].label;
  }

  public adjustOrbitZoom(delta: number): void {
    this.orbitDistance = clamp(this.orbitDistance + delta, 9, 46);
  }

  public snapToAircraft(telemetry: FlightTelemetry): void {
    this.initialized = false;
    const backDist = 19.5 * this.getLandscapeScale() * ZOOM_TIERS[this.zoomTierIndex].mult;
    this.smoothedPos
      .copy(telemetry.position)
      .addScaledVector(telemetry.forward, -backDist)
      .add(new THREE.Vector3(0, 4.5 * this.getLandscapeScale(), 0));
    this.smoothedTarget.copy(telemetry.position).addScaledVector(telemetry.forward, 22);
    this.smoothedUp.set(0, 1, 0);
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public update(
    rawDt: number,
    telemetry: FlightTelemetry,
    aircraft: AircraftModel,
    inputs: ControlInputs,
    inMenuShowcase: boolean,
    shakeScale = 0.65,
    getTerrainHeight?: (x: number, z: number) => number
  ): void {
    const dt = Math.min(rawDt, 0.05);
    this.rightVec.crossVectors(telemetry.forward, telemetry.up).normalize();
    const spec = AIRCRAFT_SPECS[aircraft.getVariant()];
    const sizeScale = spec.id === 'airliner' ? 1.85 : spec.isFighter ? 1.08 : 0.96;
    const landScale = this.getLandscapeScale() * sizeScale;
    const zoomMult = ZOOM_TIERS[this.zoomTierIndex].mult;

    const showFirstPersonCockpit = !inMenuShowcase && !this.hangarShowcaseActive && this.mode === 'cockpit';
    aircraft.setCockpitViewActive(showFirstPersonCockpit);

    // Interactive 360° Hangar Showcase Camera (rotatable & zoomable!)
    if (this.hangarShowcaseActive) {
      if (Math.abs(inputs.lookDeltaX) > 0.0001 || Math.abs(inputs.lookDeltaY) > 0.0001) {
        this.orbitYaw -= inputs.lookDeltaX * 2.5;
        this.orbitPitch = clamp(this.orbitPitch + inputs.lookDeltaY * 1.9, 0.04, 0.95);
      } else {
        this.orbitYaw += dt * 0.28;
      }
      const dist = this.orbitDistance * sizeScale * 0.88;
      const cosP = Math.cos(this.orbitPitch);
      this.desiredPos.set(
        telemetry.position.x + Math.sin(this.orbitYaw) * cosP * dist,
        telemetry.position.y + Math.sin(this.orbitPitch) * dist,
        telemetry.position.z + Math.cos(this.orbitYaw) * cosP * dist
      );
      this.camera.position.lerp(this.desiredPos, Math.min(1, dt * 8));
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(telemetry.position);
      return;
    }

    if (inMenuShowcase) {
      this.menuShowcaseAngle += dt * 0.11;
      const swayX = (Math.sin(this.menuShowcaseAngle) * 5.2 - 4.4) * landScale;
      const swayY = (5.2 + Math.cos(this.menuShowcaseAngle * 0.8) * 1.2) * landScale;
      const back = 20.5 * landScale;

      this.desiredPos
        .copy(telemetry.position)
        .addScaledVector(telemetry.forward, -back)
        .addScaledVector(this.rightVec, swayX)
        .add(new THREE.Vector3(0, swayY, 0));

      this.desiredTarget
        .copy(telemetry.position)
        .addScaledVector(telemetry.forward, 26)
        .add(new THREE.Vector3(1.5, 2.2, 0));

      this.camera.position.lerp(this.desiredPos, Math.min(1, dt * 4.5));
      this.smoothedTarget.lerp(this.desiredTarget, Math.min(1, dt * 4.5));
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.smoothedTarget);
      return;
    }

    // Velocity & Afterburner Dynamic Field-of-View for Genuine Sensation of Supersonic Speed!
    const baseFov =
      this.mode === 'cockpit'
        ? this.isLandscape()
          ? 64
          : 68
        : this.mode === 'flyby' || this.mode === 'tower'
          ? 42
          : this.isLandscape()
            ? 50
            : 56;
    const speedFovBoost =
      this.mode === 'chase' || this.mode === 'cockpit' || this.mode === 'wing'
        ? clamp((telemetry.airspeedKts - 160) / 850, 0, 1) * 12.5 +
          telemetry.afterburnerAmount * 4.2
        : 0;
    const targetFov = baseFov + speedFovBoost;
    if (Math.abs(targetFov - this.currentFov) > 0.04) {
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 5.0);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Subtle physical buffet shake (afterburner rumble, high-G buffet, stall, touchdown)
    this.shakeClock += dt * (18 + telemetry.afterburnerAmount * 22);
    const rawShakeMag =
      (telemetry.afterburnerAmount * 0.045 +
        clamp((Math.abs(telemetry.gForce) - 4.0) / 5.0, 0, 1) * 0.065 +
        (telemetry.stalling ? 0.08 : 0) +
        telemetry.haptics.touchdownIntensity * 0.14 +
        telemetry.cloudDensity * 0.025) *
      shakeScale;
    const shakeX = noise2D(this.shakeClock, 3.1) * rawShakeMag;
    const shakeY = noise2D(this.shakeClock, 8.7) * rawShakeMag;

    if (this.mode === 'cockpit') {
      this.cockpitYaw = clamp(this.cockpitYaw - inputs.lookDeltaX * 1.8, -1.4, 1.4);
      this.cockpitPitch = clamp(this.cockpitPitch - inputs.lookDeltaY * 1.4, -0.75, 0.85);
      if (Math.abs(inputs.lookDeltaX) < 0.0001 && Math.abs(inputs.lookDeltaY) < 0.0001) {
        this.cockpitYaw *= Math.max(0, 1 - dt * 1.1);
      }

      aircraft.cockpitAnchor.getWorldPosition(this.desiredPos);
      // G-load pilot head compression/sink
      this.desiredPos.addScaledVector(
        telemetry.up,
        clamp((1 - telemetry.gForce) * 0.022, -0.09, 0.07) + shakeY * 0.4
      );
      this.desiredPos.addScaledVector(this.rightVec, shakeX * 0.4);

      const lookDir = telemetry.forward.clone();
      lookDir.applyAxisAngle(telemetry.up, this.cockpitYaw);
      lookDir.applyAxisAngle(this.rightVec, this.cockpitPitch);

      this.desiredTarget.copy(this.desiredPos).addScaledVector(lookDir, 60);
      this.camera.position.copy(this.desiredPos);
      this.smoothedUp.lerp(telemetry.up, Math.min(1, dt * 14));
      this.camera.up.copy(this.smoothedUp).normalize();
      this.camera.lookAt(this.desiredTarget);
      return;
    }

    if (this.mode === 'wing') {
      aircraft.wingCamAnchor.getWorldPosition(this.desiredPos);
      this.desiredPos.addScaledVector(telemetry.up, shakeY * 0.35);
      this.desiredTarget
        .copy(telemetry.position)
        .addScaledVector(telemetry.forward, 14);
      this.camera.position.copy(this.desiredPos);
      this.camera.up.copy(telemetry.up);
      this.camera.lookAt(this.desiredTarget);
      return;
    }

    if (this.mode === 'flyby') {
      this.flybyTimer -= dt;
      const distToCam = this.flybyAnchor.distanceTo(telemetry.position);
      if (this.flybyTimer <= 0 || distToCam > 1400) {
        this.flybyTimer = 5.5;
        const leadTime = 2.1;
        this.flybyAnchor
          .copy(telemetry.position)
          .addScaledVector(telemetry.velocity, leadTime)
          .addScaledVector(this.rightVec, (Math.random() > 0.5 ? 1 : -1) * 28)
          .add(new THREE.Vector3(0, 8, 0));
        if (getTerrainHeight) {
          const gy = getTerrainHeight(this.flybyAnchor.x, this.flybyAnchor.z);
          this.flybyAnchor.y = Math.max(this.flybyAnchor.y, gy + 12);
        }
      }
      this.camera.position.copy(this.flybyAnchor);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(telemetry.position);
      return;
    }

    if (this.mode === 'tower') {
      const ab =
        ISLAND_AIRBASES.find((a) => a.id === telemetry.nearestAirbaseId) || ISLAND_AIRBASES[0];
      this.camera.position.set(
        ab.runwayCenter.x + ab.runwayWidth * 2.15,
        ab.elevation + 34,
        ab.runwayCenter.z - 35
      );
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(telemetry.position);
      return;
    }

    if (this.mode === 'freelook') {
      this.orbitYaw -= inputs.lookDeltaX * 2.6;
      this.orbitPitch = clamp(this.orbitPitch + inputs.lookDeltaY * 2.1, -0.42, 1.25);

      const dist = this.orbitDistance * landScale * zoomMult;
      const cosP = Math.cos(this.orbitPitch);
      this.desiredPos.set(
        telemetry.position.x + Math.sin(this.orbitYaw) * cosP * dist,
        telemetry.position.y + Math.sin(this.orbitPitch) * dist,
        telemetry.position.z + Math.cos(this.orbitYaw) * cosP * dist
      );
      if (getTerrainHeight) {
        const minGround = getTerrainHeight(this.desiredPos.x, this.desiredPos.z) + 2.5;
        if (this.desiredPos.y < minGround) this.desiredPos.y = minGround;
      }
      this.desiredTarget.copy(telemetry.position).add(new THREE.Vector3(0, 0.6, 0));

      const blend = this.initialized ? Math.min(1, dt * 10) : 1.0;
      this.smoothedPos.lerp(this.desiredPos, blend);
      this.smoothedTarget.lerp(this.desiredTarget, blend);
      this.camera.position.copy(this.smoothedPos);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.smoothedTarget);
      this.initialized = true;
      return;
    }

    if (this.mode === 'cinematic') {
      this.directorTimer += dt;
      if (this.directorTimer > 9.5) {
        this.directorTimer = 0;
        this.directorShotIndex = (this.directorShotIndex + 1) % 3;
      }

      const cs = landScale * zoomMult;
      if (this.directorShotIndex === 0) {
        this.desiredPos
          .copy(telemetry.position)
          .addScaledVector(telemetry.forward, -24 * cs)
          .addScaledVector(this.rightVec, -7.2 * cs)
          .add(new THREE.Vector3(0, 6.8 * cs, 0));
        this.desiredTarget.copy(telemetry.position).addScaledVector(telemetry.forward, 32);
      } else if (this.directorShotIndex === 1) {
        this.desiredPos
          .copy(telemetry.position)
          .addScaledVector(telemetry.forward, -9.5 * cs)
          .addScaledVector(this.rightVec, 12.5 * cs)
          .add(new THREE.Vector3(0, 3.2 * cs, 0));
        this.desiredTarget.copy(telemetry.position).addScaledVector(telemetry.forward, 18);
      } else {
        this.desiredPos
          .copy(telemetry.position)
          .addScaledVector(telemetry.forward, -19.5 * cs)
          .addScaledVector(this.rightVec, 4.5 * cs)
          .add(new THREE.Vector3(0, 2.2 * cs, 0));
        this.desiredTarget.copy(telemetry.position).addScaledVector(telemetry.forward, 26);
      }

      const blend = this.initialized ? Math.min(1, dt * 3.4) : 1.0;
      this.smoothedPos.lerp(this.desiredPos, blend);
      this.smoothedTarget.lerp(this.desiredTarget, blend);
      this.desiredUp.set(0, 1, 0).lerp(telemetry.up, 0.22).normalize();
      this.smoothedUp.lerp(this.desiredUp, blend).normalize();

      this.camera.position.copy(this.smoothedPos);
      this.camera.up.copy(this.smoothedUp);
      this.camera.lookAt(this.smoothedTarget);
      this.initialized = true;
      return;
    }

    // DEFAULT TACTICAL CHASE CAMERA: Acceleration lag + G-load vertical inertia + Banking coupling!
    const bankRad = THREE.MathUtils.degToRad(telemetry.rollDeg);
    const accelStretch =
      clamp((telemetry.airspeedKts - 110) / 700, 0, 1) * 3.2 +
      telemetry.afterburnerAmount * 2.4;
    const followBack = (17.5 + accelStretch) * landScale * zoomMult;
    const followUp =
      (4.2 + clamp((telemetry.gForce - 1) * -0.35, -1.1, 1.2)) * landScale * zoomMult;
    const turnLeadX = Math.sin(bankRad) * 2.6 * landScale;

    this.desiredPos
      .copy(telemetry.position)
      .addScaledVector(telemetry.forward, -followBack)
      .addScaledVector(this.rightVec, turnLeadX * 0.4 + shakeX)
      .add(new THREE.Vector3(0, followUp * 0.58 + shakeY, 0))
      .addScaledVector(telemetry.up, followUp * 0.42);

    // Terrain collision avoidance so chase camera never dips underground
    if (getTerrainHeight) {
      const groundFloor = Math.max(0.5, getTerrainHeight(this.desiredPos.x, this.desiredPos.z)) + 2.2;
      if (this.desiredPos.y < groundFloor) {
        this.desiredPos.y = groundFloor;
      }
    }

    this.desiredTarget
      .copy(telemetry.position)
      .addScaledVector(telemetry.forward, 28)
      .addScaledVector(this.rightVec, turnLeadX)
      .addScaledVector(telemetry.up, 1.35 + clamp((telemetry.gForce - 1) * 0.45, -0.8, 2.2));

    // Couple camera horizon partially to aircraft bank (like Ace Combat / Metalstorm!)
    this.desiredUp.set(0, 1, 0).lerp(telemetry.up, spec.isFighter ? 0.36 : 0.2).normalize();

    const posBlend = this.initialized ? 1 - Math.exp(-8.8 * dt) : 1.0;
    const tgtBlend = this.initialized ? 1 - Math.exp(-12.5 * dt) : 1.0;

    this.smoothedPos.lerp(this.desiredPos, posBlend);
    this.smoothedTarget.lerp(this.desiredTarget, tgtBlend);
    this.smoothedUp.lerp(this.desiredUp, posBlend).normalize();

    this.camera.position.copy(this.smoothedPos);
    this.camera.up.copy(this.smoothedUp);
    this.camera.lookAt(this.smoothedTarget);
    this.initialized = true;
  }
}
