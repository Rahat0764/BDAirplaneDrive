import * as THREE from 'three';
import {
  AtmospherePreset,
  AtmospherePresetId,
  BiomeId,
  GraphicsConfig,
  GraphicsPresetId,
  ResolvedGraphicsPresetId,
  WeatherConfig,
  WeatherPresetId,
} from '../types';

export const ATMOSPHERE_PRESETS: Record<AtmospherePresetId, AtmospherePreset> = {
  afternoon_moon: {
    id: 'afternoon_moon',
    name: 'High Noon Clear',
    subtitle: 'Deep cobalt zenith, sunlit cumulus formations & high-altitude clarity',
    sunElevationDeg: 54,
    sunAzimuthDeg: -48,
    moonElevationDeg: 26,
    moonAzimuthDeg: 24,
    moonVisibility: 0.72,
    starVisibility: 0.0,
    skyZenith: new THREE.Color('#072963'),
    skyUpper: new THREE.Color('#195fb4'),
    skyHorizon: new THREE.Color('#8ec8f6'),
    skyGroundBounce: new THREE.Color('#426f55'),
    sunColor: new THREE.Color('#fffcf4'),
    sunIntensity: 3.45,
    hemiSkyColor: new THREE.Color('#7dbbf7'),
    hemiGroundColor: new THREE.Color('#395f3f'),
    hemiIntensity: 1.22,
    cloudBrightColor: new THREE.Color('#ffffff'),
    cloudMidColor: new THREE.Color('#d8e7f8'),
    cloudShadowColor: new THREE.Color('#537cb3'),
    cloudRimColor: new THREE.Color('#ffffff'),
    fogColor: new THREE.Color('#97ccf5'),
    fogDensity: 0.000028,
    exposure: 1.08,
    nightLights: 0.0,
  },
  morning: {
    id: 'morning',
    name: 'Dawn Scramble',
    subtitle: 'Crisp sunrise gold horizon, cool coastal mist & long runway shadows',
    sunElevationDeg: 20,
    sunAzimuthDeg: -72,
    moonElevationDeg: 18,
    moonAzimuthDeg: 68,
    moonVisibility: 0.35,
    starVisibility: 0.0,
    skyZenith: new THREE.Color('#15488e'),
    skyUpper: new THREE.Color('#4789ce'),
    skyHorizon: new THREE.Color('#f7dec6'),
    skyGroundBounce: new THREE.Color('#5e7c5d'),
    sunColor: new THREE.Color('#ffebd0'),
    sunIntensity: 2.95,
    hemiSkyColor: new THREE.Color('#a4cbf0'),
    hemiGroundColor: new THREE.Color('#4b6745'),
    hemiIntensity: 1.12,
    cloudBrightColor: new THREE.Color('#fff9f0'),
    cloudMidColor: new THREE.Color('#e2e6f4'),
    cloudShadowColor: new THREE.Color('#6986b2'),
    cloudRimColor: new THREE.Color('#fff0d8'),
    fogColor: new THREE.Color('#e0e3ee'),
    fogDensity: 0.000034,
    exposure: 1.07,
    nightLights: 0.08,
  },
  golden_hour: {
    id: 'golden_hour',
    name: 'Golden Vector',
    subtitle: 'Warm amber low sun, dramatic mountain ridge relief & gilded clouds',
    sunElevationDeg: 12,
    sunAzimuthDeg: -34,
    moonElevationDeg: 25,
    moonAzimuthDeg: 45,
    moonVisibility: 0.55,
    starVisibility: 0.05,
    skyZenith: new THREE.Color('#13366d'),
    skyUpper: new THREE.Color('#386ca6'),
    skyHorizon: new THREE.Color('#fabd7a'),
    skyGroundBounce: new THREE.Color('#6e553b'),
    sunColor: new THREE.Color('#ffc782'),
    sunIntensity: 3.0,
    hemiSkyColor: new THREE.Color('#d2a88a'),
    hemiGroundColor: new THREE.Color('#4b3f2e'),
    hemiIntensity: 1.02,
    cloudBrightColor: new THREE.Color('#ffebd0'),
    cloudMidColor: new THREE.Color('#d8b5a8'),
    cloudShadowColor: new THREE.Color('#4f6692'),
    cloudRimColor: new THREE.Color('#ffd999'),
    fogColor: new THREE.Color('#e6bc96'),
    fogDensity: 0.000036,
    exposure: 1.06,
    nightLights: 0.36,
  },
  sunset: {
    id: 'sunset',
    name: 'Crimson Dusk',
    subtitle: 'Fiery horizon scatter, deep indigo zenith & illuminated airfield strobes',
    sunElevationDeg: 4.2,
    sunAzimuthDeg: -16,
    moonElevationDeg: 32,
    moonAzimuthDeg: 38,
    moonVisibility: 0.85,
    starVisibility: 0.3,
    skyZenith: new THREE.Color('#111c4a'),
    skyUpper: new THREE.Color('#433e7d'),
    skyHorizon: new THREE.Color('#fa845e'),
    skyGroundBounce: new THREE.Color('#4c323e'),
    sunColor: new THREE.Color('#ff9461'),
    sunIntensity: 2.35,
    hemiSkyColor: new THREE.Color('#aa7290'),
    hemiGroundColor: new THREE.Color('#2e2634'),
    hemiIntensity: 0.9,
    cloudBrightColor: new THREE.Color('#ffc6a8'),
    cloudMidColor: new THREE.Color('#b07a94'),
    cloudShadowColor: new THREE.Color('#394273'),
    cloudRimColor: new THREE.Color('#ffaa7c'),
    fogColor: new THREE.Color('#c27d83'),
    fogDensity: 0.000038,
    exposure: 1.06,
    nightLights: 0.84,
  },
  blue_hour: {
    id: 'blue_hour',
    name: 'Tactical Twilight',
    subtitle: 'Sapphire twilight, high-contrast runway PAPI lights & glowing afterburners',
    sunElevationDeg: 26,
    sunAzimuthDeg: 22,
    moonElevationDeg: 30,
    moonAzimuthDeg: 22,
    moonVisibility: 1.0,
    starVisibility: 0.85,
    skyZenith: new THREE.Color('#05122e'),
    skyUpper: new THREE.Color('#103068'),
    skyHorizon: new THREE.Color('#31639f'),
    skyGroundBounce: new THREE.Color('#162942'),
    sunColor: new THREE.Color('#e2eeff'),
    sunIntensity: 1.75,
    hemiSkyColor: new THREE.Color('#4d7ebd'),
    hemiGroundColor: new THREE.Color('#142133'),
    hemiIntensity: 0.88,
    cloudBrightColor: new THREE.Color('#ebf3ff'),
    cloudMidColor: new THREE.Color('#92b1db'),
    cloudShadowColor: new THREE.Color('#243f6d'),
    cloudRimColor: new THREE.Color('#f8fbff'),
    fogColor: new THREE.Color('#2a5387'),
    fogDensity: 0.000034,
    exposure: 1.12,
    nightLights: 1.0,
  },
  midnight: {
    id: 'midnight',
    name: 'Night Ops',
    subtitle: 'Starlit midnight sky, radiant full moon & illuminated island runways',
    sunElevationDeg: 34,
    sunAzimuthDeg: 18,
    moonElevationDeg: 38,
    moonAzimuthDeg: 18,
    moonVisibility: 1.0,
    starVisibility: 1.0,
    skyZenith: new THREE.Color('#020715'),
    skyUpper: new THREE.Color('#081838'),
    skyHorizon: new THREE.Color('#193763'),
    skyGroundBounce: new THREE.Color('#0b1627'),
    sunColor: new THREE.Color('#cfe2ff'),
    sunIntensity: 1.38,
    hemiSkyColor: new THREE.Color('#33588f'),
    hemiGroundColor: new THREE.Color('#0d1624'),
    hemiIntensity: 0.8,
    cloudBrightColor: new THREE.Color('#d2e3fa'),
    cloudMidColor: new THREE.Color('#6b8ab4'),
    cloudShadowColor: new THREE.Color('#182a4c'),
    cloudRimColor: new THREE.Color('#eaf3ff'),
    fogColor: new THREE.Color('#162f52'),
    fogDensity: 0.000032,
    exposure: 1.12,
    nightLights: 1.0,
  },
};

