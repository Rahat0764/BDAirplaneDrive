import * as THREE from 'three';
import { CombatSystem } from '../combat/CombatSystem';
import { FlightPhysics, SpawnPreset } from '../flight/FlightPhysics';
import {
  AircraftVariantId,
  CombatHudSnapshot,
  FlightTelemetry,
  GameplayModeId,
  IslandId,
  WeatherPresetId,
} from '../types';
import { ISLAND_AIRBASES, TerrainSystem } from '../world/TerrainSystem';

export type MissionCategory = 'training' | 'civil' | 'special' | 'combat';

const SURVIVAL_BEST_KEY = 'dream_flight_survival_best_v1';
/** Fictional carrier designation shown to the player in banners/HUD. The
 * world registry still carries its own ICAO code; navTargetIcao is mapped to
 * this display code for carrier destinations (see setSelectedDestination). */
const CARRIER_DISPLAY_CODE = 'DFC-01';

export interface MissionDef {
  id: string;
  category: MissionCategory;
  difficulty: 'Cadet' | 'Veteran' | 'Ace';
  title: string;
  briefing: string;
  objective: string;
  recommendedAircraft: AircraftVariantId;
  weather: WeatherPresetId;
  departureBase: IslandId;
  destinationBase?: IslandId;
  airborneStart?: boolean;
  kind:
    | 'takeoff'
    | 'landing'
    | 'stall_recovery'
    | 'ferry_land'
    | 'engine_out_glide'
    | 'rescue_skim'
    | 'mach_sprint'
    | 'combat_kills'
    | 'combat_then_carrier'
    | 'survival_waves';
  targetKills?: number;
  combatScenario?: 'air_intercept' | 'canyon_sead' | 'ace_furball';
  timeLimitSec?: number;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'tr_takeoff',
    category: 'training',
    difficulty: 'Cadet',
    title: "Primary Takeoff · Cox's Bazar",
    briefing:
      "Line up on Runway 36 at Cox's Bazar Air Force Base (VGCB). Advance throttle smoothly, rotate above 125 kts, retract landing gear, and climb above 1,800 ft.",
    objective: 'Take off from VGCB Runway 36, retract gear & climb above 1,800 ft',
    recommendedAircraft: 'viper',
    weather: 'ghibli_cumulus',
    departureBase: 'vgcb',
    kind: 'takeoff',
  },
  {
    id: 'tr_landing',
    category: 'training',
    difficulty: 'Cadet',
    title: 'Precision Final Approach',
    briefing:
      'Established 2.8 km south of VGCB Runway 36. Deploy approach flaps, verify gear down, maintain 130–145 kts, and touch down softly (< 400 fpm).',
    objective: 'Touch down smoothly on VGCB Runway 36 (< 400 fpm) and slow below 35 kts',
    recommendedAircraft: 'viper',
    weather: 'clear',
    departureBase: 'vgcb',
    destinationBase: 'vgcb',
    airborneStart: true,
    kind: 'landing',
  },
  {
    id: 'tr_energy',
    category: 'training',
    difficulty: 'Veteran',
    title: 'High-Altitude Climb & Supersonic Run',
    briefing:
      'Engage afterburner thruster, climb through the multi-layer cumulus deck above 9,500 ft, and accelerate past Mach 1.05.',
    objective: 'Reach 9,500 ft altitude and break Mach 1.05',
    recommendedAircraft: 'raptor',
    weather: 'ghibli_cumulus',
    departureBase: 'vgcb',
    airborneStart: true,
    kind: 'stall_recovery',
  },
  {
    id: 'civ_fuji_charter',
    category: 'civil',
    difficulty: 'Veteran',
    title: 'Bengal–Fuji Commercial Charter',
    briefing:
      'Command a B787-9 Dreamliner passenger flight from Bangladesh (VGCB) across the northeast sea to Suruga Mount Fuji Airbase (RJFJ, Japan).',
    objective: 'Depart VGCB, navigate NE to Japan & land safely on RJFJ Runway 09',
    recommendedAircraft: 'airliner',
    weather: 'ghibli_cumulus',
    departureBase: 'vgcb',
    destinationBase: 'rjfj',
    kind: 'ferry_land',
  },
  {
    id: 'civ_aegean_vip',
    category: 'civil',
    difficulty: 'Cadet',
    title: 'Aegean Caldera VIP Executive Hop',
    briefing:
      'Fly the Citation XLS business jet across the western sea and execute a scenic coastal landing at Santorini/Crete Airbase (LGSR).',
    objective: 'Fly west across the sea and land on LGSR Runway 34 (Greece)',
    recommendedAircraft: 'bizjet',
    weather: 'golden_breeze',
    departureBase: 'vgcb',
    destinationBase: 'lgsr',
    airborneStart: true,
    kind: 'ferry_land',
  },
  {
    id: 'civ_nordic_squall',
    category: 'civil',
    difficulty: 'Ace',
    title: 'Arctic Fjord Snow-Squall Arrival',
    briefing:
      'Navigate north-northwest into Norwegian airspace during a sub-arctic snow squall and land at Lofoten Fjord Airbase (ENLK).',
    objective: 'Navigate into the Arctic Fjord sector and land at ENLK (Norway)',
    recommendedAircraft: 'cloudrunner',
    weather: 'arctic_squall',
    departureBase: 'vgcb',
    destinationBase: 'enlk',
    airborneStart: true,
    kind: 'ferry_land',
  },
  {
    id: 'spc_flameout',
    category: 'special',
    difficulty: 'Ace',
    title: 'Mayday: Dual-Engine Flameout Glide',
    briefing:
      'Both engines have flamed out at 5,800 ft! Manage your glide speed (~145 kts), lower gear on short final, and make an emergency dead-stick landing on VGCB Runway 36.',
    objective: 'Glide without engine thrust and land safely on VGCB Runway 36',
    recommendedAircraft: 'bizjet',
    weather: 'misty_valley',
    departureBase: 'vgcb',
    destinationBase: 'vgcb',
    airborneStart: true,
    kind: 'engine_out_glide',
  },
  {
    id: 'spc_rescue',
    category: 'special',
    difficulty: 'Veteran',
    title: 'Kauai Storm Search & Rescue',
    briefing:
      'A vessel is stranded off Kauai (PHLI) during a Pacific thunderstorm! Fly below 260 ft over the coastal distress beacon, then land at Lihue (PHLI).',
    objective: 'Low-pass the Kauai distress zone (< 260 ft AGL), then land at PHLI',
    recommendedAircraft: 'skyhawk',
    weather: 'thunderstorm',
    departureBase: 'phli',
    destinationBase: 'phli',
    airborneStart: true,
    kind: 'rescue_skim',
  },
  {
    id: 'spc_mach_race',
    category: 'special',
    difficulty: 'Ace',
    title: 'Supersonic Archipelago Mach Sprint',
    briefing:
      'Full afterburners! Blast past Sky Carrier DFC-01 and reach Mount Fuji Airspace (RJFJ) in under 95 seconds!',
    objective: 'Overfly DFC-01 and reach RJFJ airspace within 95 seconds',
    recommendedAircraft: 'felon',
    weather: 'clear',
    departureBase: 'vgcb',
    destinationBase: 'rjfj',
    airborneStart: true,
    kind: 'mach_sprint',
    timeLimitSec: 95,
  },
  {
    id: 'cmb_bengal_shield',
    category: 'combat',
    difficulty: 'Cadet',
    title: 'Operation Bengal Shield · Air Intercept',
    briefing:
      "Three hostile fighters and recon drones have entered Cox's Bazar coastal airspace. Lock on with Seeker missiles (F / MSL) or pulse cannon (Space / GUN) and splash all 3 bogeys!",
    objective: 'Intercept and destroy all 3 hostile aircraft off VGCB coast',
    recommendedAircraft: 'viper',
    weather: 'ghibli_cumulus',
    departureBase: 'vgcb',
    airborneStart: true,
    kind: 'combat_kills',
    targetKills: 3,
    combatScenario: 'air_intercept',
  },
  {
    id: 'cmb_red_canyon',
    category: 'combat',
    difficulty: 'Veteran',
    title: 'Operation Ember Mesa · Canyon Radar Strike',
    briefing:
      'Strike 4 hostile Radar & SAM installations fortified across Ember Mesa Island (OYSQ). Use lock-on missiles and terrain masking through the crimson canyons!',
    objective: 'Destroy all 4 Radar & SAM installations on Ember Mesa Island (OYSQ)',
    recommendedAircraft: 'raptor',
    weather: 'desert_thermal',
    departureBase: 'oysq',
    airborneStart: true,
    kind: 'combat_kills',
    targetKills: 4,
    combatScenario: 'canyon_sead',
  },
  {
    id: 'cmb_apex_sky',
    category: 'combat',
    difficulty: 'Ace',
    title: 'Operation Apex Sky · Ace Furball & Carrier Trap',
    briefing:
      'Engage 4 elite Crimson Ace interceptors over the central bay, pop flares (X) against incoming missiles, then execute an arrested carrier deck landing on Sky Carrier DFC-01!',
    objective: 'Splash all 4 Crimson Aces, then trap on Sky Carrier DFC-01',
    recommendedAircraft: 'raptor',
    weather: 'ghibli_cumulus',
    departureBase: 'cvn78',
    destinationBase: 'cvn78',
    airborneStart: true,
    kind: 'combat_then_carrier',
    targetKills: 4,
    combatScenario: 'ace_furball',
  },
  {
    id: 'survival_endless',
    category: 'combat',
    difficulty: 'Ace',
    title: 'Endless Sky Survival',
    briefing:
      'No finish line — just waves. Hostile fighters keep coming over the central bay, faster and more numerous every wave. Splash them with Seeker missiles (F / MSL) or pulse cannon (Space / GUN), watch your hull, and see how many waves you can survive.',
    objective: 'Survive escalating fighter waves — splash as many as you can',
    recommendedAircraft: 'raptor',
    weather: 'ghibli_cumulus',
    departureBase: 'vgcb',
    airborneStart: true,
    kind: 'survival_waves',
  },
];

