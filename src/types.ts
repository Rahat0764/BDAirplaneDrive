import * as THREE from 'three';

export type AtmospherePresetId =
  | 'afternoon_moon'
  | 'morning'
  | 'golden_hour'
  | 'sunset'
  | 'blue_hour'
  | 'midnight';

export type WeatherPresetId =
  | 'clear'
  | 'ghibli_cumulus'
  | 'overcast'
  | 'misty_valley'
  | 'rain_shower'
  | 'thunderstorm'
  | 'golden_breeze'
  | 'arctic_squall'
  | 'desert_thermal';

export interface WeatherConfig {
  id: WeatherPresetId;
  name: string;
  icon: string;
  subtitle: string;
  cloudDensityMult: number;
  cloudDarken: number;
  fogMultiplier: number;
  rainIntensity: number;
  snowIntensity?: number;
  lightningFrequency?: number;
  petalIntensity: number;
  windStrength: number;
  windDirectionDeg?: number;
  turbulenceBoost: number;
  sunDim: number;
}

export type IslandId = 'vgcb' | 'rjfj' | 'enlk' | 'lgsr' | 'oysq' | 'phli' | 'cvn78';

export type BiomeId =
  | 'tropical_bengal'
  | 'volcanic_fuji'
  | 'arctic_fjord'
  | 'mediterranean'
  | 'arid_redrock'
  | 'pacific_emerald'
  | 'open_ocean';

export interface IslandAirbase {
  id: IslandId;
  icao: string;
  name: string;
  regionLabel: string;
  country: string;
  realCoordsLabel: string;
  baseLat?: number;
  baseLon?: number;
  biome: BiomeId;
  regionalWeather: WeatherPresetId;
  centerX: number;
  centerZ: number;
  islandRadius: number;
  demIndex: number;
  runwayCenter: THREE.Vector3;
  runwayHeadingDeg: number;
  runwayLength: number;
  runwayWidth: number;
  elevation: number;
  isCarrier?: boolean;
}

export type GraphicsPresetId = 'auto' | 'ultra_low' | 'low' | 'medium' | 'high' | 'ultra';
export type ResolvedGraphicsPresetId = 'ultra_low' | 'low' | 'medium' | 'high' | 'ultra';
export type FpsLimitOption = 0 | 30 | 45 | 60 | 90 | 120; // 0 = unlocked

export type FlightModeId = 'arcade' | 'assisted' | 'realistic';

export type GameplayModeId =
  | 'free_flight'
  | 'missions'
  | 'combat_patrol'
  | 'scenic_journey'
  | 'landing_challenge';

export type CameraModeId =
  | 'chase'
  | 'cockpit'
  | 'wing'
  | 'flyby'
  | 'tower'
  | 'cinematic'
  | 'freelook';

export type HudModeId = 'tactical' | 'standard' | 'minimal' | 'immersive';

export type AircraftCategory = 'fighter' | 'commercial' | 'prop';

export type AircraftVariantId =
  | 'raptor'
  | 'viper'
  | 'felon'
  | 'airliner'
  | 'bizjet'
  | 'cloudrunner'
  | 'skyhawk';

export type LiveryId = 'standard' | 'bengal' | 'stealth' | 'arctic';

export interface AutopilotState {
  enabled: boolean;
  altitudeHold: boolean;
  targetAltitudeM: number;
  headingHold: boolean;
  targetHeadingDeg: number;
  navToWaypoint: boolean;
  speedHold: boolean;
  targetSpeedKts: number;
}

export interface AircraftSpec {
  id: AircraftVariantId;
  category: AircraftCategory;
  name: string;
  roleTag: string;
  subtitle: string;
  description: string;
  isFighter: boolean;
  isJet: boolean;
  hasAfterburner: boolean;
  engineCount: 1 | 2;
  missileCapacity: number;
  hasCannon: boolean;
  fuelCapacityKg: number;
  fuelBurnRateKgPerSec: number;
  cruiseSpeedKts: number;
  maxSpeedKts: number;
  afterburnerMaxKts: number;
  stallSpeedKts: number;
  rollRate: number;
  pitchRate: number;
  yawRate: number;
  maxG: number;
  liftFactor: number;
  wingSpan: number;
  /** Real-metric aerodynamic/propulsion data (SI units). */
  massKg: number;
  wingAreaM2: number;
  enginePowerW: number;
  propEfficiency: number;
  maxStaticThrustN: number;
  afterburnerThrustN: number;
  cd0: number;
  oswaldEfficiency: number;
  cl0: number;
  clAlphaPerRad: number;
  clMax: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}