export const ATMOSPHERE_ORDER: AtmospherePresetId[] = [
  'morning',
  'afternoon_moon',
  'golden_hour',
  'sunset',
  'blue_hour',
  'midnight',
];

export const PRESET_REPRESENTATIVE_HOUR: Record<AtmospherePresetId, number> = {
  morning: 8.2,
  afternoon_moon: 13.5,
  golden_hour: 16.8,
  sunset: 18.2,
  blue_hour: 19.6,
  midnight: 23.0,
};

export const WEATHER_PRESETS: Record<WeatherPresetId, WeatherConfig> = {
  ghibli_cumulus: {
    id: 'ghibli_cumulus',
    name: 'Tropical Cumulus',
    icon: 'cloud-sun',
    subtitle: 'Towering multi-layer cumulus decks with crisp coastal visibility',
    cloudDensityMult: 1.0,
    cloudDarken: 0.0,
    fogMultiplier: 1.0,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    petalIntensity: 0.0,
    windStrength: 1.0,
    turbulenceBoost: 0.04,
    sunDim: 1.0,
  },
  clear: {
    id: 'clear',
    name: 'CAVOK Unlimited',
    icon: 'sun',
    subtitle: 'Maximum 45 km tactical visibility with high-altitude scattered clouds',
    cloudDensityMult: 0.54,
    cloudDarken: 0.0,
    fogMultiplier: 0.58,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    petalIntensity: 0.0,
    windStrength: 0.7,
    turbulenceBoost: 0.0,
    sunDim: 1.08,
  },
  golden_breeze: {
    id: 'golden_breeze',
    name: 'Mediterranean Trade',
    icon: 'wind',
    subtitle: 'Warm dry coastal breeze with light golden haze & thermal lift',
    cloudDensityMult: 0.78,
    cloudDarken: 0.0,
    fogMultiplier: 0.85,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    petalIntensity: 0.7,
    windStrength: 1.3,
    turbulenceBoost: 0.1,
    sunDim: 1.04,
  },
  misty_valley: {
    id: 'misty_valley',
    name: 'Marine Layer Mist',
    icon: 'mist',
    subtitle: 'Low marine stratus and valley mist hugging island ridges',
    cloudDensityMult: 1.16,
    cloudDarken: 0.14,
    fogMultiplier: 1.7,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    petalIntensity: 0.0,
    windStrength: 0.9,
    turbulenceBoost: 0.08,
    sunDim: 0.9,
  },
  arctic_squall: {
    id: 'arctic_squall',
    name: 'Nordic Snow Squall',
    icon: 'mist',
    subtitle: 'Sub-arctic snow flurries, cold dense air & crisp fjord cloud banks',
    cloudDensityMult: 1.18,
    cloudDarken: 0.22,
    fogMultiplier: 1.55,
    rainIntensity: 0.0,
    snowIntensity: 1.0,
    petalIntensity: 0.0,
    windStrength: 1.65,
    turbulenceBoost: 0.28,
    sunDim: 0.82,
  },
  desert_thermal: {
    id: 'desert_thermal',
    name: 'Desert Sirocco',
    icon: 'sun',
    subtitle: 'Arid amber dust shimmer, high-altitude cirrus & canyon crosswinds',
    cloudDensityMult: 0.45,
    cloudDarken: 0.04,
    fogMultiplier: 1.35,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    petalIntensity: 0.35,
    windStrength: 1.55,
    turbulenceBoost: 0.24,
    sunDim: 1.02,
  },
  rain_shower: {
    id: 'rain_shower',
    name: 'Monsoon Rain',
    icon: 'rain',
    subtitle: 'Driving rain streaks, dark storm-bellied clouds & brisk crosswinds',
    cloudDensityMult: 1.28,
    cloudDarken: 0.36,
    fogMultiplier: 1.9,
    rainIntensity: 0.85,
    snowIntensity: 0.0,
    lightningFrequency: 0.0,
    petalIntensity: 0.0,
    windStrength: 1.75,
    turbulenceBoost: 0.35,
    sunDim: 0.66,
  },
  thunderstorm: {
    id: 'thunderstorm',
    name: 'Supercell Thunderstorm',
    icon: 'rain',
    subtitle: 'Towering cumulonimbus anvils, forked lightning flashes, thunder & heavy shear',
    cloudDensityMult: 1.48,
    cloudDarken: 0.56,
    fogMultiplier: 2.35,
    rainIntensity: 1.0,
    snowIntensity: 0.0,
    lightningFrequency: 1.0,
    petalIntensity: 0.0,
    windStrength: 2.35,
    turbulenceBoost: 0.65,
    sunDim: 0.46,
  },
  overcast: {
    id: 'overcast',
    name: 'Overcast Stratus',
    icon: 'cloud',
    subtitle: 'Unbroken grey stratus deck, flat light and steady breeze',
    cloudDensityMult: 1.35,
    cloudDarken: 0.42,
    fogMultiplier: 1.6,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    lightningFrequency: 0.0,
    petalIntensity: 0.0,
    windStrength: 1.1,
    turbulenceBoost: 0.18,
    sunDim: 0.72,
  },
};