export interface GameplayStatus {
  mode: GameplayModeId;
  bannerTitle: string | null;
  bannerSubtitle: string | null;
  navWaypointName: string;
  navWaypointIcao: string;
  navWaypointPos: THREE.Vector3 | null;
  navDistanceM: number;
  navBearingDeg: number;
  navEtaSec: number | null;
  landingSummary: string | null;
  missionId?: string;
  missionTitle?: string;
  missionObjective?: string;
  missionIndex?: number;
  missionTotal?: number;
  missionCompleted?: boolean;
  missionFailed?: boolean;
  missionScore?: number;
  missionTimerSec?: number;
  survivalWave?: number;
}

export const GAMEPLAY_MODE_INFO: Record<
  GameplayModeId,
  { title: string; subtitle: string }
> = {
  free_flight: {
    title: 'Free Flight & Archipelago',
    subtitle: 'Depart from any of the 6 islands or Sky Carrier DFC-01 and fly anywhere',
  },
  missions: {
    title: 'Campaign & Operations',
    subtitle: '13 missions: Flight Training, Airline Routes, Emergency Rescues, Fighter Combat & Endless Survival',
  },
  combat_patrol: {
    title: 'Fighter Air Superiority',
    subtitle: 'Immediate supersonic dogfight & missile patrol across island sectors',
  },
  scenic_journey: {
    title: 'Archipelago Tour',
    subtitle: 'Guided multi-island navigation route across all 6 country biomes',
  },
  landing_challenge: {
    title: 'Precision Approach & Carrier Trap',
    subtitle: 'Final approach landing evaluation on island runways or Sky Carrier DFC-01',
  },
};