export interface AtmospherePreset {
  id: AtmospherePresetId;
  name: string;
  subtitle: string;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  moonElevationDeg: number;
  moonAzimuthDeg: number;
  moonVisibility: number;
  starVisibility: number;
  skyZenith: THREE.Color;
  skyUpper: THREE.Color;
  skyHorizon: THREE.Color;
  skyGroundBounce: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  cloudBrightColor: THREE.Color;
  cloudMidColor: THREE.Color;
  cloudShadowColor: THREE.Color;
  cloudRimColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  exposure: number;
  nightLights: number;
}

export interface GraphicsConfig {
  id: ResolvedGraphicsPresetId;
  label: string;
  maxDpr: number;
  adaptiveResolution: boolean;
  hdrBloom: boolean;
  msaaSamples: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  cloudClusterCount: number;
  cloudLobesPerCluster: number;
  skyRaymarchSteps: number;
  islandMeshSegments: number;
  drawDistance: number;
  treeCount: number;
  buildingCount: number;
  mistParticles: number;
}

export interface FlightAssistOptions {
  flightMode: FlightModeId;
  altitudeAssist: boolean;
  autoTrim: boolean;
  coordinatedTurnAssist: boolean;
  collisionDamage: boolean;
  stallSimulation: boolean;
  regionalWeatherAuto: boolean;
  cameraShakeScale: number;
}

export interface ControllerMapping {
  pitchAxis: number;
  rollAxis: number;
  yawAxis: number;
  throttleUpBtn: number;
  throttleDownBtn: number;
  fireMissileBtn: number;
  fireCannonBtn: number;
  flareBtn: number;
  afterburnerBtn: number;
  cameraBtn: number;
  weatherBtn: number;
  timeBtn: number;
  gearBtn: number;
  airbrakeBtn: number;
  resetBtn: number;
  pauseBtn: number;
  hudBtn: number;
  zoomBtn: number;
}

export interface ControllerSettings {
  deadzone: number;
  sensitivity: number;
  pitchSensitivity?: number;
  rollSensitivity?: number;
  yawSensitivity?: number;
  invertPitch: boolean;
  invertRoll?: boolean;
  gyroEnabled?: boolean;
  touchLayoutScale?: number;
  vibrationEnabled: boolean;
  axisCenterOffsets: [number, number, number, number];
  mapping: ControllerMapping;
}

export interface AudioSettings {
  masterEnabled: boolean;
  masterVolume?: number;
  engineVolume: number;
  combatVolume: number;
  cockpitAlertsVolume?: number;
  ambientVolume: number;
  musicVolume: number;
  musicMuted: boolean;
}

export interface MenuNavActions {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  prevTab: boolean;
  nextTab: boolean;
}

export interface ControlInputs {
  pitch: number;
  roll: number;
  yaw: number;
  throttleDelta: number;
  throttleDirect: number | null;
  afterburner: boolean;
  airbrake: boolean;
  fireMissile: boolean;
  fireCannon: boolean;
  deployFlare: boolean;
  barrelRollDir: number;
  cycleFlaps?: boolean;
  toggleParkingBrake?: boolean;
  toggleAutopilot?: boolean;
  trimDelta?: number;
  toggleDiagnostics?: boolean;
  toggleGear: boolean;
  switchCamera: boolean;
  cycleWeather: boolean;
  cycleTime: boolean;
  cycleAircraft: boolean;
  toggleZoom: boolean;
  toggleMap: boolean;
  resetAircraft: boolean;
  togglePause: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  activeSource: 'keyboard' | 'gamepad' | 'touch' | 'gyro';
  menuNav: MenuNavActions;
}

