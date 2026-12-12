import * as THREE from 'three';
import { AtmospherePreset, GraphicsConfig } from '../types';
import { clamp, fbm2D, hash2, noise2D, ridged2D, smoothstep } from '../utils/noise';

export interface AirportInfo {
  runwayCenter: THREE.Vector3;
  runwayLength: number;
  runwayWidth: number;
  elevation: number;
  thresholdSouth: THREE.Vector3;
  thresholdNorth: THREE.Vector3;
  islandRunwayCenter: THREE.Vector3;
}

export class TerrainSystem {
  public readonly group = new THREE.Group();
  public readonly airport: AirportInfo = {
    runwayCenter: new THREE.Vector3(0, 28.0, 1620),
    runwayLength: 980,
    runwayWidth: 34,
    elevation: 28.0,
    thresholdSouth: new THREE.Vector3(0, 28.0, 2060),
    thresholdNorth: new THREE.Vector3(0, 28.0, 1180),
    islandRunwayCenter: new THREE.Vector3(-3350, 18.0, -4850),
  };

  private terrainMesh: THREE.Mesh | null = null;
  private outerSkirtMesh: THREE.Mesh;
  private oceanMesh: THREE.Mesh;
  private riverMesh!: THREE.Mesh;
  private lakeMesh!: THREE.Mesh;
  private highwayGroup = new THREE.Group();
  private airportGroup = new THREE.Group();
  private propsGroup = new THREE.Group();

  private treeTrunksMesh: THREE.InstancedMesh | null = null;
  private pineCanopyMesh: THREE.InstancedMesh | null = null;
  private lushCanopyMesh: THREE.InstancedMesh | null = null;
  private settlementWallsMesh: THREE.InstancedMesh | null = null;
  private settlementRoofsMesh: THREE.InstancedMesh | null = null;
  private settlementChimneysMesh: THREE.InstancedMesh | null = null;
  private hayBalesMesh: THREE.InstancedMesh | null = null;

  private windmillRotors: THREE.Group[] = [];
  private lighthouseBeamGroup: THREE.Group | null = null;
  private lighthouseSpot: THREE.PointLight | null = null;
  private birdFlockGroup = new THREE.Group();
  private currentElapsed = 0;
  private rawHeightCache = { x: Number.NaN, z: Number.NaN, value: 0 };
  private terrainHeightCache = { x: Number.NaN, z: Number.NaN, value: 0 };
  private waterHeightCache = {
    x: Number.NaN,
    z: Number.NaN,
    elapsed: Number.NaN,
    value: null as number | null,
  };

  private terrainMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.ShaderMaterial;
  private settlementWallMat: THREE.MeshStandardMaterial;
  private settlementRoofMat: THREE.MeshStandardMaterial;
  private runwayLightMat: THREE.MeshBasicMaterial;
  private highwayLampMat: THREE.MeshBasicMaterial;
  private beaconLightObj: THREE.PointLight;

  private shaderUniforms = {
    uTime: { value: 0 },
    uCloudDrift: { value: new THREE.Vector2(0, 0) },
    uNightLights: { value: 0 },
    uShadowTint: { value: new THREE.Color('#5a80b8') },
  };

  private currentQuality: GraphicsConfig;
  private readonly terrainSize = 22000;