export class GameplayManager {
  public readonly group = new THREE.Group();
  private mode: GameplayModeId = 'free_flight';

  private selectedDepartureId: IslandId = 'vgcb';
  private selectedDestinationId: IslandId = 'rjfj';
  private freeFlightAirborneStart = false;

  private activeMissionIdx = 0;
  private missionStage = 0;
  private missionDone = false;
  private missionFailed = false;
  private missionTimer = 0;
  private missionScore = 0;

  // Endless Survival run state
  private survivalWave = 0;
  private survivalWaveStartKills = 0;
  private survivalWaveSize = 0;
  /** CombatSystem reference captured in startMode (update() only receives the
   * HUD snapshot, so wave spawning goes through this). */
  private combatRef: CombatSystem | null = null;

  private navTargetPos: THREE.Vector3 | null = null;
  private navTargetLabel = 'RJFJ · Mount Fuji';
  private navTargetIcao = 'RJFJ';
  private scenicIslandCursor = 1;

  private navBeaconGroup = new THREE.Group();
  private bannerTitle: string | null = null;
  private bannerSubtitle: string | null = null;
  private bannerTimer = 0;

  private landingSummary: string | null = null;
  private prevOnGround = false;
  private lastAirborneVsFpm = 0;

  constructor(scene: THREE.Scene) {
    // Clean collimated 3D tactical waypoint marker ring (visible when approaching nav target)
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(45, 1.4, 10, 42),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    this.navBeaconGroup.add(ring);
    this.navBeaconGroup.visible = false;
    this.group.add(this.navBeaconGroup);
    scene.add(this.group);
  }