export const WEATHER_ORDER: WeatherPresetId[] = [
  'ghibli_cumulus',
  'clear',
  'overcast',
  'golden_breeze',
  'misty_valley',
  'arctic_squall',
  'desert_thermal',
  'rain_shower',
  'thunderstorm',
];

const BIOME_FOG_TINTS: Record<BiomeId, THREE.Color> = {
  tropical_bengal: new THREE.Color('#92ccf6'),
  volcanic_fuji: new THREE.Color('#a4c5f4'),
  arctic_fjord: new THREE.Color('#bdd8f2'),
  mediterranean: new THREE.Color('#9bd3f7'),
  arid_redrock: new THREE.Color('#e2be96'),
  pacific_emerald: new THREE.Color('#7fb9e0'),
  open_ocean: new THREE.Color('#8bc4f2'),
};

const SOLAR_KEYFRAMES: Array<{ hour: number; preset: AtmospherePresetId }> = [
  { hour: 0.0, preset: 'midnight' },
  { hour: 4.5, preset: 'midnight' },
  { hour: 5.8, preset: 'blue_hour' },
  { hour: 7.5, preset: 'morning' },
  { hour: 11.0, preset: 'afternoon_moon' },
  { hour: 15.2, preset: 'afternoon_moon' },
  { hour: 16.9, preset: 'golden_hour' },
  { hour: 18.2, preset: 'sunset' },
  { hour: 19.4, preset: 'blue_hour' },
  { hour: 21.2, preset: 'midnight' },
  { hour: 24.0, preset: 'midnight' },
];

