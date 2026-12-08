import {
  AircraftVariantId,
  AudioSettings,
  CameraModeId,
  FlightAssistOptions,
  FpsLimitOption,
  GraphicsPresetId,
  HudModeId,
  IslandId,
  LiveryId,
  PilotProfileStats,
  WeatherPresetId,
} from '../types';

const SETTINGS_KEY = 'dream_flight_settings_v4';
const PROFILE_KEY = 'dream_flight_profile_v4';
const SAVED_FLIGHT_KEY = 'dream_flight_saved_state_v4';

export interface PersistedSettings {
  assists?: FlightAssistOptions;
  graphics?: GraphicsPresetId;
  fpsLimit?: FpsLimitOption;
  aircraft?: AircraftVariantId;
  livery?: LiveryId;
  weather?: WeatherPresetId;
  autoDayNight?: boolean;
  manualHour?: number;
  hudMode?: HudModeId;
  audio?: AudioSettings;
  cameraMode?: CameraModeId;
  departureBase?: IslandId;
  destinationBase?: IslandId;
}

export interface SavedFlightSnapshot {
  savedAtIso: string;
  aircraft: AircraftVariantId;
  livery: LiveryId;
  position: [number, number, number];
  headingDeg: number;
  pitchDeg: number;
  airspeedKts: number;
  throttle: number;
  gearDown: boolean;
  onGround: boolean;
  fuelPercent: number;
  weather: WeatherPresetId;
  hour: number;
}

export const DEFAULT_PILOT_STATS: PilotProfileStats = {
  totalFlightSeconds: 0,
  totalDistanceKm: 0,
  successfulLandings: 0,
  airportsVisited: ['vgcb'],
  missionsCompleted: [],
  bestMissionScores: {},
  maxAltitudeFt: 0,
  maxSpeedKts: 0,
  totalAerialTargetsDestroyed: 0,
  achievements: [],
};

export function loadSavedSettings(): PersistedSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedSettings;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveSettings(s: PersistedSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Respect storage quota safely
  }
}

export function clearSavedSettings(): void {
  try {
    localStorage.removeItem(SETTINGS_KEY);
  } catch {
    // Ignore
  }
}

export function loadPilotProfile(): PilotProfileStats {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PILOT_STATS, airportsVisited: ['vgcb'], achievements: [] };
    const p = JSON.parse(raw) as Partial<PilotProfileStats>;
    return {
      ...DEFAULT_PILOT_STATS,
      ...p,
      airportsVisited: Array.isArray(p.airportsVisited) ? p.airportsVisited : ['vgcb'],
      missionsCompleted: Array.isArray(p.missionsCompleted) ? p.missionsCompleted : [],
      bestMissionScores: p.bestMissionScores && typeof p.bestMissionScores === 'object' ? p.bestMissionScores : {},
      achievements: Array.isArray(p.achievements) ? p.achievements : [],
    };
  } catch {
    return { ...DEFAULT_PILOT_STATS, airportsVisited: ['vgcb'], achievements: [] };
  }
}

export function savePilotProfile(stats: PilotProfileStats): void {
  try {
    // Evaluate milestone achievements automatically
    const ach = new Set(stats.achievements);
    if (stats.maxSpeedKts >= 660) ach.add('Mach Buster (Supersonic)');
    if (stats.maxAltitudeFt >= 25000) ach.add('Stratosphere Climber (25,000+ FT)');
    if (stats.successfulLandings >= 5) ach.add('Precision Aviator (5+ Landings)');
    if (stats.airportsVisited.length >= 5) ach.add('Archipelago Explorer (5+ Bases)');
    if (stats.airportsVisited.includes('cvn78')) ach.add('Naval Tailhook (DFC-01 Trap)');
    if (stats.totalAerialTargetsDestroyed >= 5) ach.add('Top Gun Ace (5+ Bogeys Splashed)');
    if (stats.missionsCompleted.length >= 6) ach.add('Squadron Commander (6+ Ops)');
    stats.achievements = Array.from(ach);

    localStorage.setItem(PROFILE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore
  }
}

export function saveFlightState(snap: SavedFlightSnapshot): void {
  try {
    localStorage.setItem(SAVED_FLIGHT_KEY, JSON.stringify(snap));
  } catch {
    // Ignore
  }
}

export function loadSavedFlightState(): SavedFlightSnapshot | null {
  try {
    const raw = localStorage.getItem(SAVED_FLIGHT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as SavedFlightSnapshot;
    if (!p || !Array.isArray(p.position) || p.position.length !== 3) return null;
    return p;
  } catch {
    return null;
  }
}
