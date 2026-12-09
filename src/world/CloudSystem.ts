import * as THREE from 'three';
import { AtmospherePreset, GameplayModeId, GraphicsConfig, WeatherConfig } from '../types';
import { clamp, hash2, smoothstep } from '../utils/noise';
import { ISLAND_AIRBASES } from './TerrainSystem';

interface CloudClusterDef {
  baseX: number;
  baseY: number;
  baseZ: number;
  radius: number;
  height: number;
  layer: 'low_stratus' | 'mid_cumulus' | 'high_altocumulus' | 'thunderhead';
}

interface PuffData {
  worldPos: THREE.Vector3;
  size: number;
  aspect: number;
  macroNormalBias: THREE.Vector3;
  heightFraction: number;
  seed: number;
  rotation: number;
  opacity: number;
}

const VOLUMETRIC_PUFF_VERT = /* glsl */ `
attribute vec3 aMacroBias;
attribute vec4 aPuffMeta; // x: heightFraction, y: seed, z: rotation, w: opacity

varying vec2 vUv;
varying vec3 vWorldCenter;
varying vec3 vMacroBias;
varying vec4 vPuffMeta;
varying float vViewDist;
varying vec3 vRightW;
varying vec3 vUpW;

uniform float uTime;
uniform vec2 uWindOffset;
uniform vec3 uAnchorPos;
uniform float uWrapSpan;
uniform float uWeatherScale;

void main() {
  vUv = uv;
  vMacroBias = aMacroBias;
  vPuffMeta = aPuffMeta;

  vec4 centerWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  centerWorld.xz += uWindOffset;

  // Seamless infinite multi-island world wrapping around aircraft XZ (Y stays fixed in true world altitude!)
  vec2 relXZ = centerWorld.xz - uAnchorPos.xz;
  relXZ = mod(relXZ + uWrapSpan * 0.5, uWrapSpan) - uWrapSpan * 0.5;
  centerWorld.xz = uAnchorPos.xz + relXZ;

  vWorldCenter = centerWorld.xyz;

  float sx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2])) * uWeatherScale;
  float sy = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2])) * uWeatherScale;

  vRightW = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vUpW = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

  float rot = aPuffMeta.z + sin(uTime * 0.06 + aPuffMeta.y * 6.28) * 0.05;
  float c = cos(rot);
  float s = sin(rot);
  vec2 pRot = vec2(
    position.x * c - position.y * s,
    position.x * s + position.y * c
  );

  vec3 billWorld = centerWorld.xyz + vRightW * (pRot.x * sx) + vUpW * (pRot.y * sy);
  vec4 mvPos = viewMatrix * vec4(billWorld, 1.0);
  vViewDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const VOLUMETRIC_PUFF_FRAG = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec3 vWorldCenter;
varying vec3 vMacroBias;
varying vec4 vPuffMeta;
varying float vViewDist;
varying vec3 vRightW;
varying vec3 vUpW;

uniform sampler2D uPuffTex;
uniform vec3 uSunDir;
uniform vec3 uCloudBright;
uniform vec3 uCloudMid;
uniform vec3 uCloudShadow;
uniform vec3 uCloudRim;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uDrawDist;
uniform float uDensityMult;
uniform float uLightningFlash;

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
}

void main() {
  if (vViewDist > uDrawDist || vViewDist < 8.0) discard;

  vec4 tex = texture2D(uPuffTex, vUv);
  float baseAlpha = tex.a;
  if (baseAlpha < 0.025) discard;

  float nearFade = smoothstep(14.0, 120.0, vViewDist);
  float farFade = 1.0 - smoothstep(uDrawDist * 0.70, uDrawDist, vViewDist);
  float alpha = clamp(baseAlpha * vPuffMeta.w * uDensityMult * nearFade * farFade, 0.0, 0.96);
  if (alpha < 0.015) discard;

  vec3 V = normalize(cameraPosition - vWorldCenter);
  vec2 nXY = tex.rg * 2.0 - 1.0;
  float nZ = sqrt(max(0.04, 1.0 - dot(nXY, nXY)));
  vec3 localNormalW = normalize(vRightW * nXY.x + vUpW * nXY.y + V * nZ);
  vec3 macroN = normalize(mix(localNormalW, normalize(vMacroBias + vec3(0.0, 0.28, 0.0)), 0.44));

  float sunDot = dot(macroN, uSunDir);
  float halfLambert = sunDot * 0.5 + 0.5;
  float heightLit = smoothstep(0.0, 0.95, vPuffMeta.x);
  float thickness = tex.b;

  // Beer-Powder volumetric optical scattering + internal self-shadowing
  float beer = exp(-thickness * 1.15);
  float powder = 1.0 - exp(-thickness * 2.6);
  float scatter = mix(beer * powder * 2.1, 1.0, heightLit * 0.65);

  float lightEnergy = clamp(
    halfLambert * 0.60 + heightLit * 0.36 + (scatter - 0.45) * 0.25,
    0.0,
    1.18
  );

  vec3 col = mix(uCloudShadow, uCloudMid, smoothstep(0.05, 0.50, lightEnergy));
  col = mix(col, uCloudBright, smoothstep(0.42, 0.88, lightEnergy));

  // Forward Mie silver-lining rim around sunlit cloud edges
  float viewSunCos = dot(-V, uSunDir);
  float phase = clamp(hgPhase(viewSunCos, 0.64), 0.0, 2.2);
  float edgeTranslucent = (1.0 - thickness) * smoothstep(0.05, 0.65, baseAlpha);
  col += uCloudRim * edgeTranslucent * (0.15 + phase * 0.38) * (0.38 + 0.62 * heightLit);

  // Thunderstorm internal cloud-to-cloud lightning glow!
  col += vec3(0.68, 0.82, 1.0) * uLightningFlash * (0.35 + (1.0 - thickness) * 0.55);

  col += uSkyHorizon * (1.0 - lightEnergy) * 0.06;

  float fogFactor = 1.0 - exp(-pow(vViewDist * uFogDensity * 0.72, 2.0));
  col = mix(col, mix(uFogColor, uSkyHorizon, 0.5), clamp(fogFactor, 0.0, 0.86));

  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * Layered camera-facing billboard clouds with per-puff normal-mapped shading
 * and a Beer–Powder-style scattering approximation — a volumetric-STYLE look,
 * not a raymarched volume. (The only truly raymarched cloud layer is the
 * horizon deck in the SkyAtmosphere shader.) Three altitude decks
 * (low stratus, mid cumulus/thunderheads, high altocumulus) drift with the
 * same wind vector the flight physics uses, and getCloudDensityAt() lets the
 * game white out the cockpit when flying inside a thick cluster.
 */
export class CloudSystem {
  public readonly group = new THREE.Group();

  private clusters: CloudClusterDef[] = [];
  private puffs: PuffData[] = [];
  private puffMesh: THREE.InstancedMesh | null = null;
  private localMistGroup = new THREE.Group();
  private localMistSprites: THREE.Sprite[] = [];
  private localMistMat: THREE.SpriteMaterial;

  private puffTexture: THREE.DataTexture;
  private puffMaterial: THREE.ShaderMaterial;

  // Base wind drift, in m/s. Deliberately identical to the physics wind vector
  // in main.ts (5.5, -2.4) so clouds, wind and turbulence all blow the same
  // way; applyWeather() scales it by the active weather preset's windStrength.
  private baseWindVelocity = new THREE.Vector2(5.5, -2.4);
  private windStrength = 1.0;
  private windOffset = new THREE.Vector2(0, 0);
  private readonly wrapSpan = 28000;

  private currentQuality: GraphicsConfig;

  constructor(
    scene: THREE.Scene,
    quality: GraphicsConfig,
    prebakedPuffTex?: THREE.DataTexture | null
  ) {
    this.currentQuality = quality;
    this.puffTexture = prebakedPuffTex || this.generateFallbackPuffTexture(128);

    this.puffMaterial = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_PUFF_VERT,
      fragmentShader: VOLUMETRIC_PUFF_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uPuffTex: { value: this.puffTexture },
        uTime: { value: 0 },
        uWindOffset: { value: this.windOffset },
        uAnchorPos: { value: new THREE.Vector3() },
        uWrapSpan: { value: this.wrapSpan },
        uWeatherScale: { value: 1.0 },
        uDensityMult: { value: 1.0 },
        uLightningFlash: { value: 0.0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5) },
        uCloudBright: { value: new THREE.Color('#ffffff') },
        uCloudMid: { value: new THREE.Color('#d8e7f8') },
        uCloudShadow: { value: new THREE.Color('#537cb3') },
        uCloudRim: { value: new THREE.Color('#ffffff') },
        uSkyHorizon: { value: new THREE.Color('#8ec8f6') },
        uFogColor: { value: new THREE.Color('#97ccf5') },
        uFogDensity: { value: 0.000028 },
        uDrawDist: { value: quality.drawDistance },
      },
    });

    this.localMistMat = new THREE.SpriteMaterial({
      map: this.createSoftMistTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });

    this.generateMultiLayerClusters();
    this.rebuildMeshes();
    this.buildLocalFlyThroughMist();

    this.group.add(this.localMistGroup);
    scene.add(this.group);
  }

  private generateFallbackPuffTexture(size: number): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const ny = (y / (size - 1)) * 2 - 1;
      for (let x = 0; x < size; x++) {
        const nx = (x / (size - 1)) * 2 - 1;
        const r = Math.hypot(nx, ny);
        const h = Math.max(0, 1 - r);
        const idx = (y * size + x) * 4;
        data[idx] = Math.round((-nx * 0.4 + 0.5) * 255);
        data[idx + 1] = Math.round((-ny * 0.4 + 0.5) * 255);
        data[idx + 2] = Math.round(h * 255);
        data[idx + 3] = Math.round(smoothstep(0.02, 0.45, h) * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  private createSoftMistTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.5, 'rgba(240,248,255,0.25)');
    g.addColorStop(1, 'rgba(240,248,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }

  /**
   * Builds 3 distinct 3D world-altitude cloud decks (Low Stratus/Marine 450-950m,
   * Mid Towering Cumulus/Cumulonimbus 1350-3100m, High Altocumulus 3900-5600m)
   * so climbing through altitudes feels monumentally three-dimensional!
   */
  private generateMultiLayerClusters(): void {
    this.clusters = [];
    const maxClusters = 140;

    for (let i = 0; i < maxClusters; i++) {
      const s = i * 17.3 + 5.1;
      const rx = (hash2(s, 1.3) - 0.5) * this.wrapSpan;
      const rz = (hash2(s, 2.7) - 0.5) * this.wrapSpan;

      // Keep approach corridors immediately over runway centers clear below 450m
      let nearRunway = false;
      for (let a = 0; a < ISLAND_AIRBASES.length; a++) {
        const ab = ISLAND_AIRBASES[a];
        if (Math.hypot(rx - ab.runwayCenter.x, rz - ab.runwayCenter.z) < 1200) {
          nearRunway = true;
          break;
        }
      }

      const tierRoll = hash2(s, 4.9);
      if (tierRoll < 0.28 && !nearRunway) {
        // Layer 1: Low Marine & Valley Cumulus / Stratus (460m .. 940m)
        this.clusters.push({
          baseX: rx,
          baseY: 460 + hash2(s, 6.1) * 480,
          baseZ: rz,
          radius: 420 + hash2(s, 7.4) * 440,
          height: 220 + hash2(s, 8.2) * 240,
          layer: 'low_stratus',
        });
      } else if (tierRoll < 0.72) {
        // Layer 2: Mid-Altitude Towering Cumulus Congestus & Cloud Canyons (1380m .. 2850m)
        const isTower = hash2(s, 9.8) > 0.62;
        this.clusters.push({
          baseX: rx,
          baseY: 1380 + hash2(s, 10.5) * 950,
          baseZ: rz,
          radius: isTower ? 680 + hash2(s, 11.2) * 580 : 520 + hash2(s, 11.2) * 420,
          height: isTower ? 1150 + hash2(s, 12.6) * 850 : 520 + hash2(s, 12.6) * 460,
          layer: isTower ? 'thunderhead' : 'mid_cumulus',
        });
      } else {
        // Layer 3: High-Altitude Altocumulus Cloud Sea (3850m .. 5650m)
        this.clusters.push({
          baseX: rx,
          baseY: 3850 + hash2(s, 13.9) * 1800,
          baseZ: rz,
          radius: 760 + hash2(s, 15.1) * 680,
          height: 260 + hash2(s, 16.4) * 260,
          layer: 'high_altocumulus',
        });
      }
    }
  }

  private rebuildMeshes(): void {
    if (this.puffMesh) {
      this.puffMesh.geometry.dispose();
      this.group.remove(this.puffMesh);
      this.puffMesh = null;
    }

    this.puffs = [];
    const activeCount = Math.min(this.clusters.length, this.currentQuality.cloudClusterCount);
    const lobesPer = this.currentQuality.cloudLobesPerCluster;

    for (let cIdx = 0; cIdx < activeCount; cIdx++) {
      const c = this.clusters[cIdx];
      const count = c.layer === 'thunderhead' ? Math.round(lobesPer * 1.25) : lobesPer;

      for (let l = 0; l < count; l++) {
        const seed = cIdx * 131 + l * 19.7;
        const hFrac = l === 0 ? 0.55 : Math.pow(hash2(seed, 1.1), 0.82);
        const taper =
          c.layer === 'high_altocumulus'
            ? 1.0 - hFrac * 0.25
            : c.layer === 'thunderhead'
              ? hFrac > 0.78
                ? 1.25 // Classic cumulonimbus anvil top!
                : 1.0 - hFrac * 0.35
              : 1.0 - hFrac * 0.48;

        const angle = hash2(seed, 2.3) * Math.PI * 2;
        const radial = Math.sqrt(hash2(seed, 3.7)) * c.radius * taper * 0.72;
        const ox = Math.cos(angle) * radial;
        const oz = Math.sin(angle) * radial;
        const oy = hFrac * c.height;

        const basePuffSize =
          (c.radius * 0.62 + hash2(seed, 5.1) * c.radius * 0.45) *
          (c.layer === 'high_altocumulus' ? 1.15 : 0.95);
        const aspect = c.layer === 'high_altocumulus' || c.layer === 'low_stratus' ? 0.58 : 0.86;

        const bias = new THREE.Vector3(ox, oy - c.height * 0.25, oz);
        if (bias.lengthSq() < 1) bias.set(0, 1, 0);
        bias.normalize();

        this.puffs.push({
          worldPos: new THREE.Vector3(c.baseX + ox, c.baseY + oy, c.baseZ + oz),
          size: basePuffSize,
          aspect,
          macroNormalBias: bias,
          heightFraction: hFrac,
          seed: hash2(seed, 8.9),
          rotation: (hash2(seed, 9.4) - 0.5) * 1.1,
          opacity: c.layer === 'high_altocumulus' ? 0.84 : 0.97,
        });
      }
    }

    const total = this.puffs.length;
    const geo = new THREE.PlaneGeometry(1, 1);
    const macroBiasArr = new Float32Array(total * 3);
    const metaArr = new Float32Array(total * 4);

    this.puffMesh = new THREE.InstancedMesh(geo, this.puffMaterial, total);
    this.puffMesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < total; i++) {
      const p = this.puffs[i];
      dummy.position.copy(p.worldPos);
      dummy.scale.set(p.size, p.size * p.aspect, 1);
      dummy.updateMatrix();
      this.puffMesh.setMatrixAt(i, dummy.matrix);

      macroBiasArr[i * 3 + 0] = p.macroNormalBias.x;
      macroBiasArr[i * 3 + 1] = p.macroNormalBias.y;
      macroBiasArr[i * 3 + 2] = p.macroNormalBias.z;

      metaArr[i * 4 + 0] = p.heightFraction;
      metaArr[i * 4 + 1] = p.seed;
      metaArr[i * 4 + 2] = p.rotation;
      metaArr[i * 4 + 3] = p.opacity;
    }

    geo.setAttribute('aMacroBias', new THREE.InstancedBufferAttribute(macroBiasArr, 3));
    geo.setAttribute('aPuffMeta', new THREE.InstancedBufferAttribute(metaArr, 4));
    this.puffMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.puffMesh);
  }

  private buildLocalFlyThroughMist(): void {
    for (let i = 0; i < 16; i++) {
      const sp = new THREE.Sprite(this.localMistMat);
      sp.scale.setScalar(48 + (i % 4) * 18);
      this.localMistSprites.push(sp);
      this.localMistGroup.add(sp);
    }
  }

  public setGameplayMode(_mode: GameplayModeId): void {
    // Multi-layer volumetric decks remain active across all modes
  }

  public applyWeather(weather: WeatherConfig): void {
    this.windStrength = weather.windStrength;
    this.puffMaterial.uniforms.uDensityMult.value = clamp(weather.cloudDensityMult * 1.12, 0.4, 1.62);
    this.puffMaterial.uniforms.uWeatherScale.value =
      0.88 + clamp(weather.cloudDensityMult, 0.4, 1.5) * 0.22;
  }

  public applyPreset(preset: AtmospherePreset, sunDirection: THREE.Vector3): void {
    const u = this.puffMaterial.uniforms;
    u.uSunDir.value.copy(sunDirection);
    u.uCloudBright.value.copy(preset.cloudBrightColor);
    u.uCloudMid.value.copy(preset.cloudMidColor);
    u.uCloudShadow.value.copy(preset.cloudShadowColor);
    u.uCloudRim.value.copy(preset.cloudRimColor);
    u.uSkyHorizon.value.copy(preset.skyHorizon);
    u.uFogColor.value.copy(preset.fogColor);
    u.uFogDensity.value = preset.fogDensity;
    this.localMistMat.color.copy(preset.cloudBrightColor);
  }

  public applyGraphicsQuality(quality: GraphicsConfig): void {
    const changed =
      this.currentQuality.cloudClusterCount !== quality.cloudClusterCount ||
      this.currentQuality.cloudLobesPerCluster !== quality.cloudLobesPerCluster;
    this.currentQuality = quality;
    this.puffMaterial.uniforms.uDrawDist.value = quality.drawDistance;
    if (changed) {
      this.rebuildMeshes();
    }
  }

  /**
   * Returns volumetric cloud density [0..1] at exact 3D world position (accounting for wind & wrap!)
   */
  public getCloudDensityAt(pos: THREE.Vector3): number {
    const activeCount = Math.min(this.clusters.length, this.currentQuality.cloudClusterCount);
    const halfWrap = this.wrapSpan * 0.5;
    let maxD = 0;

    for (let i = 0; i < activeCount; i++) {
      const c = this.clusters[i];
      if (pos.y < c.baseY - 90 || pos.y > c.baseY + c.height + 120) continue;

      let dx = ((c.baseX + this.windOffset.x - pos.x + halfWrap) % this.wrapSpan + this.wrapSpan) % this.wrapSpan - halfWrap;
      let dz = ((c.baseZ + this.windOffset.y - pos.z + halfWrap) % this.wrapSpan + this.wrapSpan) % this.wrapSpan - halfWrap;

      const horizR = c.radius * 0.78;
      if (Math.abs(dx) > horizR || Math.abs(dz) > horizR) continue;
      const dHoriz = Math.hypot(dx, dz) / horizR;
      if (dHoriz >= 1.0) continue;

      const midY = c.baseY + c.height * 0.5;
      const dVert = Math.abs(pos.y - midY) / (c.height * 0.58);
      if (dVert >= 1.0) continue;

      const d = (1 - dHoriz * dHoriz) * (1 - dVert * dVert);
      if (d > maxD) maxD = d;
    }

    return clamp(maxD * this.puffMaterial.uniforms.uDensityMult.value, 0, 1);
  }

  public update(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    cloudDensity: number,
    lightningFlash = 0
  ): void {
    this.windOffset.x += this.baseWindVelocity.x * this.windStrength * dt;
    this.windOffset.y += this.baseWindVelocity.y * this.windStrength * dt;

    this.puffMaterial.uniforms.uTime.value = elapsed;
    this.puffMaterial.uniforms.uAnchorPos.value.copy(focusPos);
    this.puffMaterial.uniforms.uLightningFlash.value = lightningFlash;

    // Local canopy mist envelope when flying inside thick 3D cloud volumes
    this.localMistMat.opacity = clamp(cloudDensity * 0.44, 0, 0.42);
    this.localMistGroup.visible = cloudDensity > 0.03;
    if (this.localMistGroup.visible) {
      for (let i = 0; i < this.localMistSprites.length; i++) {
        const angle = (i / this.localMistSprites.length) * Math.PI * 2 + elapsed * 0.15;
        const r = 24 + (i % 3) * 16;
        const yOff = ((i % 5) - 2) * 9;
        this.localMistSprites[i].position.set(
          focusPos.x + Math.cos(angle) * r,
          focusPos.y + yOff,
          focusPos.z + Math.sin(angle) * r
        );
      }
    }
  }
}
