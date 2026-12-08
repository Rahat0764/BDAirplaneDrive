import * as THREE from 'three';
import { AtmospherePreset, GraphicsConfig } from '../types';

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldDir = position;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vWorldDir;

uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform float uMoonVis;
uniform float uStarVis;
uniform vec3 uSkyZenith;
uniform vec3 uSkyUpper;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyGround;
uniform vec3 uSunColor;
uniform vec3 uCloudBright;
uniform vec3 uCloudMid;
uniform vec3 uCloudShadow;
uniform vec3 uCloudRim;
uniform float uTime;
uniform float uCameraAlt;
uniform float uLightningFlash;
uniform int uSteps;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise2(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float billowFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    float n = noise2(p);
    float b = 1.0 - abs(n * 2.0 - 1.0);
    v += a * mix(n, b * b, 0.65);
    p = rot * p * 2.08 + vec2(9.2, 14.5);
    a *= 0.49;
  }
  return v;
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.02, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
}

void main() {
  vec3 dir = normalize(vWorldDir);
  // Earth horizon depression increases as aircraft climbs to high altitude!
  float horizonDip = -clamp(sqrt(max(0.0, uCameraAlt)) * 0.00115, 0.0, 0.14);
  float elev = dir.y - horizonDip;

  // Stratospheric darkening above 4,500 m .. 15,000 m gives unmistakable high-altitude feel!
  float stratoT = smoothstep(3500.0, 14500.0, uCameraAlt);
  vec3 zenithCol = mix(uSkyZenith, vec3(0.012, 0.038, 0.115), stratoT * 0.78);
  vec3 upperCol = mix(uSkyUpper, vec3(0.045, 0.14, 0.34), stratoT * 0.62);

  float upT = clamp(elev, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, upperCol, pow(upT, 0.46));
  sky = mix(sky, zenithCol, pow(upT, 1.22));

  if (elev < 0.0) {
    sky = mix(uSkyHorizon, uSkyGround, clamp(-elev * 3.4, 0.0, 1.0));
  }

  // Rayleigh & Mie solar scattering
  float sunMu = dot(dir, uSunDir);
  float mieGlow = pow(max(sunMu, 0.0), 8.0) * 0.26 + pow(max(sunMu, 0.0), 96.0) * 0.55;
  float horizonGlow = exp(-abs(elev) * 6.8) * pow(max(sunMu * 0.5 + 0.5, 0.0), 2.5) * 0.22;
  sky += uSunColor * (mieGlow + horizonGlow);

  // Stars (also faintly visible at extreme stratospheric altitude!)
  float effStarVis = max(uStarVis, stratoT * 0.42);
  if (effStarVis > 0.01 && elev > 0.04) {
    vec3 starCell = floor(dir * 340.0);
    float rnd = hash13(starCell);
    if (rnd > 0.9955) {
      float twinkle = 0.7 + 0.3 * sin(uTime * 2.3 + rnd * 90.0);
      float starBright = smoothstep(0.9955, 1.0, rnd) * twinkle * effStarVis * smoothstep(0.04, 0.32, elev);
      sky += vec3(0.88, 0.93, 1.0) * starBright * 1.35;
    }
  }

  // Photorealistic Moon disc with Maria & craters
  if (uMoonVis > 0.01) {
    float moonCos = dot(dir, uMoonDir);
    float moonRadiusCos = cos(0.044);
    float moonHalo = pow(max(moonCos, 0.0), 140.0) * 0.22 * uMoonVis;
    sky += vec3(0.86, 0.91, 1.0) * moonHalo;

    if (moonCos > moonRadiusCos - 0.0006) {
      vec3 moonRight = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
      vec3 moonUp = cross(uMoonDir, moonRight);
      vec2 mUv = vec2(dot(dir, moonRight), dot(dir, moonUp)) / sin(0.044);
      float r2 = dot(mUv, mUv);
      if (r2 < 1.0) {
        float z = sqrt(max(0.0, 1.0 - r2));
        float maria = fbm2(mUv * 2.3 + vec2(3.7, 1.4));
        float craters = fbm2(mUv * 9.5 - vec2(4.2, 6.1));
        float mariaMask = smoothstep(0.45, 0.66, maria);
        vec3 moonSurf = mix(vec3(0.98, 0.965, 0.91), vec3(0.73, 0.75, 0.76), mariaMask * 0.78);
        moonSurf *= 0.90 + 0.14 * craters;
        float limb = pow(z, 0.26);
        float diskEdge = smoothstep(1.0, 0.955, sqrt(r2));
        vec3 moonFinal = moonSurf * (0.86 + 0.20 * limb);
        vec3 daytimeBlend = max(sky, mix(sky, moonFinal, 0.88 * uMoonVis));
        sky = mix(sky, daytimeBlend, diskEdge);
      }
    }
  }

  if (uStarVis < 0.65) {
    float sunDisc = smoothstep(0.9992, 0.99975, sunMu);
    sky += uSunColor * sunDisc * 3.0;
  }

  // High-altitude wispy cirrus clouds (sit around 8,500 m world altitude!)
  float cirrusRelElev = dir.y - (8500.0 - uCameraAlt) * 0.000035;
  if (cirrusRelElev > 0.02) {
    vec2 cirrusUv = dir.xz / (cirrusRelElev + 0.14) * 0.85 + vec2(uTime * 0.002, -uTime * 0.0011);
    float c1 = fbm2(cirrusUv * 1.8);
    float c2 = fbm2(cirrusUv * 4.2 + vec2(c1 * 1.4));
    float cirrus = smoothstep(0.56, 0.86, c1 * 0.65 + c2 * 0.35) * smoothstep(0.02, 0.22, cirrusRelElev) * smoothstep(0.95, 0.25, cirrusRelElev);
    vec3 cirrusCol = mix(uCloudMid, uCloudBright, 0.78);
    sky = mix(sky, cirrusCol, cirrus * 0.36);
  }

  // Altitude-anchored distant volumetric horizon cloud deck (anchored around 1,650 m world altitude!)
  // Below 1,650m it frames the upper horizon; above 1,800m you soar ABOVE a vast sunlit cloud sea!
  float deckShift = clamp((1650.0 - uCameraAlt) * 0.000048, -0.22, 0.12);
  float relCloudElev = elev - deckShift;
  if (relCloudElev > -0.10 && relCloudElev < 0.36) {
    float projY = max(abs(relCloudElev) + 0.042, 0.028);
    vec2 baseUv = dir.xz / projY * 0.40 + vec2(uTime * 0.0015, uTime * 0.0008);

    float accumAlpha = 0.0;
    vec3 accumColor = vec3(0.0);
    int steps = clamp(uSteps, 6, 20);
    float invSteps = 1.0 / float(steps);
    float phase = clamp(hgPhase(sunMu, 0.56) * 0.45 + 0.55, 0.45, 1.48);

    for (int i = 0; i < 20; i++) {
      if (i >= steps) break;
      float hFrac = (float(i) + 0.5) * invSteps;
      vec2 sampleUv = baseUv * (1.0 - hFrac * 0.15) + vec2(hFrac * 0.08, -hFrac * 0.05);
      float densityNoise = billowFbm(sampleUv * 2.1);

      float bandMask = smoothstep(0.36, 0.01, relCloudElev - hFrac * 0.15) * smoothstep(-0.10, -0.005, relCloudElev);
      float heightProfile = sin(hFrac * 3.14159265);
      float d = smoothstep(0.50, 0.79, densityNoise) * bandMask * (0.55 + 0.65 * heightProfile);

      if (d > 0.005) {
        vec2 sunStepUv = sampleUv + uSunDir.xz * 0.09;
        float occ = billowFbm(sunStepUv * 2.1);
        float lit = clamp((densityNoise - occ * 0.82) * 2.4 + hFrac * 0.74, 0.0, 1.0);

        vec3 cCol = mix(uCloudShadow, uCloudMid, smoothstep(0.0, 0.48, lit));
        cCol = mix(cCol, uCloudBright, smoothstep(0.38, 0.88, lit));
        cCol += uCloudRim * pow(lit, 3.0) * (phase - 0.45) * 0.36;

        float distFade = smoothstep(0.32, -0.02, relCloudElev);
        cCol = mix(cCol, mix(cCol, uSkyHorizon, 0.42), distFade * 0.52);

        float stepAlpha = d * 0.24;
        accumColor += (1.0 - accumAlpha) * stepAlpha * cCol;
        accumAlpha += (1.0 - accumAlpha) * stepAlpha;
        if (accumAlpha > 0.94) break;
      }
    }

    sky = sky * (1.0 - accumAlpha) + accumColor;
  }

  sky += vec3(0.7, 0.82, 1.0) * uLightningFlash * 0.45;
  gl_FragColor = vec4(sky, 1.0);
}
`;

export class SkyAtmosphere {
  public readonly skyMesh: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunDirection = new THREE.Vector3();
  public readonly moonDirection = new THREE.Vector3();

  private material: THREE.ShaderMaterial;
  private pmremGenerator: THREE.PMREMGenerator;
  private envScene: THREE.Scene;
  private envSkyMesh: THREE.Mesh;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;
  // PMREM env-map regeneration is a real GPU hitch, and applyPreset() runs
  // every 15 s in auto day/night mode — so only rebuild the env map when the
  // sky has visibly changed (coarse signature on sun angle + key colours).
  private lastEnvSignature = '';
  // In-cloud state (CloudSystem reports density; main.ts forwards it here).
  private sceneRef: THREE.Scene | null = null;
  private baseFogDensity = 0.000028;
  private baseSunIntensity = 3.3;
  private baseHemiIntensity = 1.1;
  private inCloudFactor = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, quality: GraphicsConfig) {
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.material = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, -0.5) },
        uMoonDir: { value: new THREE.Vector3(0.35, 0.45, -0.82) },
        uMoonVis: { value: 0.9 },
        uStarVis: { value: 0.0 },
        uSkyZenith: { value: new THREE.Color('#072963') },
        uSkyUpper: { value: new THREE.Color('#195fb4') },
        uSkyHorizon: { value: new THREE.Color('#8ec8f6') },
        uSkyGround: { value: new THREE.Color('#426f55') },
        uSunColor: { value: new THREE.Color('#fffcf4') },
        uCloudBright: { value: new THREE.Color('#ffffff') },
        uCloudMid: { value: new THREE.Color('#d8e7f8') },
        uCloudShadow: { value: new THREE.Color('#537cb3') },
        uCloudRim: { value: new THREE.Color('#ffffff') },
        uTime: { value: 0 },
        uCameraAlt: { value: 400 },
        uLightningFlash: { value: 0 },
        uSteps: { value: quality.skyRaymarchSteps },
      },
    });

    const skyGeo = new THREE.SphereGeometry(52000, 48, 32);
    this.skyMesh = new THREE.Mesh(skyGeo, this.material);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -1000;
    scene.add(this.skyMesh);

    this.envScene = new THREE.Scene();
    this.envSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), this.material);
    this.envScene.add(this.envSkyMesh);

    this.sunLight = new THREE.DirectionalLight(0xfffaf0, 3.3);
    this.sunLight.castShadow = quality.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sunLight.shadow.camera.near = 8;
    this.sunLight.shadow.camera.far = 1800;
    const d = 260;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00032;
    this.sunLight.shadow.normalBias = 0.022;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x6ba6e8, 0x3b563c, 1.1);
    scene.add(this.hemiLight);
  }

  private sphericalToDir(elevDeg: number, azimDeg: number, out: THREE.Vector3): THREE.Vector3 {
    const elev = THREE.MathUtils.degToRad(elevDeg);
    const azim = THREE.MathUtils.degToRad(azimDeg);
    const cosE = Math.cos(elev);
    out.set(Math.sin(azim) * cosE, Math.sin(elev), -Math.cos(azim) * cosE).normalize();
    return out;
  }

  public applyPreset(
    preset: AtmospherePreset,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer
  ): void {
    this.sphericalToDir(preset.sunElevationDeg, preset.sunAzimuthDeg, this.sunDirection);
    this.sphericalToDir(preset.moonElevationDeg, preset.moonAzimuthDeg, this.moonDirection);

    const u = this.material.uniforms;
    u.uSunDir.value.copy(this.sunDirection);
    u.uMoonDir.value.copy(this.moonDirection);
    u.uMoonVis.value = preset.moonVisibility;
    u.uStarVis.value = preset.starVisibility;
    u.uSkyZenith.value.copy(preset.skyZenith);
    u.uSkyUpper.value.copy(preset.skyUpper);
    u.uSkyHorizon.value.copy(preset.skyHorizon);
    u.uSkyGround.value.copy(preset.skyGroundBounce);
    u.uSunColor.value.copy(preset.sunColor);
    u.uCloudBright.value.copy(preset.cloudBrightColor);
    u.uCloudMid.value.copy(preset.cloudMidColor);
    u.uCloudShadow.value.copy(preset.cloudShadowColor);
    u.uCloudRim.value.copy(preset.cloudRimColor);

    this.sunLight.color.copy(preset.sunColor);
    this.sunLight.intensity = preset.sunIntensity;
    this.hemiLight.color.copy(preset.hemiSkyColor);
    this.hemiLight.groundColor.copy(preset.hemiGroundColor);
    this.hemiLight.intensity = preset.hemiIntensity;

    renderer.toneMappingExposure = preset.exposure;

    if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(preset.fogColor.getHex(), preset.fogDensity);
    } else {
      scene.fog.color.copy(preset.fogColor);
      scene.fog.density = preset.fogDensity;
    }

    // Remember the unmodified preset values so setInCloudFactor() can scale
    // them, and re-apply any active in-cloud factor after a preset change.
    this.sceneRef = scene;
    this.baseFogDensity = preset.fogDensity;
    this.baseSunIntensity = preset.sunIntensity;
    this.baseHemiIntensity = preset.hemiIntensity;
    this.applyInCloudFactor();

    // Regenerate the PMREM environment map only when the sky visibly changed.
    const envSignature = [
      Math.round(preset.sunElevationDeg / 2),
      preset.sunColor.getHexString(),
      preset.skyZenith.getHexString(),
      preset.skyHorizon.getHexString(),
      preset.exposure.toFixed(2),
    ].join('|');
    if (envSignature !== this.lastEnvSignature) {
      this.lastEnvSignature = envSignature;
      if (this.currentEnvRT) {
        this.currentEnvRT.dispose();
      }
      this.currentEnvRT = this.pmremGenerator.fromScene(this.envScene, 0.02);
      scene.environment = this.currentEnvRT.texture;
    }
  }

  /**
   * Reduced visibility + diffuse light while flying inside thick cloud.
   * Call once per frame (or when the density changes) with the value from
   * CloudSystem.getCloudDensityAt(). 0 = clear air, 1 = deep inside a cloud:
   * fog density scales up to 10x and the sun dims to ~45% so the cockpit
   * genuinely whites out. The local mist sprites in CloudSystem provide the
   * near-field white-out; this handles the far-field visibility.
   */
  public setInCloudFactor(density: number): void {
    const d = THREE.MathUtils.clamp(density, 0, 1);
    if (Math.abs(d - this.inCloudFactor) < 0.02) return;
    this.inCloudFactor = d;
    this.applyInCloudFactor();
  }

  private applyInCloudFactor(): void {
    const d = this.inCloudFactor;
    if (this.sceneRef && this.sceneRef.fog instanceof THREE.FogExp2) {
      this.sceneRef.fog.density = this.baseFogDensity * (1 + d * 9);
    }
    this.sunLight.intensity = this.baseSunIntensity * (1 - d * 0.55);
    this.hemiLight.intensity = this.baseHemiIntensity * (1 - d * 0.25);
  }

  public applyGraphicsQuality(quality: GraphicsConfig): void {
    this.material.uniforms.uSteps.value = quality.skyRaymarchSteps;
    this.sunLight.castShadow = quality.shadowsEnabled;
    if (
      quality.shadowsEnabled &&
      this.sunLight.shadow.mapSize.x !== quality.shadowMapSize
    ) {
      this.sunLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public update(elapsed: number, focusPos: THREE.Vector3, lightningFlash = 0): void {
    this.material.uniforms.uTime.value = elapsed;
    this.material.uniforms.uCameraAlt.value = Math.max(0, focusPos.y);
    this.material.uniforms.uLightningFlash.value = lightningFlash;
    this.skyMesh.position.copy(focusPos);

    this.sunLight.position.copy(focusPos).addScaledVector(this.sunDirection, 450);
    this.sunLight.target.position.copy(focusPos);
    this.sunLight.target.updateMatrixWorld();
  }
}
