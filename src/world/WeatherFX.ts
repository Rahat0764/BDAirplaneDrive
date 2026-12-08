import * as THREE from 'three';
import { GraphicsConfig, WeatherConfig } from '../types';
import { clamp } from '../utils/noise';

/**
 * Dynamic 3D Atmospheric & Weather FX System:
 * 1. World-Space 3D Airflow Slipstream & Moisture Motes (streams along full 3D -aircraftVelocity
 *    including vertical climb/dive velocity Y so climbing & high-speed flight feel unmistakably real!)
 * 2. Driving Rain Streaks (Monsoon & Thunderstorm)
 * 3. Nordic Snow Flurries (Arctic Fjord Squall)
 * 4. Forked 3D Thunderstorm Lightning Bolts + Cloud Illumination Flash + Rolling Thunder Trigger!
 */
export class WeatherFX {
  public readonly group = new THREE.Group();
  public currentLightningFlash = 0;

  // Always-on 3D world-space airflow parallax motes
  private airflowMesh: THREE.InstancedMesh;
  private airflowMat: THREE.MeshBasicMaterial;
  private airflowCount = 140;
  private airflowWorldPos: Float32Array;

  // Rain streaks
  private rainMesh: THREE.InstancedMesh;
  private rainMat: THREE.MeshBasicMaterial;
  private rainCount = 420;
  private rainOffsets: Float32Array;
  private rainSpeeds: Float32Array;

  // Snow / thermal motes
  private snowMesh: THREE.InstancedMesh;
  private snowMat: THREE.MeshBasicMaterial;
  private snowCount = 240;
  private snowOffsets: Float32Array;
  private snowPhases: Float32Array;

  // 3D Forked Lightning Bolt
  private boltLine: THREE.LineSegments;
  private boltGeo: THREE.BufferGeometry;
  private boltMat: THREE.LineBasicMaterial;
  private boltLight: THREE.PointLight;
  private lightningFrequency = 0;
  private nextStrikeTimer = 3.5;