  constructor(scene: THREE.Scene, quality: GraphicsConfig) {
    this.currentQuality = quality;

    this.terrainMat = this.createTerrainMaterial();
    this.waterMat = this.createWaterMaterial();

    const houseFacadeTex = this.createHouseFacadeTexture();
    const roofTileTex = this.createRoofTileTexture();

    this.settlementWallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: houseFacadeTex,
      roughness: 0.78,
      metalness: 0.04,
      emissive: new THREE.Color(0xffb85c),
      emissiveMap: houseFacadeTex,
      emissiveIntensity: 0.0,
    });

    this.settlementRoofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roofTileTex,
      roughness: 0.68,
      metalness: 0.05,
    });

    this.runwayLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3d1 });
    this.highwayLampMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });

    // Expansive Sparkling Open Sea with High-Detail Animated Gerstner Waves
    const oceanGeo = new THREE.PlaneGeometry(76000, 76000, 140, 140);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.waterMat);
    this.oceanMesh.position.y = 0.0;
    this.group.add(this.oceanMesh);

    // Distant horizon ocean bed skirt
    const outerGeo = new THREE.RingGeometry(10800, 31000, 64, 4);
    outerGeo.rotateX(-Math.PI / 2);
    this.outerSkirtMesh = new THREE.Mesh(
      outerGeo,
      new THREE.MeshStandardMaterial({ color: 0x1c4b6e, roughness: 0.9 })
    );
    this.outerSkirtMesh.position.y = -3.0;
    this.group.add(this.outerSkirtMesh);

    this.beaconLightObj = new THREE.PointLight(0x88ffaa, 0, 320);

    this.buildFlowingRiverAndLake();
    this.buildLandableHighwayAndBridge();
    this.buildAirports();
    this.buildWindmillsSailboatsAndBirds();

    this.group.add(this.highwayGroup);
    this.group.add(this.airportGroup);
    this.group.add(this.propsGroup);
    this.group.add(this.birdFlockGroup);

    this.rebuildTerrainAndScenery();
    scene.add(this.group);
  }

  public riverCenterX(z: number): number {
    return -230 + Math.sin(z * 0.00082) * 210 + Math.cos(z * 0.00036 + 0.8) * 125;
  }

  public riverSurfaceY(z: number): number {
    // Smoothly slopes from 18m in the upper south valley down to 12.5m at the alpine lake, then 0m into the bay!
    if (z < -5150) {
      return 12.5 * (1.0 - smoothstep(-5150, -6450, z));
    }
    return 12.5 + smoothstep(-4500, 2400, z) * 6.0;
  }

  /**
   * Landable Grand Valley Scenic Highway centerline (z from +2500 down to -4900 — 7.4 km long!)
   */
  public highwayCenterX(z: number): number {
    return 245 + Math.sin(z * 0.00052 + 1.1) * 145;
  }

  public highwayElevation(z: number): number {
    // Smooth, gentle aviation-grade landable profile (~29m..35m) so planes can land anywhere along it!
    return 31.0 + Math.sin(z * 0.00045) * 3.5;
  }

  public classifySurface(x: number, z: number): 'runway' | 'highway' | 'water' | 'terrain' {
    // Main Airport Runway 36/18
    if (
      Math.abs(x - this.airport.runwayCenter.x) <= this.airport.runwayWidth * 0.6 &&
      Math.abs(z - this.airport.runwayCenter.z) <= this.airport.runwayLength * 0.52
    ) {
      return 'runway';
    }
    // Coastal Island Airstrip
    if (
      Math.abs(x - this.airport.islandRunwayCenter.x) <= 16 &&
      Math.abs(z - this.airport.islandRunwayCenter.z) <= 350
    ) {
      return 'runway';
    }
    // Landable Grand Valley Scenic Highway (18m wide asphalt!)
    if (z > -4900 && z < 2500 && Math.abs(x - this.highwayCenterX(z)) <= 10.5) {
      return 'highway';
    }
    // Cross-valley River Bridge Deck at z = -1220 (x from -460 to +380)
    if (Math.abs(z + 1220) <= 9.0 && x >= -460 && x <= 380) {
      return 'highway';
    }
    const groundY = this.getTerrainHeight(x, z);
    const waterY = this.getWaterSurfaceHeight(x, z);
    if (waterY !== null && groundY <= waterY + 0.25) {
      return 'water';
    }
    return 'terrain';
  }

  /**
   * Shared Gerstner-inspired open-sea wave height used by BOTH GPU ocean shader & CPU water physics!
   */
  public getOceanWaveHeight(x: number, z: number, t = this.currentElapsed): number {
    const w1 = Math.sin(x * 0.014 + z * 0.009 + t * 1.35) * 0.52;
    const w2 = Math.sin(x * -0.022 + z * 0.018 + t * 1.75) * 0.32;
    const w3 = Math.cos(x * 0.041 - z * 0.036 + t * 2.3) * 0.16;
    return w1 + w2 + w3;
  }

  public getWaterSurfaceHeight(x: number, z: number): number | null {
    if (
      this.waterHeightCache.x === x &&
      this.waterHeightCache.z === z &&
      this.waterHeightCache.elapsed === this.currentElapsed
    ) {
      return this.waterHeightCache.value;
    }

    let value: number | null = null;
    // River channel
    if (z > -6500 && z < 2350 && Math.abs(x - this.riverCenterX(z)) < 36) {
      value = this.riverSurfaceY(z);
    } else {
      // Alpine Mirror Lake
      const lakeDist = Math.hypot((x + 260) * 0.85, (z + 4750) * 0.65);
      if (lakeDist < 460) {
        value = 12.5 + Math.sin(x * 0.05 + this.currentElapsed * 1.6) * 0.1;
      } else if (this.getRawLandHeight(x, z) < 0.85) {
        // Open Sea with live Gerstner swells
        value = this.getOceanWaveHeight(x, z, this.currentElapsed);
      }
    }

    this.waterHeightCache = { x, z, elapsed: this.currentElapsed, value };
    return value;
  }

  private getRawLandHeight(x: number, z: number): number {
    if (this.rawHeightCache.x === x && this.rawHeightCache.z === z) {
      return this.rawHeightCache.value;
    }

    const distFromOrigin = Math.hypot(x, z + 1200);
    const coastFade = 1.0 - smoothstep(7400, 10600, distFromOrigin);
    const bayMask = smoothstep(-2350, -4700, x) + smoothstep(-5850, -8200, z);

    const absX = Math.abs(x);
    const valleyMask = 1.0 - smoothstep(620, 2450, absX);

    const gentleRolling = fbm2D(x * 0.00044 + 3.1, z * 0.00044 - 1.7, 4) * 44 + 31;

    const mtnRidges = ridged2D(x * 0.00032 + 1.2, z * 0.00032 + 4.5, 5);
    const mtnDetail = fbm2D(x * 0.0012, z * 0.0012, 3) * 85;
    const eastBoost = smoothstep(950, 4200, x) * 1.18 + smoothstep(900, 3900, -x) * 0.78;
    const mountainHeight = (mtnRidges * 1120 + mtnDetail) * eastBoost;

    let h = gentleRolling * (0.48 + 0.52 * valleyMask) + mountainHeight * (1.0 - valleyMask * 0.88);

    if (bayMask > 0.001) {
      const islandNoise = ridged2D(x * 0.00065 - 7.3, z * 0.00065 + 2.1, 4);
      const islandH = (islandNoise - 0.41) * 330;
      h = THREE.MathUtils.lerp(h, islandH, clamp(bayMask, 0, 1));
    }

    const value = h * coastFade - (1.0 - coastFade) * 28.0;
    this.rawHeightCache = { x, z, value };
    return value;
  }

  /**
   * Exact continuous world height at any (x, z) coordinate in meters,
   * including flat grading for both airports, the 7.4 km Landable Scenic Highway, and the River Bridge!
   */
  public getTerrainHeight(x: number, z: number): number {
    if (this.terrainHeightCache.x === x && this.terrainHeightCache.z === z) {
      return this.terrainHeightCache.value;
    }

    let h = this.getRawLandHeight(x, z);

    // 1. Carve flowing valley river bed cleanly below riverSurfaceY(z)
    if (z > -6600 && z < 2450) {
      const rx = this.riverCenterX(z);
      const rDist = Math.abs(x - rx);
      if (rDist < 95) {
        const bedTarget = this.riverSurfaceY(z) - 4.2;
        const riverBlend = 1.0 - smoothstep(26, 95, rDist);
        h = THREE.MathUtils.lerp(h, Math.min(h, bedTarget), riverBlend);
      }
    }

    // 2. Carve Alpine Mirror Lake basin below 12.5m
    const lakeDist = Math.hypot((x + 260) * 0.85, (z + 4750) * 0.65);
    if (lakeDist < 540) {
      const lakeBlend = 1.0 - smoothstep(320, 540, lakeDist);
      h = THREE.MathUtils.lerp(h, 6.5, lakeBlend);
    }

    // 3. Grade LANDABLE GRAND VALLEY SCENIC HIGHWAY (flat 22m wide roadbed!)
    if (z > -4950 && z < 2550) {
      const hx = this.highwayCenterX(z);
      const hDist = Math.abs(x - hx);
      if (hDist < 58) {
        const endFade = smoothstep(-4950, -4750, z) * smoothstep(2550, 2350, z);
        const roadBlend = (1.0 - smoothstep(13, 56, hDist)) * endFade;
        h = THREE.MathUtils.lerp(h, this.highwayElevation(z), roadBlend);
      }
    }

    // 4. Support Cross-Valley River Bridge Deck at z = -1220 so planes can even land/roll across the bridge!
    if (Math.abs(z + 1220) <= 10.0 && x >= -465 && x <= 385) {
      const value = Math.max(h, 31.4);
      this.terrainHeightCache = { x, z, value };
      return value;
    }

    // 5. Grade Dream Valley Airport Plateau (Runway 36/18)
    const dxAir = Math.abs(x - this.airport.runwayCenter.x);
    const dzAir = Math.abs(z - this.airport.runwayCenter.z);
    const airFlatten = (1.0 - smoothstep(118, 360, dxAir)) * (1.0 - smoothstep(560, 920, dzAir));
    if (airFlatten > 0.001) {
      h = THREE.MathUtils.lerp(h, this.airport.elevation, airFlatten);
    }

    // 6. Grade Azure Island Coastal Airstrip Plateau (-3350, -4850, y = 18.0m)
    const dxIsl = Math.abs(x - this.airport.islandRunwayCenter.x);
    const dzIsl = Math.abs(z - this.airport.islandRunwayCenter.z);
    const islFlatten = (1.0 - smoothstep(65, 240, dxIsl)) * (1.0 - smoothstep(390, 680, dzIsl));
    if (islFlatten > 0.001) {
      h = THREE.MathUtils.lerp(h, this.airport.islandRunwayCenter.y, islFlatten);
    }

    this.terrainHeightCache = { x, z, value: h };
    return h;
  }

  private createTerrainMaterial(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.shaderUniforms.uTime;
      shader.uniforms.uCloudDrift = this.shaderUniforms.uCloudDrift;
      shader.uniforms.uShadowTint = this.shaderUniforms.uShadowTint;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainNormalW;
          `
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vec4 terrainWP = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorldPos = terrainWP.xyz;
          vTerrainNormalW = normalize(mat3(modelMatrix) * objectNormal);
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainNormalW;
          uniform float uTime;
          uniform vec2 uCloudDrift;
          uniform vec3 uShadowTint;

          float thash(vec2 p) {
            vec3 p3 = fract(vec3(p.xyx) * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            return fract((p3.x + p3.y) * p3.z);
          }

          float tnoise(vec2 x) {
            vec2 i = floor(x);
            vec2 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(thash(i), thash(i + vec2(1.0, 0.0)), f.x),
              mix(thash(i + vec2(0.0, 1.0)), thash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }

          float tfbm(vec2 p) {
            float s = 0.0;
            float a = 0.5;
            for (int i = 0; i < 3; i++) {
              s += a * tnoise(p);
              p = p * 2.05 + vec2(11.3, 7.9);
              a *= 0.5;
            }
            return s;
          }
          `
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec2 wp = vTerrainWorldPos.xz;
          float h = vTerrainWorldPos.y;
          vec3 nW = normalize(vTerrainNormalW);
          float slope = 1.0 - clamp(nW.y, 0.0, 1.0);

          float macroVar = tfbm(wp * 0.0014);
          float detailVar = tfbm(wp * 0.022);
          float microVar = tnoise(wp * 0.16);

          // Luminous Ghibli-inspired sunlit emerald & golden meadow patchwork fields!
          vec2 warpedFieldUv = wp * 0.0046 + vec2(tfbm(wp * 0.0009) * 1.35, tfbm(wp * 0.0009 + 9.2) * 1.35);
          vec2 fieldCell = floor(warpedFieldUv);
          vec2 fieldFrac = fract(warpedFieldUv);
          float cellId = thash(fieldCell);

          vec3 fieldCol1 = vec3(0.21, 0.48, 0.19); // Luminous Ghibli spring emerald
          vec3 fieldCol2 = vec3(0.35, 0.56, 0.22); // Warm sunlit chartreuse meadow
          vec3 fieldCol3 = vec3(0.52, 0.55, 0.25); // Golden wheat/barley field
          vec3 fieldCol4 = vec3(0.24, 0.40, 0.18); // Rich clover pasture
          vec3 parcelColor = cellId < 0.34 ? fieldCol1 : (cellId < 0.65 ? fieldCol2 : (cellId < 0.85 ? fieldCol3 : fieldCol4));

          float cropRows = sin((wp.x * cos(cellId * 6.28) + wp.y * sin(cellId * 6.28)) * 0.28) * 0.028;
          parcelColor += cropRows;

          // Subtle sunlit wildflower speckles in meadows
          float flowerNoise = tnoise(wp * 0.32);
          if (flowerNoise > 0.78 && cellId < 0.5) {
            parcelColor = mix(parcelColor, vec3(0.95, 0.88, 0.42), 0.35);
          }

          float borderDist = min(min(fieldFrac.x, 1.0 - fieldFrac.x), min(fieldFrac.y, 1.0 - fieldFrac.y));
          float hedgerow = 1.0 - smoothstep(0.015, 0.048, borderDist);
          parcelColor = mix(parcelColor, vec3(0.11, 0.26, 0.11), hedgerow * 0.75);

          float farmlandMask = (1.0 - smoothstep(46.0, 120.0, h)) * (1.0 - smoothstep(0.04, 0.15, slope)) * smoothstep(6.0, 16.0, h);
          vec3 hillGrass = mix(vec3(0.18, 0.40, 0.17), vec3(0.32, 0.51, 0.22), macroVar);
          vec3 deepForest = vec3(0.11, 0.28, 0.14);
          vec3 landColor = mix(mix(hillGrass, deepForest, smoothstep(95.0, 360.0, h) * 0.62), parcelColor, farmlandMask * 0.88);

          // Golden-white sandy coastal beaches & river pebbles
          float beachMask = 1.0 - smoothstep(1.2, 9.5, h);
          vec3 sandColor = mix(vec3(0.72, 0.66, 0.50), vec3(0.86, 0.81, 0.66), detailVar);
          landColor = mix(landColor, sandColor, beachMask * (1.0 - smoothstep(0.25, 0.5, slope)));

          // Clean warm-limestone & cool-slate cliff faces
          float rockMask = smoothstep(0.18, 0.38, slope + max(0.0, h - 320.0) * 0.00065);
          float strata = tnoise(vec2(wp.x * 0.008, h * 0.055));
          vec3 rockCol = mix(vec3(0.35, 0.36, 0.39), vec3(0.54, 0.51, 0.47), strata * 0.72 + microVar * 0.28);
          landColor = mix(landColor, rockCol, clamp(rockMask, 0.0, 1.0));

          // Crisp sunlit alpine snow peaks
          float snowHeightMask = smoothstep(500.0, 700.0, h + macroVar * 110.0);
          float snowSlopeKeep = 1.0 - smoothstep(0.38, 0.62, slope);
          float snowMask = clamp(snowHeightMask * (0.35 + 0.65 * snowSlopeKeep), 0.0, 1.0);
          vec3 snowCol = vec3(0.96, 0.98, 1.0) * (0.95 + 0.05 * microVar);
          landColor = mix(landColor, snowCol, snowMask);

          landColor *= 0.93 + 0.15 * detailVar * (1.0 - snowMask * 0.6);

          // CLEAN GHIBLI-STYLE CLOUD SHADOWS: crisp yet soft edges with cool sky-blue shadow tint!
          vec2 shadowUv = (wp - uCloudDrift) * 0.00058;
          float cloudShadow = smoothstep(0.50, 0.60, tfbm(shadowUv));
          vec3 coolShadowed = landColor * mix(vec3(1.0), uShadowTint * 1.12, 0.48);
          landColor = mix(landColor, coolShadowed * 0.74, cloudShadow);

          diffuseColor.rgb *= landColor;
          `
        );
    };

    return mat;
  }

  private createHouseFacadeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    // Warm sunlit Ghibli cream stucco plaster
    ctx.fillStyle = '#f4ede1';
    ctx.fillRect(0, 0, 256, 256);

    // Stone foundation plinth
    ctx.fillStyle = '#8b8378';
    ctx.fillRect(0, 214, 256, 42);

    // Half-timbered dark oak beams
    ctx.fillStyle = '#5a3d28';
    ctx.fillRect(0, 0, 256, 12);
    ctx.fillRect(0, 114, 256, 10);
    ctx.fillRect(0, 206, 256, 10);
    ctx.fillRect(0, 0, 12, 214);
    ctx.fillRect(244, 0, 12, 214);
    ctx.fillRect(122, 0, 10, 214);

    // Warm lit cottage windows with shutters & muntin bars
    const drawWindow = (wx: number, wy: number) => {
      ctx.fillStyle = '#3d5a73'; // Shutters
      ctx.fillRect(wx - 10, wy, 10, 46);
      ctx.fillRect(wx + 42, wy, 10, 46);
      ctx.fillStyle = '#ffe2a6'; // Warm glowing pane
      ctx.fillRect(wx, wy, 42, 46);
      ctx.strokeStyle = '#4a3221';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx, wy, 42, 46);
      ctx.beginPath();
      ctx.moveTo(wx + 21, wy);
      ctx.lineTo(wx + 21, wy + 46);
      ctx.moveTo(wx, wy + 23);
      ctx.lineTo(wx + 42, wy + 23);
      ctx.stroke();
    };

    drawWindow(36, 36);
    drawWindow(168, 36);
    drawWindow(36, 140);

    // Arched oak cottage door
    ctx.fillStyle = '#6b4226';
    ctx.fillRect(166, 148, 44, 66);
    ctx.strokeStyle = '#3e2514';
    ctx.lineWidth = 4;
    ctx.strokeRect(166, 148, 44, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }

  private createRoofTileTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#d4d4d4';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 24) {
      ctx.fillStyle = y % 48 === 0 ? '#bcbcbc' : '#cfcfcf';
      ctx.fillRect(0, y, 256, 22);
      ctx.fillStyle = '#8f8f8f';
      ctx.fillRect(0, y + 20, 256, 4);
      for (let x = (y % 48 === 0 ? 0 : 12); x < 256; x += 24) {
        ctx.fillStyle = '#9e9e9e';
        ctx.fillRect(x, y, 2, 22);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  }

  /**
   * Detailed Sparkling Open Sea, Flowing River & Mirror Lake Shader with
   * 3D Gerstner vertex waves, turquoise shallow lagoons, whitecap foam & Ghibli sun glints!
   */
  private createWaterMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: this.shaderUniforms.uTime,
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5) },
        uSunColor: { value: new THREE.Color('#fffaf0') },
        uSkyHorizon: { value: new THREE.Color('#8ec8f6') },
        uSkyZenith: { value: new THREE.Color('#0b357a') },
        uFogColor: { value: new THREE.Color('#95cbf5') },
        uFogDensity: { value: 0.00005 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vViewDist;
        varying float vWaveCrest;
        uniform float uTime;

        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);

          // Real 3D Gerstner swells on the open sea (y ~ 0) matching CPU water physics!
          float isSea = 1.0 - smoothstep(0.5, 2.5, abs(wp.y));
          float w1 = sin(wp.x * 0.014 + wp.z * 0.009 + uTime * 1.35) * 0.52;
          float w2 = sin(wp.x * -0.022 + wp.z * 0.018 + uTime * 1.75) * 0.32;
          float w3 = cos(wp.x * 0.041 - wp.z * 0.036 + uTime * 2.3) * 0.16;
          float waveY = (w1 + w2 + w3) * isSea;
          wp.y += waveY;
          vWaveCrest = clamp((waveY + 0.45) * 0.72, 0.0, 1.0);

          vWorldPos = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vViewDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vViewDist;
        varying float vWaveCrest;

        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        float whash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float wnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(whash(i), whash(i + vec2(1.0, 0.0)), f.x),
            mix(whash(i + vec2(0.0, 1.0)), whash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 uv1 = vWorldPos.xz * 0.026 + vec2(uTime * 0.46, -uTime * 0.36);
          vec2 uv2 = vWorldPos.xz * 0.072 + vec2(-uTime * 0.34, uTime * 0.52);
          vec2 uv3 = vWorldPos.xz * 0.19 + vec2(uTime * 0.68, uTime * 0.56);
          float w1 = wnoise(uv1);
          float w2 = wnoise(uv2);
          float w3 = wnoise(uv3);

          vec3 N = normalize(vec3(
            (w1 - 0.5) * 0.22 + (w2 - 0.5) * 0.14 + (w3 - 0.5) * 0.07,
            1.0,
            (w2 - 0.5) * 0.22 - (w1 - 0.5) * 0.14 + (w3 - 0.5) * 0.07
          ));
          vec3 V = normalize(cameraPosition - vWorldPos);

          float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.4);
          vec3 deepSapphire = vec3(0.03, 0.21, 0.46);
          vec3 emeraldLagoon = vec3(0.07, 0.56, 0.68);
          vec3 reflSky = mix(uSkyZenith, uSkyHorizon, 0.7);

          float shallowMix = smoothstep(0.22, 0.85, w1 * 0.55 + w2 * 0.45);
          vec3 baseWater = mix(deepSapphire, emeraldLagoon, 0.34 + shallowMix * 0.34 + vWaveCrest * 0.16);
          vec3 waterCol = mix(baseWater, reflSky, clamp(0.18 + fresnel * 0.78, 0.0, 0.90));

          // Open-sea whitecap foam on lively wave crests
          float crestFoam = smoothstep(0.76, 0.96, vWaveCrest * 0.68 + w2 * 0.48) * (1.0 - smoothstep(1400.0, 6200.0, vViewDist));
          waterCol = mix(waterCol, vec3(0.95, 0.99, 1.0), crestFoam * 0.58);

          // Riverbank shoreline foam ribbons
          float edgeDist = min(vUv.x, 1.0 - vUv.x);
          if (vWorldPos.y > 0.5 && edgeDist < 0.14) {
            float bankFoam = (1.0 - smoothstep(0.02, 0.14, edgeDist)) * smoothstep(0.42, 0.72, w2);
            waterCol = mix(waterCol, vec3(0.95, 0.99, 1.0), bankFoam * 0.78);
          }

          // Specular Sun Path + Ghibli Dancing Diamond Sun Sparkles
          vec3 H = normalize(uSunDir + V);
          float ndh = max(dot(N, H), 0.0);
          float specRibbon = pow(ndh, 190.0) * 1.65 + pow(ndh, 28.0) * 0.22;

          vec2 sparkleGrid = floor(vWorldPos.xz * 0.35 + vec2(uTime * 0.85, -uTime * 0.65));
          float spRnd = whash(sparkleGrid);
          float spFlash = smoothstep(0.964, 0.998, spRnd) * pow(ndh, 14.0) * (1.0 - smoothstep(450.0, 4200.0, vViewDist));
          waterCol += uSunColor * (specRibbon + spFlash * 2.6);

          float fog = 1.0 - exp(-pow(vViewDist * uFogDensity, 2.0));
          waterCol = mix(waterCol, uFogColor, clamp(fog, 0.0, 1.0));

          gl_FragColor = vec4(waterCol, 0.95);
        }
      `,
    });
  }

  private buildFlowingRiverAndLake(): void {
    // 1. Continuous 3D Flowing River Water Ribbon (z from +2350 to -6450, width 62m)
    const zSteps = 220;
    const halfWidth = 31;
    const positions = new Float32Array((zSteps + 1) * 2 * 3);
    const uvs = new Float32Array((zSteps + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= zSteps; i++) {
      const t = i / zSteps;
      const z = 2350 - t * 8800;
      const cx = this.riverCenterX(z);
      const y = this.riverSurfaceY(z);

      const vIdx = i * 2;
      positions[vIdx * 3 + 0] = cx - halfWidth;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z;
      uvs[vIdx * 2 + 0] = 0;
      uvs[vIdx * 2 + 1] = t * 40;

      positions[(vIdx + 1) * 3 + 0] = cx + halfWidth;
      positions[(vIdx + 1) * 3 + 1] = y;
      positions[(vIdx + 1) * 3 + 2] = z;
      uvs[(vIdx + 1) * 2 + 0] = 1;
      uvs[(vIdx + 1) * 2 + 1] = t * 40;

      if (i < zSteps) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    riverGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    riverGeo.setIndex(indices);
    riverGeo.computeVertexNormals();

    this.riverMesh = new THREE.Mesh(riverGeo, this.waterMat);
    this.group.add(this.riverMesh);

    // 2. Emerald Alpine Mirror Lake Water Disc at (-260, 12.5, -4750)
    const lakeGeo = new THREE.CircleGeometry(475, 48);
    lakeGeo.rotateX(-Math.PI / 2);
    lakeGeo.scale(1.05, 1, 1.32);
    this.lakeMesh = new THREE.Mesh(lakeGeo, this.waterMat);
    this.lakeMesh.position.set(-260, 12.52, -4750);
    this.group.add(this.lakeMesh);
  }

  private createHighwayTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Smooth dark slate asphalt with clean gravel shoulders
    ctx.fillStyle = '#5a6354';
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#333840';
    ctx.fillRect(18, 0, 220, 512);

    // Crisp white edge lines
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(26, 0, 6, 512);
    ctx.fillRect(224, 0, 6, 512);

    // Aviation/Highway bright yellow dashed centerline (great visual alignment for road landings!)
    ctx.fillStyle = '#fbbf24';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(125, y, 6, 36);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Builds the 7.4 km Landable Grand Valley Scenic Highway + Cross-Valley River Bridge!
   */
  private buildLandableHighwayAndBridge(): void {
    const roadTex = this.createHighwayTexture();
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.8,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const zSteps = 240;
    const halfWidth = 9.5; // 19m wide landable highway!
    const positions = new Float32Array((zSteps + 1) * 2 * 3);
    const uvs = new Float32Array((zSteps + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= zSteps; i++) {
      const t = i / zSteps;
      const z = 2500 - t * 7400; // From +2500 (south of airport) to -4900 (Alpine Lake!)
      const cx = this.highwayCenterX(z);
      const y = this.highwayElevation(z) + 0.16;

      // Tangent angle for perpendicular width
      const nextZ = z - 10;
      const dx = this.highwayCenterX(nextZ) - cx;
      const len = Math.hypot(dx, -10);
      const perpX = -(-10) / len;
      const perpZ = dx / len;

      const vIdx = i * 2;
      positions[vIdx * 3 + 0] = cx - perpX * halfWidth;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z - perpZ * halfWidth;
      uvs[vIdx * 2 + 0] = 0;
      uvs[vIdx * 2 + 1] = t * 110;

      positions[(vIdx + 1) * 3 + 0] = cx + perpX * halfWidth;
      positions[(vIdx + 1) * 3 + 1] = y;
      positions[(vIdx + 1) * 3 + 2] = z + perpZ * halfWidth;
      uvs[(vIdx + 1) * 2 + 0] = 1;
      uvs[(vIdx + 1) * 2 + 1] = t * 110;

      if (i < zSteps) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const highwayMesh = new THREE.Mesh(roadGeo, roadMat);
    highwayMesh.receiveShadow = true;
    this.highwayGroup.add(highwayMesh);

    // Cross-Valley Scenic Causeway Bridge at z = -1220 spanning right across the shimmering River!
    const bridgeLen = 850;
    const bridgeDeckGeo = new THREE.BoxGeometry(bridgeLen, 1.1, 18);
    const bridgeConcreteMat = new THREE.MeshStandardMaterial({ color: 0xe2dfd7, roughness: 0.7 });
    const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, bridgeConcreteMat);
    bridgeDeck.position.set(-40, 30.85, -1220);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    this.highwayGroup.add(bridgeDeck);

    // Asphalt top surface on the Bridge Deck
    const bridgeTopGeo = new THREE.PlaneGeometry(17.5, bridgeLen);
    bridgeTopGeo.rotateX(-Math.PI / 2);
    bridgeTopGeo.rotateY(Math.PI / 2);
    const bridgeTop = new THREE.Mesh(bridgeTopGeo, roadMat);
    bridgeTop.position.set(-40, 31.45, -1220);
    bridgeTop.receiveShadow = true;
    this.highwayGroup.add(bridgeTop);

    // Bridge Support Piers standing in the river & riverbank
    const pierGeo = new THREE.BoxGeometry(3.2, 26, 14);
    for (let px = -400; px <= 320; px += 90) {
      const pier = new THREE.Mesh(pierGeo, bridgeConcreteMat);
      pier.position.set(px, 18, -1220);
      pier.castShadow = true;
      this.highwayGroup.add(pier);
    }

    // Warm Glowing Highway Lantern Posts along the scenic road
    const lampCount = 74;
    const lampBulbGeo = new THREE.SphereGeometry(0.55, 6, 6);
    const lampInst = new THREE.InstancedMesh(lampBulbGeo, this.highwayLampMat, lampCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < lampCount; i++) {
      const z = 2300 - i * 95;
      const x = this.highwayCenterX(z) + (i % 2 === 0 ? 11.2 : -11.2);
      const y = this.highwayElevation(z) + 4.8;
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      lampInst.setMatrixAt(i, dummy.matrix);
    }
    lampInst.instanceMatrix.needsUpdate = true;
    this.highwayGroup.add(lampInst);
  }

  private buildAirports(): void {
    const cx = this.airport.runwayCenter.x;
    const cz = this.airport.runwayCenter.z;
    const cy = this.airport.elevation;
    const rwLen = this.airport.runwayLength;
    const rwWid = this.airport.runwayWidth;

    const apronGeo = new THREE.PlaneGeometry(rwWid + 92, rwLen + 120);
    apronGeo.rotateX(-Math.PI / 2);
    const apron = new THREE.Mesh(
      apronGeo,
      new THREE.MeshStandardMaterial({ color: 0x3b5934, roughness: 0.92 })
    );
    apron.position.set(cx + 18, cy + 0.05, cz);
    apron.receiveShadow = true;
    this.airportGroup.add(apron);

    // High-res Runway Texture
    const rCanvas = document.createElement('canvas');
    rCanvas.width = 256;
    rCanvas.height = 2048;
    const ctx = rCanvas.getContext('2d')!;
    ctx.fillStyle = '#2d3138';
    ctx.fillRect(0, 0, 256, 2048);

    // Bake surface wear into the existing atlas, with no additional draw calls.
    for (let i = 0; i < 18000; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.065)' : 'rgba(0,0,0,.16)';
      ctx.fillRect(hash2(i, 25) * 256, hash2(i, 26) * 2048, 2, 1);
    }
    ctx.fillStyle = 'rgba(0,0,0,.17)';
    for (let y = 0; y < 2048; y += 46) ctx.fillRect(0, y, 256, 1);
    for (const end of [0, 1]) {
      ctx.save();
      ctx.translate(128, end ? 2048 : 0);
      if (!end) ctx.rotate(Math.PI);
      ctx.fillStyle = 'rgba(7,9,13,.075)';
      for (let i = 0; i < 115; i++) {
        const offset = (hash2(i, 31) - .5) * 38;
        const y = -240 - hash2(i, 32) * 360;
        for (const side of [-1, 1]) ctx.fillRect(offset + side * 13, y, 2, -hash2(i, 33) * 180);
      }
      ctx.fillStyle = '#e3e6dc';
      ctx.textAlign = 'center';
      ctx.font = 'bold 64px sans-serif';
      ctx.scale(1, 0.65);
      ctx.fillText(end ? '36' : '18', 0, -196);
      ctx.restore();
    }

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(12, 30, 5, 1988);
    ctx.fillRect(239, 30, 5, 1988);

    for (let k = 0; k < 6; k++) {
      ctx.fillRect(32 + k * 14, 42, 8, 72);
      ctx.fillRect(148 + k * 14, 42, 8, 72);
      ctx.fillRect(32 + k * 14, 1934, 8, 72);
      ctx.fillRect(148 + k * 14, 1934, 8, 72);
    }
    ctx.fillRect(48, 310, 28, 110);
    ctx.fillRect(180, 310, 28, 110);
    ctx.fillRect(48, 1628, 28, 110);
    ctx.fillRect(180, 1628, 28, 110);

    for (let y = 208; y < 1810; y += 76) {
      ctx.fillRect(124, y, 8, 42);
    }

    const rTex = new THREE.CanvasTexture(rCanvas);
    rTex.anisotropy = 4;
    const runwayMat = new THREE.MeshStandardMaterial({
      map: rTex,
      roughness: 0.8,
      metalness: 0.05,
    });

    const runwayGeo = new THREE.PlaneGeometry(rwWid, rwLen);
    runwayGeo.rotateX(-Math.PI / 2);
    const runwayMesh = new THREE.Mesh(runwayGeo, runwayMat);
    runwayMesh.position.set(cx, cy + 0.14, cz);
    runwayMesh.receiveShadow = true;
    this.airportGroup.add(runwayMesh);

    // Parallel Taxiway + Hangars + Control Tower
    const taxiGeo = new THREE.PlaneGeometry(44, 430);
    taxiGeo.rotateX(-Math.PI / 2);
    const tarmac = new THREE.Mesh(
      taxiGeo,
      new THREE.MeshStandardMaterial({ color: 0x363b42, roughness: 0.85 })
    );
    tarmac.position.set(cx + 46, cy + 0.11, cz + 40);
    tarmac.receiveShadow = true;
    this.airportGroup.add(tarmac);

    const hangarMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.55 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb84a39, roughness: 0.55 });

    for (let h = 0; h < 2; h++) {
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(24, 9, 30), hangarMat);
      hangar.position.set(cx + 68, cy + 4.5, cz - 20 + h * 48);
      hangar.castShadow = true;
      hangar.receiveShadow = true;
      this.airportGroup.add(hangar);

      const hRoof = new THREE.Mesh(
        new THREE.CylinderGeometry(12.4, 12.4, 30.4, 16, 1, false, 0, Math.PI),
        roofMat
      );
      hRoof.rotation.z = Math.PI / 2;
      hRoof.rotation.y = Math.PI / 2;
      hRoof.position.set(cx + 68, cy + 9.0, cz - 20 + h * 48);
      hRoof.castShadow = true;
      this.airportGroup.add(hRoof);
    }

    const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(8, 22, 8), hangarMat);
    towerShaft.position.set(cx + 66, cy + 11, cz + 92);
    towerShaft.castShadow = true;
    this.airportGroup.add(towerShaft);

    const towerCab = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 5.6, 5.2, 8),
      new THREE.MeshStandardMaterial({
        color: 0x89c4f4,
        roughness: 0.15,
        metalness: 0.6,
        emissive: 0x3b78a8,
        emissiveIntensity: 0.35,
      })
    );
    towerCab.position.set(cx + 66, cy + 24.5, cz + 92);
    this.airportGroup.add(towerCab);

    const trim = new THREE.MeshStandardMaterial({ color: 0x384654, roughness: 0.48 });
    const gallery = new THREE.InstancedMesh(new THREE.BoxGeometry(), trim, 22);
    const section = new THREE.Object3D();
    let part = 0;
    const addPart = (x: number, y: number, z: number, w: number, h: number, d: number) => {
      section.position.set(cx + x, cy + y, cz + z);
      section.scale.set(w, h, d);
      section.updateMatrix();
      gallery.setMatrixAt(part++, section.matrix);
    };
    addPart(66, 27.3, 92, 14.6, 0.55, 14.6);
    addPart(66, 21.8, 92, 14, 0.55, 14);
    for (let h = 0; h < 2; h++) {
      for (let door = 0; door < 5; door++) {
        const z = -30 + h * 48 + door * 5;
        addPart(55.94, 3.75, z, 0.16, 7.45, 4.8);
        addPart(55.84, 6.25, z, 0.13, 1.15, 4.6);
      }
    }
    gallery.castShadow = true;
    this.airportGroup.add(gallery);

    // Orange & White Windsock beside Runway 36 threshold
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.15, 7, 6),
      new THREE.MeshStandardMaterial({ color: 0xdddddd })
    );
    pole.position.set(cx - 26, cy + 3.5, cz + 380);
    this.airportGroup.add(pole);
    const sock = new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 3.4, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xf97316, side: THREE.DoubleSide })
    );
    sock.rotation.z = Math.PI / 2;
    sock.position.set(cx - 24.2, cy + 6.7, cz + 380);
    this.airportGroup.add(sock);

    this.beaconLightObj.position.set(cx + 66, cy + 29, cz + 92);
    this.airportGroup.add(this.beaconLightObj);

    // Runway Edge Lights
    const edgeLightGeo = new THREE.SphereGeometry(0.48, 6, 6);
    const numPairs = 26;
    const edgeInst = new THREE.InstancedMesh(edgeLightGeo, this.runwayLightMat, numPairs * 2);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < numPairs; i++) {
      const lz = cz - rwLen * 0.48 + (i / (numPairs - 1)) * rwLen * 0.96;
      dummy.position.set(cx - rwWid * 0.5 - 1.2, cy + 0.5, lz);
      dummy.updateMatrix();
      edgeInst.setMatrixAt(idx++, dummy.matrix);

      dummy.position.set(cx + rwWid * 0.5 + 1.2, cy + 0.5, lz);
      dummy.updateMatrix();
      edgeInst.setMatrixAt(idx++, dummy.matrix);
    }
    edgeInst.instanceMatrix.needsUpdate = true;
    this.airportGroup.add(edgeInst);

    // 2. Second Airport: Azure Island Coastal Airstrip (-3350, 18.0, -4850)
    const islGeo = new THREE.PlaneGeometry(28, 680);
    islGeo.rotateX(-Math.PI / 2);
    const islMesh = new THREE.Mesh(islGeo, runwayMat);
    islMesh.position.copy(this.airport.islandRunwayCenter).add(new THREE.Vector3(0, 0.14, 0));
    islMesh.receiveShadow = true;
    this.airportGroup.add(islMesh);
  }

  /**
   * Builds Detailed Stone & Lattice-Sail Ghibli Windmills, Coastal Lighthouse & Harbor Pier,
   * Cabin Sailboats on the open sea/lake, and gliding white Seabirds!
   */
  private buildWindmillsSailboatsAndBirds(): void {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfbf8f1, roughness: 0.65 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.85 });
    const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xb54b38, roughness: 0.68 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.82 });
    const sailCanvasMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });

    // 8 Scenic Farmland & Hilltop Windmills with stone plinths, balconies & wooden lattice sails
    const millCoords: Array<[number, number]> = [
      [410, -280],
      [480, -920],
      [-460, -1580],
      [420, -2450],
      [-510, -3300],
      [350, -3950],
      [-760, -680],
      [620, -1820],
    ];

    for (const [mx, mz] of millCoords) {
      const my = this.getTerrainHeight(mx, mz);
      if (my < 14) continue;

      const mill = new THREE.Group();
      mill.position.set(mx, my, mz);

      // Stone foundation base + tapered plaster tower
      const base = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.9, 4.2, 12), stoneMat);
      base.position.y = 2.1;
      base.castShadow = true;
      base.receiveShadow = true;
      mill.add(base);

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 4.2, 16.5, 14), whiteMat);
      tower.position.y = 12.2;
      tower.castShadow = true;
      tower.receiveShadow = true;
      mill.add(tower);

      // Wooden circular gallery balcony
      const gallery = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.2, 0.55, 14), woodMat);
      gallery.position.y = 11.4;
      mill.add(gallery);

      // Arched wooden door
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.5, 0.4), woodMat);
      door.position.set(0, 1.25, 4.5);
      mill.add(door);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.85, 3.8, 14), terracottaMat);
      cap.position.y = 22.1;
      cap.castShadow = true;
      mill.add(cap);

      // Hub & 4 Detailed Wooden Lattice + Canvas Sails
      const rotor = new THREE.Group();
      rotor.position.set(0, 18.6, -2.7);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.2, 10), woodMat);
      hub.rotation.x = Math.PI / 2;
      rotor.add(hub);

      const sparGeo = new THREE.BoxGeometry(0.28, 13.0, 0.24);
      sparGeo.translate(0, 6.5, 0);
      const canvasGeo = new THREE.PlaneGeometry(1.75, 10.6);
      canvasGeo.translate(0.95, 7.2, 0.08);

      for (let b = 0; b < 4; b++) {
        const bWrap = new THREE.Group();
        bWrap.rotation.z = (b * Math.PI) / 2;

        const spar = new THREE.Mesh(sparGeo, woodMat);
        spar.castShadow = true;
        bWrap.add(spar);

        const sail = new THREE.Mesh(canvasGeo, sailCanvasMat);
        sail.castShadow = true;
        bWrap.add(sail);

        // Cross-bars along the lattice frame
        for (let r = 0; r < 5; r++) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.16, 0.16), woodMat);
          rung.position.set(0.92, 2.8 + r * 2.2, 0.05);
          bWrap.add(rung);
        }

        rotor.add(bWrap);
      }
      mill.add(rotor);
      this.windmillRotors.push(rotor);
      this.propsGroup.add(mill);
    }

    // Coastal Red-and-White Striped Lighthouse & Wooden Sea Harbor Pier overlooking the Open Sea!
    const lhX = -2680;
    const lhZ = -4180;
    const lhY = Math.max(4.0, this.getTerrainHeight(lhX, lhZ));
    const lighthouse = new THREE.Group();
    lighthouse.position.set(lhX, lhY, lhZ);

    const redMat = new THREE.MeshStandardMaterial({ color: 0xc83737, roughness: 0.55 });
    for (let s = 0; s < 5; s++) {
      const rBot = 4.6 - s * 0.42;
      const rTop = 4.6 - (s + 1) * 0.42;
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rBot, 5.4, 16),
        s % 2 === 0 ? whiteMat : redMat
      );
      seg.position.y = 2.7 + s * 5.4;
      seg.castShadow = true;
      lighthouse.add(seg);
    }

    const lanternGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.3, 4.0, 14),
      new THREE.MeshBasicMaterial({ color: 0xfff3b8 })
    );
    lanternGlass.position.y = 29.0;
    lighthouse.add(lanternGlass);

    const lhCap = new THREE.Mesh(new THREE.ConeGeometry(2.8, 3.2, 14), redMat);
    lhCap.position.y = 32.5;
    lighthouse.add(lhCap);

    // Rotating Lighthouse Volumetric Light Beam
    this.lighthouseBeamGroup = new THREE.Group();
    this.lighthouseBeamGroup.position.y = 29.0;
    const beamGeo = new THREE.ConeGeometry(16, 160, 16, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, 80);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam1 = new THREE.Mesh(beamGeo, beamMat);
    const beam2 = beam1.clone();
    beam2.rotation.y = Math.PI;
    this.lighthouseBeamGroup.add(beam1, beam2);
    lighthouse.add(this.lighthouseBeamGroup);

    this.lighthouseSpot = new THREE.PointLight(0xffe9a3, 1.5, 420);
    this.lighthouseSpot.position.set(0, 29.5, 0);
    lighthouse.add(this.lighthouseSpot);
    this.propsGroup.add(lighthouse);

    // Wooden Harbor Pier extending into the Turquoise Bay
    const pier = new THREE.Group();
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(10, 1.2, 85), woodMat);
    pierDeck.position.set(-2520, 2.4, -4420);
    pierDeck.rotation.y = 0.45;
    pierDeck.castShadow = true;
    pier.add(pierDeck);
    this.propsGroup.add(pier);

    // Detailed Cabin Sailboats on the Alpine Lake & Open Sea
    const boatSpots: Array<[number, number, number]> = [
      [-230, 12.5, -4620],
      [-330, 12.5, -4880],
      [-180, 12.5, -4960],
      [-2800, 0.0, -5200],
      [-3100, 0.0, -5650],
      [-3700, 0.0, -4300],
      [-4100, 0.0, -5100],
      [-2650, 0.0, -6100],
      [-3450, 0.0, -6400],
      [-4400, 0.0, -4650],
    ];

    for (let i = 0; i < boatSpots.length; i++) {
      const [bx, by, bz] = boatSpots[i];
      if (by === 0.0 && this.getTerrainHeight(bx, bz) > -1.0) continue;

      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.3, 9.2), whiteMat);
      hull.position.y = 0.45;
      hull.castShadow = true;
      boat.add(hull);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.35, 9.3), i % 2 === 0 ? redMat : woodMat);
      trim.position.y = 0.85;
      boat.add(trim);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.0, 3.2), whiteMat);
      cabin.position.set(0, 1.35, 0.6);
      boat.add(cabin);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 11.0, 6), woodMat);
      mast.position.set(0, 6.2, -1.6);
      boat.add(mast);

      const sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0);
      sailShape.lineTo(0, 10.2);
      sailShape.lineTo(5.2, 0.5);
      sailShape.closePath();
      const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), sailCanvasMat);
      sail.rotation.y = Math.PI / 2;
      sail.position.set(0, 1.4, -1.6);
      boat.add(sail);

      boat.position.set(bx, by, bz);
      boat.rotation.y = i * 1.1;
      this.propsGroup.add(boat);
    }

    // Graceful White Seabird Flock wheeling gently over the sunlit valley & sea
    const birdMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    for (let b = 0; b < 24; b++) {
      const bird = new THREE.Group();
      const wingGeo = new THREE.PlaneGeometry(2.4, 0.65);
      const lw = new THREE.Mesh(wingGeo, birdMat);
      lw.position.x = -1.1;
      lw.rotation.x = -Math.PI / 2;
      lw.rotation.y = 0.25;
      const rw = new THREE.Mesh(wingGeo, birdMat);
      rw.position.x = 1.1;
      rw.rotation.x = -Math.PI / 2;
      rw.rotation.y = -0.25;
      bird.add(lw, rw);

      const ang = (b / 24) * Math.PI * 2;
      const rad = 60 + (b % 5) * 28;
      bird.position.set(Math.cos(ang) * rad, (b % 4) * 14, Math.sin(ang) * rad);
      bird.rotation.y = -ang;
      this.birdFlockGroup.add(bird);
    }
    this.birdFlockGroup.position.set(-120, 210, -1400);
  }

  public rebuildTerrainAndScenery(): void {
    if (this.terrainMesh) {
      this.group.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      this.terrainMesh = null;
    }
    for (const m of [
      this.treeTrunksMesh,
      this.pineCanopyMesh,
      this.lushCanopyMesh,
      this.settlementWallsMesh,
      this.settlementRoofsMesh,
      this.settlementChimneysMesh,
      this.hayBalesMesh,
    ]) {
      if (m) {
        this.group.remove(m);
        m.geometry.dispose();
      }
    }

    const segs = this.currentQuality.terrainSegments;
    const geo = new THREE.PlaneGeometry(this.terrainSize, this.terrainSize, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i) - 1800;
      posAttr.setZ(i, vz);
      posAttr.setY(i, this.getTerrainHeight(vx, vz));
    }
    geo.computeVertexNormals();

    this.terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    this.terrainMesh.receiveShadow = this.currentQuality.shadowsEnabled;
    this.group.add(this.terrainMesh);

    this.buildInstancedForest();
    this.buildInstancedSettlements();
  }

  private buildInstancedForest(): void {
    const maxTrees = this.currentQuality.treeCount;
    const pineMax = Math.floor(maxTrees * 0.5);
    const lushMax = maxTrees - pineMax;

    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.68, 3.6, 5);
    trunkGeo.translate(0, 1.8, 0);
    const pineGeo = new THREE.ConeGeometry(3.6, 10.8, 6);
    pineGeo.translate(0, 7.8, 0);
    // Rounded fluffy Ghibli broadleaf tree crown!
    const lushGeo = new THREE.IcosahedronGeometry(4.6, 1);
    lushGeo.scale(1.08, 0.92, 1.08);
    lushGeo.translate(0, 6.8, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x523b28, roughness: 0.95 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
    const pines = new THREE.InstancedMesh(pineGeo, canopyMat, pineMax);
    const lushes = new THREE.InstancedMesh(lushGeo, canopyMat, lushMax);

    pines.castShadow = this.currentQuality.shadowsEnabled;
    lushes.castShadow = this.currentQuality.shadowsEnabled;
    pines.receiveShadow = this.currentQuality.shadowsEnabled;
    lushes.receiveShadow = this.currentQuality.shadowsEnabled;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placedTotal = 0;
    let placedPine = 0;
    let placedLush = 0;
    let attempts = 0;

    while (placedTotal < maxTrees && attempts < maxTrees * 4) {
      attempts++;
      const r1 = hash2(attempts, 811);
      const r2 = hash2(attempts, 812);
      const r3 = hash2(attempts, 813);

      const x = (r1 - 0.5) * 14500;
      const z = (r2 - 0.58) * 14500;

      if (Math.abs(x) < 260 && z > 850 && z < 2500) continue;
      if (Math.abs(x + 3350) < 150 && Math.abs(z + 4850) < 520) continue;
      if (Math.abs(x - this.riverCenterX(z)) < 58) continue;
      if (Math.abs(x - this.highwayCenterX(z)) < 28) continue;
      if (Math.abs(z + 1220) < 24 && x > -500 && x < 420) continue;

      const y = this.getTerrainHeight(x, z);
      if (y < 9.5 || y > 510) continue;

      const densityChance = y > 50 ? 0.88 : 0.25;
      if (noise2D(x * 0.003, z * 0.003) + densityChance < 0.4) continue;

      const scale = 0.85 + r3 * 1.15;
      dummy.position.set(x, y - 0.3, z);
      dummy.rotation.set(0, r1 * Math.PI * 2, 0);
      dummy.scale.set(scale, scale * (0.92 + 0.28 * r2), scale);
      dummy.updateMatrix();

      trunks.setMatrixAt(placedTotal, dummy.matrix);

      const preferLush = y < 185 && placedLush < lushMax;
      if ((preferLush && r2 > 0.28) || placedPine >= pineMax) {
        lushes.setMatrixAt(placedLush, dummy.matrix);
        // Vibrant sunlit Ghibli broadleaf greens
        color.setHSL(0.27 + (r3 - 0.5) * 0.06, 0.52 + r2 * 0.16, 0.24 + r1 * 0.12);
        lushes.setColorAt(placedLush, color);
        placedLush++;
      } else {
        pines.setMatrixAt(placedPine, dummy.matrix);
        color.setHSL(0.31 + (r3 - 0.5) * 0.05, 0.44 + r2 * 0.14, 0.17 + r1 * 0.1);
        pines.setColorAt(placedPine, color);
        placedPine++;
      }

      placedTotal++;
    }

    trunks.count = placedTotal;
    pines.count = placedPine;
    lushes.count = placedLush;
    trunks.instanceMatrix.needsUpdate = true;
    pines.instanceMatrix.needsUpdate = true;
    lushes.instanceMatrix.needsUpdate = true;
    if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
    if (lushes.instanceColor) lushes.instanceColor.needsUpdate = true;

    this.treeTrunksMesh = trunks;
    this.pineCanopyMesh = pines;
    this.lushCanopyMesh = lushes;
    this.group.add(trunks, pines, lushes);
  }

  private buildInstancedSettlements(): void {
    const hubs: Array<[number, number]> = [
      [340, -420],
      [-390, -1850],
      [360, -3200],
      [180, -4550],
      [-1250, -2900],
    ];

    const maxBuildings = this.currentQuality.buildingCount;
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    wallGeo.translate(0, 0.5, 0);
    const roofGeo = new THREE.ConeGeometry(0.84, 0.62, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 1.3, 0);
    const chimneyGeo = new THREE.BoxGeometry(0.14, 0.42, 0.14);
    chimneyGeo.translate(0.24, 1.32, 0.16);

    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x7c5142, roughness: 0.88 });
    const walls = new THREE.InstancedMesh(wallGeo, this.settlementWallMat, maxBuildings);
    const roofs = new THREE.InstancedMesh(roofGeo, this.settlementRoofMat, maxBuildings);
    const chimneys = new THREE.InstancedMesh(chimneyGeo, chimneyMat, maxBuildings);
    walls.castShadow = this.currentQuality.shadowsEnabled;
    roofs.castShadow = this.currentQuality.shadowsEnabled;
    walls.receiveShadow = this.currentQuality.shadowsEnabled;

    const dummy = new THREE.Object3D();
    const roofCol = new THREE.Color();
    let placed = 0;

    for (let i = 0; i < maxBuildings * 3 && placed < maxBuildings; i++) {
      const hub = hubs[i % hubs.length];
      const r1 = hash2(i, 901);
      const r2 = hash2(i, 902);
      const r3 = hash2(i, 903);

      const ang = r1 * Math.PI * 2;
      const rad = 40 + Math.sqrt(r2) * 310;
      const x = hub[0] + Math.cos(ang) * rad;
      const z = hub[1] + Math.sin(ang) * rad;

      if (Math.abs(x - this.riverCenterX(z)) < 58) continue;
      if (Math.abs(x - this.highwayCenterX(z)) < 26) continue;

      const y = this.getTerrainHeight(x, z);
      if (y < 14 || y > 140) continue;

      const w = 9 + r1 * 8;
      const h = 5.5 + r3 * 6.0;
      const d = 9 + r2 * 9;

      dummy.position.set(x, y - 0.4, z);
      dummy.rotation.set(0, r3 * Math.PI, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();

      walls.setMatrixAt(placed, dummy.matrix);
      roofs.setMatrixAt(placed, dummy.matrix);
      chimneys.setMatrixAt(placed, dummy.matrix);

      // Warm Mediterranean / Ghibli terracotta, slate-blue, and ochre roofs
      if (r1 < 0.58) roofCol.setHex(0xc44d38);
      else if (r1 < 0.82) roofCol.setHex(0x3f6185);
      else roofCol.setHex(0x8c5c38);
      roofs.setColorAt(placed, roofCol);

      placed++;
    }

    walls.count = placed;
    roofs.count = placed;
    chimneys.count = placed;
    walls.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    chimneys.instanceMatrix.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;

    this.settlementWallsMesh = walls;
    this.settlementRoofsMesh = roofs;
    this.settlementChimneysMesh = chimneys;
    this.group.add(walls, roofs, chimneys);

    // Golden Rolled Hay Bales scattered across sunlit valley farmland fields!
    const hayMax = Math.floor(maxBuildings * 1.4);
    const hayGeo = new THREE.CylinderGeometry(1.4, 1.4, 2.2, 10);
    hayGeo.rotateZ(Math.PI / 2);
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xd9b35b, roughness: 0.92 });
    const hayInst = new THREE.InstancedMesh(hayGeo, hayMat, hayMax);
    let hayPlaced = 0;

    for (let i = 0; i < hayMax * 3 && hayPlaced < hayMax; i++) {
      const r1 = hash2(i, 951);
      const r2 = hash2(i, 952);
      const x = (r1 - 0.5) * 2400;
      const z = -4200 + r2 * 5200;
      if (Math.abs(x - this.riverCenterX(z)) < 70) continue;
      if (Math.abs(x - this.highwayCenterX(z)) < 38) continue;
      if (Math.abs(x) < 220 && z > 900) continue;
      const y = this.getTerrainHeight(x, z);
      if (y < 16 || y > 72) continue;

      dummy.position.set(x, y + 1.0, z);
      dummy.rotation.set(0, r1 * Math.PI * 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hayInst.setMatrixAt(hayPlaced++, dummy.matrix);
    }
    hayInst.count = hayPlaced;
    hayInst.instanceMatrix.needsUpdate = true;
    this.hayBalesMesh = hayInst;
    this.group.add(hayInst);
  }

  public applyPreset(preset: AtmospherePreset, sunDir: THREE.Vector3): void {
    const wu = this.waterMat.uniforms;
    wu.uSunDir.value.copy(sunDir);
    wu.uSunColor.value.copy(preset.sunColor);
    wu.uSkyHorizon.value.copy(preset.skyHorizon);
    wu.uSkyZenith.value.copy(preset.skyZenith);
    wu.uFogColor.value.copy(preset.fogColor);
    wu.uFogDensity.value = preset.fogDensity;

    this.shaderUniforms.uNightLights.value = preset.nightLights;
    this.shaderUniforms.uShadowTint.value.copy(preset.cloudShadowColor);
    this.settlementWallMat.emissiveIntensity = preset.nightLights * 0.45;
    this.beaconLightObj.intensity = 0.6 + preset.nightLights * 3.5;
    if (this.lighthouseSpot) {
      this.lighthouseSpot.intensity = 1.2 + preset.nightLights * 6.5;
    }
    this.runwayLightMat.color.setHex(preset.nightLights > 0.3 ? 0xffe6a3 : 0xdde6ee);
    this.highwayLampMat.color.setHex(preset.nightLights > 0.25 ? 0xffd27d : 0xd8dee6);
  }

  public applyGraphicsQuality(quality: GraphicsConfig): void {
    const needsRebuild =
      quality.terrainSegments !== this.currentQuality.terrainSegments ||
      quality.treeCount !== this.currentQuality.treeCount ||
      quality.shadowsEnabled !== this.currentQuality.shadowsEnabled;
    this.currentQuality = quality;
    if (needsRebuild) {
      this.rebuildTerrainAndScenery();
    }
  }

  public update(elapsed: number, focusPos: THREE.Vector3): void {
    this.currentElapsed = elapsed;
    this.shaderUniforms.uTime.value = elapsed;
    this.shaderUniforms.uCloudDrift.value.set(elapsed * 5.2, -elapsed * 2.2);

    this.oceanMesh.position.x = Math.round(focusPos.x / 500) * 500;
    this.oceanMesh.position.z = Math.round(focusPos.z / 500) * 500;

    // Spin farmland windmills peacefully
    for (let i = 0; i < this.windmillRotors.length; i++) {
      this.windmillRotors[i].rotation.z = elapsed * 0.58 + i;
    }

    // Rotate coastal lighthouse beacon beam
    if (this.lighthouseBeamGroup) {
      this.lighthouseBeamGroup.rotation.y = elapsed * 0.65;
    }

    // Wheel white seabird flock lazily through the sunlit valley air
    this.birdFlockGroup.rotation.y = elapsed * 0.12;
  }

  public dispose(): void {
    if (this.terrainMesh) this.terrainMesh.geometry.dispose();
    this.outerSkirtMesh.geometry.dispose();
    this.oceanMesh.geometry.dispose();
    this.riverMesh.geometry.dispose();
    this.lakeMesh.geometry.dispose();
    this.terrainMat.dispose();
    this.waterMat.dispose();
    this.settlementWallMat.dispose();
    this.runwayLightMat.dispose();
    this.highwayLampMat.dispose();
  }
}