  public getMode(): GameplayModeId {
    return this.mode;
  }

  public getSelectedDeparture(): IslandId {
    return this.selectedDepartureId;
  }

  public setSelectedDeparture(id: IslandId): void {
    this.selectedDepartureId = id;
  }

  public getSelectedDestination(): IslandId {
    return this.selectedDestinationId;
  }

  public setSelectedDestination(id: IslandId, physics?: FlightPhysics): void {
    this.selectedDestinationId = id;
    const ab = ISLAND_AIRBASES.find((a) => a.id === id) || ISLAND_AIRBASES[1];
    this.navTargetPos = ab.runwayCenter.clone();
    this.navTargetLabel = `${ab.icao} · ${ab.name}`;
    this.navTargetIcao = ab.isCarrier ? CARRIER_DISPLAY_CODE : ab.icao;
    physics?.setNavTarget(this.navTargetPos);
  }

  /** Best Endless Survival run, persisted locally (separate from the pilot
   * profile so a corrupted profile never loses it). Returns null if no run
   * has been recorded yet. */
  public getSurvivalBest(): { wave: number; score: number } | null {
    try {
      const raw = localStorage.getItem(SURVIVAL_BEST_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw) as { wave?: number; score?: number };
      if (typeof p.wave !== 'number' || typeof p.score !== 'number') return null;
      return { wave: p.wave, score: p.score };
    } catch {
      return null;
    }
  }

  private recordSurvivalBest(): void {
    const best = this.getSurvivalBest();
    if (!best || this.missionScore > best.score) {
      try {
        localStorage.setItem(
          SURVIVAL_BEST_KEY,
          JSON.stringify({ wave: this.survivalWave, score: this.missionScore })
        );
      } catch {
        // Storage unavailable — best score simply isn't kept
      }
    }
  }

  public setFreeFlightAirborneStart(airborne: boolean): void {
    this.freeFlightAirborneStart = airborne;
  }

  public isFreeFlightAirborneStart(): boolean {
    return this.freeFlightAirborneStart;
  }

  public getActiveMissionIndex(): number {
    return this.activeMissionIdx;
  }

  public setActiveMissionIndex(idx: number): void {
    this.activeMissionIdx = Math.max(0, Math.min(MISSIONS.length - 1, idx));
  }