export interface HapticFeedbackEvents {
  touchdownIntensity: number;
  scrapeIntensity: number;
  groundRollSpeedNorm: number;
  weaponFirePulse: number;
  explosionPulse: number;
}

export interface FlightTelemetry {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  velocity: THREE.Vector3;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  airspeedMs: number;
  airspeedKts: number;
  trueAirspeedKts: number;
  groundSpeedKts: number;
  mach: number;
  altitudeM: number;
  altitudeFt: number;
  aglM: number;
  verticalSpeedFpm: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  aoaDeg: number;
  sideslipDeg: number;
  climbAngleDeg: number;
  flightPathDir: THREE.Vector3;
  latitudeDeg: number;
  longitudeDeg: number;
  throttle: number;
  afterburnerActive: boolean;
  afterburnerAmount: number;
  rpmNormalized: number;
  fuelPercent: number;
  engineFailed: boolean;
  gearDown: boolean;
  gearDeployAnim: number;
  gearDamaged: boolean;
  flapStage: 0 | 1 | 2; // 0 = UP, 1 = 15 deg, 2 = 35 deg
  flapAnim: number;
  parkingBrake: boolean;
  elevatorTrim: number; // -1..1
  autopilot: AutopilotState;
  airbrakeActive: boolean;
  airbrakeAnim: number;
  onGround: boolean;
  surfaceType: 'air' | 'runway' | 'carrier' | 'highway' | 'terrain' | 'water';
  stalling: boolean;
  overspeed: boolean;
  pullUpWarning: boolean;
  crashed: boolean;
  hullIntegrity: number;
  cloudDensity: number;
  waterSkimIntensity: number;
  tireSmokeIntensity: number;
  gForce: number;
  aileronInput: number;
  elevatorInput: number;
  rudderInput: number;
  gearCompression: number;
  nearestAirbaseId: IslandId;
  nearestAirbaseIcao: string;
  nearestAirbaseName: string;
  nearestAirbaseDistM: number;
  activeBiome: BiomeId;
  sonicBoomJustTriggered: boolean;
  /** Diagnostic force magnitudes (N) */
  liftForceN: number;
  dragForceN: number;
  thrustForceN: number;
  haptics: HapticFeedbackEvents;
}

export type CombatTargetKind = 'fighter' | 'drone' | 'sam' | 'radar' | 'warship';

export interface CombatTargetContact {
  id: number;
  callsign: string;
  kind: CombatTargetKind;
  isFriendly?: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  distanceM: number;
  inForwardCone: boolean;
  isLocked: boolean;
  isTracking: boolean;
}

export interface CombatHudSnapshot {
  missilesRemaining: number;
  missilesMax: number;
  missileReloadProgress: number;
  flaresRemaining: number;
  cannonHeat: number;
  cannonFiring: boolean;
  lockState: 'NONE' | 'TRACKING' | 'LOCKED';
  lockProgress: number;
  lockedTargetId: number | null;
  lockedCallsign: string;
  lockedDistanceM: number;
  incomingMissileWarning: boolean;
  incomingMissileDistM: number;
  killsTotal: number;
  missionKills: number;
  lastKillCallsign: string | null;
  lastKillTimer: number;
  contacts: CombatTargetContact[];
}

export interface PilotProfileStats {
  totalFlightSeconds: number;
  totalDistanceKm: number;
  successfulLandings: number;
  airportsVisited: IslandId[];
  missionsCompleted: string[];
  bestMissionScores: Record<string, number>;
  maxAltitudeFt: number;
  maxSpeedKts: number;
  totalAerialTargetsDestroyed: number;
  achievements: string[];
}

export interface DiagnosticsSnapshot {
  fps: number;
  low1PctFps: number;
  frameTimeMs: number;
  physicsTimeMs: number;
  drawCalls: number;
  triangles: number;
  activeIslandChunks: number;
  backendLabel: string;
  qualityLabel: string;
  dpr: number;
  jsHeapMb: number | null;
}