export function getCurrentLocalHour(): number {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}

export function formatHourClock(hourFloat: number): string {
  const hNorm = ((hourFloat % 24) + 24) % 24;
  const h = Math.floor(hNorm);
  const m = Math.floor((hNorm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getPhaseNameForHour(hourFloat: number): string {
  const h = ((hourFloat % 24) + 24) % 24;
  if (h >= 5.2 && h < 7.0) return 'Dawn';
  if (h >= 7.0 && h < 11.2) return 'Morning';
  if (h >= 11.2 && h < 15.8) return 'Afternoon';
  if (h >= 15.8 && h < 17.6) return 'Golden Hour';
  if (h >= 17.6 && h < 19.0) return 'Sunset';
  if (h >= 19.0 && h < 20.6) return 'Twilight';
  return 'Night';
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function cloneAndLerpAtmosphere(
  a: AtmospherePreset,
  b: AtmospherePreset,
  t: number
): AtmospherePreset {
  const s = t * t * (3 - 2 * t);
  return {
    id: s < 0.5 ? a.id : b.id,
    name: s < 0.5 ? a.name : b.name,
    subtitle: s < 0.5 ? a.subtitle : b.subtitle,
    sunElevationDeg: lerpNum(a.sunElevationDeg, b.sunElevationDeg, s),
    sunAzimuthDeg: lerpNum(a.sunAzimuthDeg, b.sunAzimuthDeg, s),
    moonElevationDeg: lerpNum(a.moonElevationDeg, b.moonElevationDeg, s),
    moonAzimuthDeg: lerpNum(a.moonAzimuthDeg, b.moonAzimuthDeg, s),
    moonVisibility: lerpNum(a.moonVisibility, b.moonVisibility, s),
    starVisibility: lerpNum(a.starVisibility, b.starVisibility, s),
    skyZenith: a.skyZenith.clone().lerp(b.skyZenith, s),
    skyUpper: a.skyUpper.clone().lerp(b.skyUpper, s),
    skyHorizon: a.skyHorizon.clone().lerp(b.skyHorizon, s),
    skyGroundBounce: a.skyGroundBounce.clone().lerp(b.skyGroundBounce, s),
    sunColor: a.sunColor.clone().lerp(b.sunColor, s),
    sunIntensity: lerpNum(a.sunIntensity, b.sunIntensity, s),
    hemiSkyColor: a.hemiSkyColor.clone().lerp(b.hemiSkyColor, s),
    hemiGroundColor: a.hemiGroundColor.clone().lerp(b.hemiGroundColor, s),
    hemiIntensity: lerpNum(a.hemiIntensity, b.hemiIntensity, s),
    cloudBrightColor: a.cloudBrightColor.clone().lerp(b.cloudBrightColor, s),
    cloudMidColor: a.cloudMidColor.clone().lerp(b.cloudMidColor, s),
    cloudShadowColor: a.cloudShadowColor.clone().lerp(b.cloudShadowColor, s),
    cloudRimColor: a.cloudRimColor.clone().lerp(b.cloudRimColor, s),
    fogColor: a.fogColor.clone().lerp(b.fogColor, s),
    fogDensity: lerpNum(a.fogDensity, b.fogDensity, s),
    exposure: lerpNum(a.exposure, b.exposure, s),
    nightLights: lerpNum(a.nightLights, b.nightLights, s),
  };
}

export function computeAtmosphereForHour(hourFloat: number): AtmospherePreset {
  const h = ((hourFloat % 24) + 24) % 24;
  for (let i = 0; i < SOLAR_KEYFRAMES.length - 1; i++) {
    const k0 = SOLAR_KEYFRAMES[i];
    const k1 = SOLAR_KEYFRAMES[i + 1];
    if (h >= k0.hour && h <= k1.hour) {
      const span = Math.max(0.001, k1.hour - k0.hour);
      const t = (h - k0.hour) / span;
      return cloneAndLerpAtmosphere(
        ATMOSPHERE_PRESETS[k0.preset],
        ATMOSPHERE_PRESETS[k1.preset],
        t
      );
    }
  }
  return cloneAndLerpAtmosphere(
    ATMOSPHERE_PRESETS.afternoon_moon,
    ATMOSPHERE_PRESETS.afternoon_moon,
    0
  );
}

const STORM_SLATE = new THREE.Color('#475c78');
const STORM_CLOUD_DARK = new THREE.Color('#2c3d57');

export function applyWeatherToAtmosphere(
  base: AtmospherePreset,
  weather: WeatherConfig,
  biome: BiomeId = 'tropical_bengal'
): AtmospherePreset {
  const d = weather.cloudDarken;
  const biomeTint = BIOME_FOG_TINTS[biome] || BIOME_FOG_TINTS.open_ocean;
  const biomeInfluence = base.nightLights > 0.6 ? 0.08 : 0.24;

  return {
    ...base,
    skyZenith: base.skyZenith.clone().lerp(STORM_SLATE, d * 0.55),
    skyUpper: base.skyUpper.clone().lerp(STORM_SLATE, d * 0.62),
    skyHorizon: base.skyHorizon
      .clone()
      .lerp(biomeTint, biomeInfluence)
      .lerp(STORM_SLATE, d * 0.45),
    skyGroundBounce: base.skyGroundBounce.clone(),
    sunColor: base.sunColor.clone(),
    sunIntensity: base.sunIntensity * weather.sunDim,
    hemiSkyColor: base.hemiSkyColor.clone().lerp(STORM_SLATE, d * 0.4),
    hemiGroundColor: base.hemiGroundColor.clone(),
    hemiIntensity: base.hemiIntensity * (0.9 + 0.1 * weather.sunDim),
    cloudBrightColor: base.cloudBrightColor.clone().lerp(new THREE.Color('#cad6e5'), d * 0.72),
    cloudMidColor: base.cloudMidColor.clone().lerp(STORM_SLATE, d * 0.68),
    cloudShadowColor: base.cloudShadowColor.clone().lerp(STORM_CLOUD_DARK, d * 0.75),
    cloudRimColor: base.cloudRimColor.clone().lerp(new THREE.Color('#d8e4f2'), d * 0.5),
    fogColor: base.fogColor
      .clone()
      .lerp(biomeTint, biomeInfluence * 1.15)
      .lerp(STORM_SLATE, d * 0.52),
    fogDensity: base.fogDensity * weather.fogMultiplier,
    exposure: base.exposure * (1.0 - d * 0.06),
  };
}

export const GRAPHICS_PRESETS: Record<ResolvedGraphicsPresetId, GraphicsConfig> = {
  ultra_low: {
    id: 'ultra_low',
    label: 'Ultra Low · Battery & Entry Mobile',
    maxDpr: 1.0,
    adaptiveResolution: true,
    hdrBloom: false,
    msaaSamples: 0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    cloudClusterCount: 32,
    cloudLobesPerCluster: 8,
    skyRaymarchSteps: 6,
    islandMeshSegments: 80,
    drawDistance: 22000,
    treeCount: 900,
    buildingCount: 90,
    mistParticles: 24,
  },
  low: {
    id: 'low',
    label: 'Low · High-FPS Mobile Tactical',
    maxDpr: 1.45,
    adaptiveResolution: true,
    hdrBloom: true,
    msaaSamples: 2,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    cloudClusterCount: 74,
    cloudLobesPerCluster: 17,
    skyRaymarchSteps: 10,
    islandMeshSegments: 128,
    drawDistance: 33000,
    treeCount: 3800,
    buildingCount: 230,
    mistParticles: 64,
  },
  medium: {
    id: 'medium',
    label: 'Medium · Balanced HDR + Shadows',
    maxDpr: 1.55,
    adaptiveResolution: true,
    hdrBloom: true,
    msaaSamples: 2,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    cloudClusterCount: 98,
    cloudLobesPerCluster: 20,
    skyRaymarchSteps: 14,
    islandMeshSegments: 168,
    drawDistance: 39000,
    treeCount: 6000,
    buildingCount: 330,
    mistParticles: 88,
  },
  high: {
    id: 'high',
    label: 'High · HDR Multi-Island',
    maxDpr: 1.75,
    adaptiveResolution: true,
    hdrBloom: true,
    msaaSamples: 4,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    cloudClusterCount: 104,
    cloudLobesPerCluster: 20,
    skyRaymarchSteps: 16,
    islandMeshSegments: 192,
    drawDistance: 40000,
    treeCount: 6600,
    buildingCount: 340,
    mistParticles: 96,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra · Maximum HDR Fidelity',
    maxDpr: 2.0,
    adaptiveResolution: true,
    hdrBloom: true,
    msaaSamples: 4,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    cloudClusterCount: 132,
    cloudLobesPerCluster: 24,
    skyRaymarchSteps: 20,
    islandMeshSegments: 224,
    drawDistance: 46000,
    treeCount: 9200,
    buildingCount: 440,
    mistParticles: 128,
  },
};

export function detectRecommendedGraphicsPreset(): ResolvedGraphicsPresetId {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  if (isMobile) {
    if (cores <= 4 && mem <= 3) return 'ultra_low';
    // v4.1: most modern phones can hold Medium with adaptive resolution;
    // defaulting to Low made the world look empty on the user's device.
    if (cores >= 6 || mem >= 4) return 'medium';
    return 'low';
  }
  if (cores >= 8 && mem >= 8) return 'high';
  return 'medium';
}

export function resolveGraphicsPreset(id: GraphicsPresetId): ResolvedGraphicsPresetId {
  if (id === 'auto') return detectRecommendedGraphicsPreset();
  return id;
}