  public startMode(
    mode: GameplayModeId,
    physics: FlightPhysics,
    terrain: TerrainSystem,
    combat: CombatSystem,
    onApplyMissionPreset?: (aircraft: AircraftVariantId, weather: WeatherPresetId) => void,
    onChime?: () => void
  ): void {
    this.mode = mode;
    this.combatRef = combat;
    this.missionStage = 0;
    this.missionDone = false;
    this.missionFailed = false;
    this.missionTimer = 0;
    this.missionScore = 0;
    this.landingSummary = null;
    this.navBeaconGroup.visible = false;

    combat.spawnDefaultWorldTrafficAndPatrols();

    let spawn: SpawnPreset;

    if (mode === 'missions') {
      const m = MISSIONS[this.activeMissionIdx];
      onApplyMissionPreset?.(m.recommendedAircraft, m.weather);
      combat.syncAircraftLoadout(m.recommendedAircraft);

      if (m.combatScenario) {
        combat.spawnMissionScenario(m.combatScenario, (x, z) =>
          terrain.getTerrainHeight(x, z)
        );
      } else if (m.kind === 'survival_waves') {
        combat.resetMissionKills();
        this.survivalWave = 1;
        this.survivalWaveStartKills = 0;
        this.survivalWaveSize = 3;
        combat.spawnSurvivalWave(1);
      }

      const dep = terrain.getAirbaseById(m.departureBase);
      if (m.kind === 'engine_out_glide') {
        const rad = THREE.MathUtils.degToRad(dep.runwayHeadingDeg);
        const fx = Math.sin(rad);
        const fz = -Math.cos(rad);
        spawn = {
          position: new THREE.Vector3(
            dep.runwayCenter.x - fx * 6400,
            1780,
            dep.runwayCenter.z - fz * 6400
          ),
          headingDeg: dep.runwayHeadingDeg,
          pitchDeg: -3.0,
          airspeedKts: 185,
          throttle: 0,
          gearDown: false,
          onGround: false,
        };
      } else if (m.kind === 'landing') {
        spawn = terrain.getRunwaySpawnPoint(m.departureBase, true);
      } else if (m.airborneStart) {
        const rad = THREE.MathUtils.degToRad(dep.runwayHeadingDeg);
        spawn = {
          position: new THREE.Vector3(
            dep.runwayCenter.x + Math.sin(rad) * 400,
            dep.elevation + 640,
            dep.runwayCenter.z - Math.cos(rad) * 400
          ),
          headingDeg: dep.runwayHeadingDeg,
          pitchDeg: 1.8,
          airspeedKts: 290,
          throttle: 0.74,
          gearDown: false,
          onGround: false,
        };
      } else {
        spawn = terrain.getRunwaySpawnPoint(m.departureBase, false);
      }

      if (m.destinationBase) {
        this.setSelectedDestination(m.destinationBase, physics);
      } else if (m.kind === 'rescue_skim') {
        const phli = terrain.getAirbaseById('phli');
        this.navTargetPos = new THREE.Vector3(phli.centerX - 1800, 45, phli.centerZ - 2600);
        this.navTargetLabel = 'Distress Beacon · Pacific Vessel';
        this.navTargetIcao = 'SOS';
        this.navBeaconGroup.position.copy(this.navTargetPos);
        this.navBeaconGroup.visible = true;
        physics.setNavTarget(this.navTargetPos);
      } else {
        this.navTargetPos = null;
        physics.setNavTarget(null);
      }

      physics.spawn(spawn);
      if (m.kind === 'engine_out_glide') {
        physics.setEngineFailure(true);
      }
      this.prevOnGround = spawn.onGround;
      this.showBanner(`Mission ${this.activeMissionIdx + 1}: ${m.title}`, m.objective, 6.5);
    } else if (mode === 'combat_patrol') {
      combat.spawnMissionScenario('ace_furball', (x, z) => terrain.getTerrainHeight(x, z));
      const dep = terrain.getAirbaseById(this.selectedDepartureId);
      spawn = {
        position: new THREE.Vector3(dep.centerX, 950, dep.centerZ + 600),
        headingDeg: 35,
        pitchDeg: 2,
        airspeedKts: 380,
        throttle: 0.82,
        gearDown: false,
        onGround: false,
      };
      this.setSelectedDestination('cvn78', physics);
      physics.spawn(spawn);
      this.prevOnGround = false;
      this.showBanner(
        'Air Superiority Patrol',
        'Hostile interceptors active in Central Bay — lock on with Seeker missiles (F) or pulse cannon (Space)'
      );
    } else if (mode === 'landing_challenge') {
      spawn = terrain.getRunwaySpawnPoint(this.selectedDepartureId, true);
      this.setSelectedDestination(this.selectedDepartureId, physics);
      physics.spawn(spawn);
      this.prevOnGround = false;
      const ab = terrain.getAirbaseById(this.selectedDepartureId);
      this.showBanner(
        `Final Approach · ${ab.icao}`,
        ab.isCarrier
          ? 'Align with angled flight deck, ~135 kts, gear down & trap arrestor wire!'
          : 'Configure flaps & gear, hold ~130 kts, and flare smoothly over threshold'
      );
    } else if (mode === 'scenic_journey') {
      this.scenicIslandCursor = 1;
      const dep = terrain.getAirbaseById('vgcb');
      spawn = {
        position: new THREE.Vector3(dep.runwayCenter.x, 780, dep.runwayCenter.z),
        headingDeg: 45,
        pitchDeg: 1.5,
        airspeedKts: 340,
        throttle: 0.75,
        gearDown: false,
        onGround: false,
      };
      this.setSelectedDestination(ISLAND_AIRBASES[1].id, physics);
      physics.spawn(spawn);
      this.prevOnGround = false;
      this.showBanner(
        'Archipelago Grand Tour',
        `Leg 1: Fly to ${ISLAND_AIRBASES[1].name} (${ISLAND_AIRBASES[1].country})`
      );
    } else {
      // FREE FLIGHT (Configurable departure airport + ground/airborne start + nav destination!)
      if (this.freeFlightAirborneStart) {
        const dep = terrain.getAirbaseById(this.selectedDepartureId);
        spawn = {
          position: new THREE.Vector3(dep.runwayCenter.x, dep.elevation + 650, dep.runwayCenter.z + 300),
          headingDeg: dep.runwayHeadingDeg,
          pitchDeg: 1.8,
          airspeedKts: 310,
          throttle: 0.72,
          gearDown: false,
          onGround: false,
        };
      } else {
        spawn = terrain.getRunwaySpawnPoint(this.selectedDepartureId, false);
      }
      this.setSelectedDestination(this.selectedDestinationId, physics);
      physics.spawn(spawn);
      this.prevOnGround = spawn.onGround;
      const depAb = terrain.getAirbaseById(this.selectedDepartureId);
      const dstAb = terrain.getAirbaseById(this.selectedDestinationId);
      this.showBanner(
        `${depAb.icao} · ${depAb.name}`,
        spawn.onGround
          ? `Cleared for takeoff · Route set to ${dstAb.icao} (${dstAb.country})`
          : `Airborne over ${depAb.country} · Route set to ${dstAb.icao}`
      );
    }

    onChime?.();
  }