  private rainIntensity = 0;
  private snowIntensity = 0;
  private petalIntensity = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    scene: THREE.Scene,
    private onThunderStrike?: (distanceM: number) => void
  ) {
    // 1. World-Space 3D Airflow Moisture Motes (subtle elongated streaks aligned with velocity!)
    const airGeo = new THREE.CylinderGeometry(0.035, 0.015, 2.2, 4);
    this.airflowMat = new THREE.MeshBasicMaterial({
      color: 0xeef7ff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.airflowMesh = new THREE.InstancedMesh(airGeo, this.airflowMat, this.airflowCount);
    this.airflowMesh.frustumCulled = false;
    this.airflowWorldPos = new Float32Array(this.airflowCount * 3);
    for (let i = 0; i < this.airflowCount; i++) {
      this.airflowWorldPos[i * 3 + 0] = (Math.random() - 0.5) * 180;
      this.airflowWorldPos[i * 3 + 1] = (Math.random() - 0.5) * 140;
      this.airflowWorldPos[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    this.group.add(this.airflowMesh);

    // 2. Slanted 3D Rain Streaks
    const rainGeo = new THREE.CylinderGeometry(0.035, 0.02, 5.2, 4);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xd8ecff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, this.rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainOffsets = new Float32Array(this.rainCount * 3);
    this.rainSpeeds = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainOffsets[i * 3 + 0] = (Math.random() - 0.5) * 130;
      this.rainOffsets[i * 3 + 1] = (Math.random() - 0.5) * 80;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 130;
      this.rainSpeeds[i] = 62 + Math.random() * 28;
    }
    this.group.add(this.rainMesh);

    // 3. Snow Flurries / Thermal Motes
    const snowGeo = new THREE.DodecahedronGeometry(0.18, 0);
    this.snowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.snowMesh = new THREE.InstancedMesh(snowGeo, this.snowMat, this.snowCount);
    this.snowMesh.frustumCulled = false;
    this.snowMesh.visible = false;
    this.snowOffsets = new Float32Array(this.snowCount * 3);
    this.snowPhases = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowOffsets[i * 3 + 0] = (Math.random() - 0.5) * 110;
      this.snowOffsets[i * 3 + 1] = (Math.random() - 0.5) * 70;
      this.snowOffsets[i * 3 + 2] = (Math.random() - 0.5) * 110;
      this.snowPhases[i] = Math.random() * Math.PI * 2;
    }
    this.group.add(this.snowMesh);

    // 4. Forked 3D Thunderstorm Lightning Bolt (36 segments = main trunk + 3 branches)
    this.boltGeo = new THREE.BufferGeometry();
    this.boltGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(36 * 2 * 3), 3)
    );
    this.boltMat = new THREE.LineBasicMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0,
    });
    this.boltLine = new THREE.LineSegments(this.boltGeo, this.boltMat);
    this.boltLine.frustumCulled = false;
    this.boltLine.visible = false;
    this.group.add(this.boltLine);

    this.boltLight = new THREE.PointLight(0xbfd9ff, 0, 6500);
    this.group.add(this.boltLight);

    scene.add(this.group);
  }

  public applyWeather(weather: WeatherConfig): void {
    this.rainIntensity = weather.rainIntensity;
    this.snowIntensity = weather.snowIntensity ?? 0;
    this.petalIntensity = weather.petalIntensity;
    this.lightningFrequency = weather.lightningFrequency ?? 0;

    this.rainMesh.visible = this.rainIntensity > 0.02;
    this.rainMat.opacity = 0.46 * this.rainIntensity;

    const activeMotes = Math.max(this.snowIntensity, this.petalIntensity);
    this.snowMesh.visible = activeMotes > 0.02;
    this.snowMat.color.setHex(this.snowIntensity > 0.1 ? 0xf2f8ff : 0xfff3cf);
    this.snowMat.opacity = 0.76 * activeMotes;
  }

  /**
   * Wire the graphics preset's particle budget (GraphicsConfig.mistParticles)
   * to the live instanced counts, so Ultra Low genuinely draws fewer motes
   * than Ultra. Call from the graphics-quality path (main.ts applyGraphics).
   */
  public applyGraphicsQuality(quality: GraphicsConfig): void {
    const mist = clamp(Math.round(quality.mistParticles), 0, this.airflowCount);
    this.airflowMesh.count = Math.max(24, mist);
    this.rainMesh.count = Math.min(this.rainCount, Math.round(mist * 3.3));
    this.snowMesh.count = Math.min(this.snowCount, Math.round(mist * 1.9));
  }

  private triggerForkedLightning(focusPos: THREE.Vector3, forwardDir: THREE.Vector3): void {
    // Spawn bolt 1.6..4.2 km generally ahead of the aircraft so pilot sees dramatic strikes!
    const fwdAngle = Math.atan2(forwardDir.x, forwardDir.z) + (Math.random() - 0.5) * 1.45;
    const dist = 1600 + Math.random() * 2600;
    const bx = focusPos.x + Math.sin(fwdAngle) * dist;
    const bz = focusPos.z + Math.cos(fwdAngle) * dist;
    const topY = Math.max(focusPos.y + 450, 1850 + Math.random() * 750);
    const botY = 15;

    const posAttr = this.boltGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    let segIdx = 0;

    const writeSeg = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number
    ) => {
      if (segIdx >= 36) return;
      const base = segIdx * 6;
      arr[base + 0] = x0;
      arr[base + 1] = y0;
      arr[base + 2] = z0;
      arr[base + 3] = x1;
      arr[base + 4] = y1;
      arr[base + 5] = z1;
      segIdx++;
    };

    let cx = bx;
    let cy = topY;
    let cz = bz;
    const mainSteps = 18;
    const dy = (botY - topY) / mainSteps;

    for (let i = 0; i < mainSteps; i++) {
      const nx = cx + (Math.random() - 0.5) * 135;
      const ny = cy + dy;
      const nz = cz + (Math.random() - 0.5) * 135;
      writeSeg(cx, cy, cz, nx, ny, nz);

      // Forked side branches
      if ((i === 4 || i === 8 || i === 12) && segIdx < 31) {
        let fx = nx;
        let fy = ny;
        let fz = nz;
        const bDirX = (Math.random() > 0.5 ? 1 : -1) * (65 + Math.random() * 85);
        const bDirZ = (Math.random() - 0.5) * 95;
        for (let b = 0; b < 5; b++) {
          const nfx = fx + bDirX + (Math.random() - 0.5) * 45;
          const nfy = fy + dy * 0.82;
          const nfz = fz + bDirZ + (Math.random() - 0.5) * 45;
          writeSeg(fx, fy, fz, nfx, nfy, nfz);
          fx = nfx;
          fy = nfy;
          fz = nfz;
        }
      }

      cx = nx;
      cy = ny;
      cz = nz;
    }

    while (segIdx < 36) {
      writeSeg(cx, cy, cz, cx, cy, cz);
    }

    posAttr.needsUpdate = true;
    this.boltLine.visible = true;
    this.currentLightningFlash = 1.0;
    this.boltLight.position.set(bx, topY * 0.65, bz);
    this.boltLight.intensity = 28.0;

    this.onThunderStrike?.(dist);
  }

  public update(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    aircraftVel: THREE.Vector3,
    cloudDensity = 0,
    forwardDir?: THREE.Vector3
  ): void {
    const speed = aircraftVel.length();

    // 1. Update True 3D World-Anchored Airflow Parallax Motes!
    // Motes stay at FIXED world (X, Y, Z) coordinates until recycled in a 180m box around focusPos!
    // That means climbing, diving, pitching, or accelerating past them produces 100% real 3D vector parallax!
    const speedVis = clamp((speed - 22) / 140, 0, 1);
    this.airflowMat.opacity = clamp(0.08 + speedVis * 0.22 + cloudDensity * 0.34, 0.06, 0.56);

    if (speed > 2.0) {
      this.tmpDir.copy(aircraftVel).divideScalar(speed);
      this.tmpQuat.setFromUnitVectors(this.upAxis, this.tmpDir);
    } else {
      this.tmpQuat.identity();
    }

    const boxHalf = 95;
    const boxSpan = boxHalf * 2;
    const streakLenScale = clamp(0.4 + speed / 115, 0.4, 3.6);

    for (let i = 0; i < this.airflowCount; i++) {
      let wx = this.airflowWorldPos[i * 3 + 0];
      let wy = this.airflowWorldPos[i * 3 + 1];
      let wz = this.airflowWorldPos[i * 3 + 2];

      // Wrap seamlessly into [focusPos - boxHalf, focusPos + boxHalf] in all 3 dimensions (X, Y, Z)!
      wx = focusPos.x + ((((wx - focusPos.x + boxHalf) % boxSpan) + boxSpan) % boxSpan - boxHalf);
      wy = focusPos.y + ((((wy - focusPos.y + boxHalf) % boxSpan) + boxSpan) % boxSpan - boxHalf);
      wz = focusPos.z + ((((wz - focusPos.z + boxHalf) % boxSpan) + boxSpan) % boxSpan - boxHalf);

      this.airflowWorldPos[i * 3 + 0] = wx;
      this.airflowWorldPos[i * 3 + 1] = wy;
      this.airflowWorldPos[i * 3 + 2] = wz;

      this.dummy.position.set(wx, wy, wz);
      this.dummy.quaternion.copy(this.tmpQuat);
      this.dummy.scale.set(1, streakLenScale, 1);
      this.dummy.updateMatrix();
      this.airflowMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.airflowMesh.instanceMatrix.needsUpdate = true;

    // 2. Rain Streaks (includes full 3D relative velocity including climb/dive Y!)
    if (this.rainMesh.visible) {
      for (let i = 0; i < this.rainCount; i++) {
        let ox = this.rainOffsets[i * 3 + 0] - (aircraftVel.x * 0.35 - 7.0) * dt;
        let oy = this.rainOffsets[i * 3 + 1] - (this.rainSpeeds[i] + aircraftVel.y * 0.45) * dt;
        let oz = this.rainOffsets[i * 3 + 2] - aircraftVel.z * 0.35 * dt;

        if (oy < -40) oy += 80;
        if (oy > 40) oy -= 80;
        if (ox < -65) ox += 130;
        if (ox > 65) ox -= 130;
        if (oz < -65) oz += 130;
        if (oz > 65) oz -= 130;

        this.rainOffsets[i * 3 + 0] = ox;
        this.rainOffsets[i * 3 + 1] = oy;
        this.rainOffsets[i * 3 + 2] = oz;

        this.dummy.position.set(focusPos.x + ox, focusPos.y + oy, focusPos.z + oz);
        this.dummy.rotation.set(0.16, 0, -0.1);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Snow Flurries / Thermal Motes (also includes vertical climb/dive parallax!)
    if (this.snowMesh.visible) {
      const fallRate = this.snowIntensity > 0.1 ? 8.5 : 0.0;
      for (let i = 0; i < this.snowCount; i++) {
        const ph = this.snowPhases[i];
        let ox =
          this.snowOffsets[i * 3 + 0] +
          (Math.sin(elapsed * 1.6 + ph) * 4.2 - aircraftVel.x * 0.32) * dt;
        let oy =
          this.snowOffsets[i * 3 + 1] +
          (Math.cos(elapsed * 1.2 + ph) * 1.8 - fallRate - aircraftVel.y * 0.38) * dt;
        let oz = this.snowOffsets[i * 3 + 2] - aircraftVel.z * 0.32 * dt;

        if (ox < -55) ox += 110;
        if (ox > 55) ox -= 110;
        if (oy < -35) oy += 70;
        if (oy > 35) oy -= 70;
        if (oz < -55) oz += 110;
        if (oz > 55) oz -= 110;

        this.snowOffsets[i * 3 + 0] = ox;
        this.snowOffsets[i * 3 + 1] = oy;
        this.snowOffsets[i * 3 + 2] = oz;

        this.dummy.position.set(focusPos.x + ox, focusPos.y + oy, focusPos.z + oz);
        this.dummy.rotation.set(elapsed + ph, elapsed * 0.8, ph);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.snowMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.snowMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Thunderstorm Lightning Bolt & Double-Pulse Flicker Decay
    if (this.lightningFrequency > 0.05) {
      this.nextStrikeTimer -= dt * this.lightningFrequency;
      if (this.nextStrikeTimer <= 0) {
        this.nextStrikeTimer = 2.2 + Math.random() * 5.2;
        this.triggerForkedLightning(
          focusPos,
          forwardDir || new THREE.Vector3(0, 0, -1)
        );
      }
    }

    if (this.currentLightningFlash > 0.005) {
      this.currentLightningFlash = Math.max(0, this.currentLightningFlash - dt * 4.4);
      const flicker =
        this.currentLightningFlash > 0.45 && this.currentLightningFlash < 0.62 ? 1.15 : 1.0;
      this.boltMat.opacity = clamp(this.currentLightningFlash * 1.25 * flicker, 0, 1);
      this.boltLight.intensity = this.currentLightningFlash * 28.0 * flicker;
      if (this.currentLightningFlash <= 0.01) {
        this.boltLine.visible = false;
        this.boltLight.intensity = 0;
      }
    }
  }
}