  public showBanner(title: string, subtitle: string, duration = 5.4): void {
    this.bannerTitle = title;
    this.bannerSubtitle = subtitle;
    this.bannerTimer = duration;
  }

  public update(
    dt: number,
    _elapsed: number,
    telemetry: FlightTelemetry,
    terrain: TerrainSystem,
    combatSnap: CombatHudSnapshot,
    onMilestone?: (missionCompletedId?: string, score?: number) => void
  ): GameplayStatus {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerTitle = null;
        this.bannerSubtitle = null;
      }
    }

    if (!telemetry.onGround) {
      this.lastAirborneVsFpm = telemetry.verticalSpeedFpm;
    }

    // Evaluate Runway / Carrier / Highway Touchdown Quality on ANY of the 6 Islands or Sky Carrier DFC-01!
    if (telemetry.onGround && !this.prevOnGround && !telemetry.crashed) {
      const sinkFpm = Math.round(Math.abs(this.lastAirborneVsFpm));
      const nearest = terrain.findNearestAirbase(telemetry.position.x, telemetry.position.z);
      if (telemetry.surfaceType === 'carrier') {
        this.landingSummary = `Carrier Arrested Trap · DFC-01 (-${sinkFpm} fpm)`;
        this.showBanner(
          '3-WIRE CARRIER TRAP · DFC-01!',
          `Touchdown sink rate: -${sinkFpm} fpm · Tailhook engaged`,
          6.0
        );
        onMilestone?.();
      } else if (telemetry.surfaceType === 'runway') {
        const rating =
          sinkFpm < 180
            ? `Greased Touchdown at ${nearest.airbase.icao}!`
            : sinkFpm < 380
              ? `Smooth Arrival at ${nearest.airbase.icao}!`
              : `Firm Touchdown at ${nearest.airbase.icao}`;
        this.landingSummary = `${rating} (-${sinkFpm} fpm)`;
        this.showBanner(
          rating,
          `${nearest.airbase.name} (${nearest.airbase.country}) · -${sinkFpm} fpm`,
          6.0
        );
        onMilestone?.();
      } else if (telemetry.surfaceType === 'highway') {
        this.showBanner(
          'Marine Drive Highway Touchdown',
          `Vertical rate: -${sinkFpm} fpm · Coastal asphalt clear`,
          5.0
        );
        onMilestone?.();
      }
    }

    // Scenic Archipelago Tour leg progression
    if (this.mode === 'scenic_journey' && this.navTargetPos) {
      const d = telemetry.position.distanceTo(this.navTargetPos);
      if (d < 1600) {
        this.scenicIslandCursor = (this.scenicIslandCursor + 1) % ISLAND_AIRBASES.length;
        const nextAb = ISLAND_AIRBASES[this.scenicIslandCursor];
        this.setSelectedDestination(nextAb.id);
        this.showBanner(
          `Sector Reached · Next: ${nextAb.icao}`,
          `Proceed to ${nextAb.name} (${nextAb.country})`,
          6.0
        );
        onMilestone?.();
      }
    }

    // Campaign Mission Evaluation
    let missionFields: Partial<GameplayStatus> = {};
    if (this.mode === 'missions') {
      const m = MISSIONS[this.activeMissionIdx];
      if (!this.missionDone && !this.missionFailed) {
        this.missionTimer += dt;

        if (telemetry.crashed) {
          this.missionFailed = true;
          if (m.kind === 'survival_waves') {
            this.missionScore =
              combatSnap.missionKills * 100 + (this.survivalWave - 1) * 250;
            this.recordSurvivalBest();
            this.showBanner(
              'Survival Run Over',
              `Wave ${this.survivalWave} · ${combatSnap.missionKills} splashed · Score ${this.missionScore}`,
              8
            );
          } else {
            this.showBanner('Mission Failed', 'Aircraft lost — press Reset or reopen Missions to retry', 7);
          }
        } else if (m.timeLimitSec && this.missionTimer > m.timeLimitSec) {
          this.missionFailed = true;
          this.showBanner('Mission Failed · Time Expired', 'Engage full afterburner and retry sprint', 7);
        } else {
          let complete = false;

          if (m.kind === 'survival_waves') {
            // Endless mode: live score + wave progression. Never "completes".
            this.missionScore =
              combatSnap.missionKills * 100 + (this.survivalWave - 1) * 250;
            const killsThisWave = combatSnap.missionKills - this.survivalWaveStartKills;
            if (killsThisWave >= this.survivalWaveSize) {
              this.survivalWave++;
              this.survivalWaveStartKills = combatSnap.missionKills;
              this.survivalWaveSize = Math.min(2 + this.survivalWave, 8);
              this.missionScore =
                combatSnap.missionKills * 100 + (this.survivalWave - 1) * 250;
              this.recordSurvivalBest();
              this.combatRef?.spawnSurvivalWave(this.survivalWave);
              this.showBanner(
                `Wave ${this.survivalWave} Inbound!`,
                `${this.survivalWaveSize} hostiles approaching — stay sharp`,
                5
              );
              onMilestone?.();
            }
          } else if (m.kind === 'takeoff') {
            complete = !telemetry.onGround && !telemetry.gearDown && telemetry.altitudeFt >= 1800;
          } else if (m.kind === 'landing') {
            complete =
              telemetry.onGround &&
              telemetry.surfaceType === 'runway' &&
              telemetry.nearestAirbaseId === (m.destinationBase ?? m.departureBase) &&
              telemetry.airspeedKts < 35 &&
              Math.abs(this.lastAirborneVsFpm) < 480;
          } else if (m.kind === 'stall_recovery') {
            complete = telemetry.altitudeFt >= 9500 && telemetry.mach >= 1.05;
          } else if (m.kind === 'ferry_land' || m.kind === 'engine_out_glide') {
            if (!telemetry.onGround && telemetry.aglM > 80) this.missionStage = 1;
            complete =
              (this.missionStage === 1 || m.airborneStart === true) &&
              telemetry.onGround &&
              telemetry.surfaceType === 'runway' &&
              telemetry.nearestAirbaseId === m.destinationBase &&
              telemetry.airspeedKts < 40;
          } else if (m.kind === 'rescue_skim') {
            if (this.missionStage === 0 && this.navTargetPos) {
              const distSos = Math.hypot(
                telemetry.position.x - this.navTargetPos.x,
                telemetry.position.z - this.navTargetPos.z
              );
              if (distSos < 420 && telemetry.altitudeFt < 280) {
                this.missionStage = 1;
                this.navBeaconGroup.visible = false;
                this.setSelectedDestination('phli');
                this.showBanner(
                  'Survivors Located!',
                  'Coordinates relayed — now land safely at Lihue (PHLI)',
                  6
                );
                onMilestone?.();
              }
            } else if (this.missionStage === 1) {
              complete =
                telemetry.onGround &&
                telemetry.surfaceType === 'runway' &&
                telemetry.nearestAirbaseId === 'phli' &&
                telemetry.airspeedKts < 35;
            }
          } else if (m.kind === 'mach_sprint') {
            const cvn = terrain.getAirbaseById('cvn78');
            const rjfj = terrain.getAirbaseById('rjfj');
            if (this.missionStage === 0) {
              this.navTargetPos = cvn.runwayCenter.clone();
              this.navTargetIcao = CARRIER_DISPLAY_CODE;
              this.navTargetLabel = 'DFC-01 · Carrier Checkpoint';
              if (
                Math.hypot(
                  telemetry.position.x - cvn.centerX,
                  telemetry.position.z - cvn.centerZ
                ) < 1600
              ) {
                this.missionStage = 1;
                this.setSelectedDestination('rjfj');
                this.showBanner('DFC-01 Passed!', 'Sprint northeast to Mount Fuji Airspace (RJFJ)!', 5);
              }
            } else if (this.missionStage === 1) {
              complete =
                Math.hypot(
                  telemetry.position.x - rjfj.centerX,
                  telemetry.position.z - rjfj.centerZ
                ) < 3800;
            }
          } else if (m.kind === 'combat_kills') {
            complete = combatSnap.missionKills >= (m.targetKills ?? 3);
          } else if (m.kind === 'combat_then_carrier') {
            if (this.missionStage === 0 && combatSnap.missionKills >= (m.targetKills ?? 4)) {
              this.missionStage = 1;
              this.setSelectedDestination('cvn78');
              this.showBanner(
                'Airspace Cleared · RTB Sky Carrier DFC-01!',
                'All Crimson Aces splashed — trap on Sky Carrier DFC-01 flight deck!',
                6.5
              );
              onMilestone?.();
            } else if (this.missionStage === 1) {
              complete =
                telemetry.onGround &&
                telemetry.surfaceType === 'carrier' &&
                telemetry.airspeedKts < 25;
            }
          }

          if (complete) {
            this.missionDone = true;
            const healthBonus = Math.round(telemetry.hullIntegrity * 8);
            const speedBonus = Math.max(0, Math.round(400 - this.missionTimer * 1.5));
            this.missionScore = 1000 + healthBonus + speedBonus;
            this.showBanner(
              `Mission Complete · Score ${this.missionScore}`,
              `${m.title} accomplished! Open Operations menu for next sortie.`,
              8.0
            );
            onMilestone?.(m.id, this.missionScore);
          }
        }
      }

      missionFields = {
        missionId: m.id,
        missionTitle: m.title,
        missionObjective: m.objective,
        missionIndex: this.activeMissionIdx + 1,
        missionTotal: MISSIONS.length,
        missionCompleted: this.missionDone,
        missionFailed: this.missionFailed,
        missionScore: this.missionScore,
        missionTimerSec: Math.round(this.missionTimer),
        ...(m.kind === 'survival_waves' ? { survivalWave: this.survivalWave } : {}),
      };
    }

    // Navigation Telemetry Calculation (Distance, Bearing, Live ETA!)
    let navDist = 0;
    let navBrg = 0;
    let navEta: number | null = null;
    if (this.navTargetPos) {
      const dx = this.navTargetPos.x - telemetry.position.x;
      const dz = this.navTargetPos.z - telemetry.position.z;
      navDist = Math.hypot(dx, dz);
      navBrg = ((THREE.MathUtils.radToDeg(Math.atan2(dx, -dz)) % 360) + 360) % 360;
      const gsMs = telemetry.groundSpeedKts * 0.514444;
      if (gsMs > 8) {
        navEta = Math.round(navDist / gsMs);
      }
    }

    this.prevOnGround = telemetry.onGround;

    return {
      mode: this.mode,
      bannerTitle: this.bannerTitle,
      bannerSubtitle: this.bannerSubtitle,
      navWaypointName: this.navTargetLabel,
      navWaypointIcao: this.navTargetIcao,
      navWaypointPos: this.navTargetPos,
      navDistanceM: Math.round(navDist),
      navBearingDeg: Math.round(navBrg),
      navEtaSec: navEta,
      landingSummary: this.landingSummary,
      ...missionFields,
    };
  }
}
