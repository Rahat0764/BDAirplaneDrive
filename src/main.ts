import './style.css';
import * as THREE from 'three';
import { AIRCRAFT_ORDER, AIRCRAFT_SPECS, AircraftModel } from './aircraft/AircraftModel';
import { AudioSystem } from './audio/AudioSystem';
import { CAMERA_LABELS, CAMERA_ORDER, CameraSystem } from './camera/CameraSystem';
import { CombatSystem } from './combat/CombatSystem';
import { InputManager } from './controls/InputManager';
import { FlightPhysics } from './flight/FlightPhysics';
import { GameplayManager } from './gameplay/GameplayManager';
import { PostFXPipeline } from './graphics/PostFXPipeline';
import { GPUGeneratedAtlases, WebGPUAccelerator } from './graphics/WebGPUAccelerator';
import { OfflineInstaller } from './offline/OfflineInstaller';
import {
  clearSavedSettings,
  loadPilotProfile,
  loadSavedSettings,
  SavedFlightSnapshot,
  saveFlightState,
  savePilotProfile,
  saveSettings,
} from './settings/persistence';
import {
  AircraftVariantId,
  AtmospherePreset,
  AtmospherePresetId,
  BiomeId,
  DiagnosticsSnapshot,
  FpsLimitOption,
  GameplayModeId,
  GraphicsPresetId,
  IslandId,
  LiveryId,
  PilotProfileStats,
  ResolvedGraphicsPresetId,
  WeatherPresetId,
} from './types';
import { IconName } from './ui/Icons';
import { UIManager } from './ui/UIManager';
import {
  applyWeatherToAtmosphere,
  ATMOSPHERE_ORDER,
  ATMOSPHERE_PRESETS,
  computeAtmosphereForHour,
  formatHourClock,
  getCurrentLocalHour,
  getPhaseNameForHour,
  GRAPHICS_PRESETS,
  PRESET_REPRESENTATIVE_HOUR,
  resolveGraphicsPreset,
  WEATHER_ORDER,
  WEATHER_PRESETS,
} from './world/AtmospherePresets';
import { CloudSystem } from './world/CloudSystem';
import { SkyAtmosphere } from './world/SkyAtmosphere';
import { TerrainSystem } from './world/TerrainSystem';
import { WeatherFX } from './world/WeatherFX';

function setBootProgress(pct: number, stage: string): void {
  const fill = document.getElementById('boot-bar-fill');
  const txt = document.getElementById('boot-stage-txt');
  const pctEl = document.getElementById('boot-pct-txt');
  if (fill) fill.style.width = `${pct}%`;
  if (txt) txt.textContent = stage;
  if (pctEl) pctEl.textContent = `${pct}%`;
}

class DreamFlightApp {
  private renderer: THREE.WebGLRenderer;
  private postFx: PostFXPipeline;
  private scene: THREE.Scene;

  private activeAtmosphereId: AtmospherePresetId = 'afternoon_moon';
  private activeWeatherId: WeatherPresetId = 'ghibli_cumulus';
  private activeBiome: BiomeId = 'tropical_bengal';
  private lastAnnouncedIslandId: IslandId = 'vgcb';
  private autoDayNight = true;
  private currentHour = getCurrentLocalHour();
  private lastAutoSyncElapsed = -999;
  private activeCompositeAtm: AtmospherePreset;

  private selectedGraphicsId: GraphicsPresetId = 'auto';
  private resolvedGraphicsId: ResolvedGraphicsPresetId;
  private fpsLimit: FpsLimitOption = 0;
  private lastFrameTimestamp = 0;

  private sky: SkyAtmosphere;
  private clouds: CloudSystem;
  private weatherFx: WeatherFX;
  private terrain: TerrainSystem;
  private aircraft: AircraftModel;
  private physics: FlightPhysics;
  private combat: CombatSystem;
  private cameraSys: CameraSystem;
  private input: InputManager;
  private audio: AudioSystem;
  private gameplay: GameplayManager;
  private ui: UIManager;

  private pilotProfile: PilotProfileStats;
  private profileSaveTimer = 5.0;
  private prevWasOnGround = false;
  private prevGearDown: boolean | null = null;
  private prevFlapStage: number | null = null;

  private clock = new THREE.Clock();
  private elapsed = 0;

  private currentFps = 60;
  private low1PctFps = 58;
  private lastFrameMs = 16.6;
  private frameTimesWindow: number[] = [];
  private fpsFrames = 0;
  private fpsAccumTime = 0;
  private adaptiveDprScale = 1.0;
  private diagnosticsOpen = false;

  private cachedCloudDensity = 0;
  private cloudDensityTimer = 0;
  private readonly windVelocity = new THREE.Vector3();
  private flightStarted = false;

  constructor(
    installer: OfflineInstaller,
    private atlases: GPUGeneratedAtlases
  ) {
    const canvas = document.getElementById('flight-canvas') as HTMLCanvasElement;
    const saved = loadSavedSettings();
    this.pilotProfile = loadPilotProfile();

    this.selectedGraphicsId = saved.graphics ?? 'auto';
    this.resolvedGraphicsId = resolveGraphicsPreset(this.selectedGraphicsId);
    if (saved.fpsLimit !== undefined) this.fpsLimit = saved.fpsLimit;
    if (saved.autoDayNight !== undefined) this.autoDayNight = saved.autoDayNight;
    if (!this.autoDayNight && saved.manualHour !== undefined) this.currentHour = saved.manualHour;
    const initialQuality = GRAPHICS_PRESETS[this.resolvedGraphicsId];

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !initialQuality.hdrBloom,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = initialQuality.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // WebGL Context Loss Resilience
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.updateRendererSize();
      this.refreshEnvironment(computeAtmosphereForHour(this.currentHour));
    });

    this.postFx = new PostFXPipeline(this.renderer, initialQuality);
    this.updateRendererSize();

    this.scene = new THREE.Scene();
    this.audio = new AudioSystem();

    this.sky = new SkyAtmosphere(this.renderer, this.scene, initialQuality);
    this.clouds = new CloudSystem(this.scene, initialQuality, atlases.cloudPuffTexture);
    this.weatherFx = new WeatherFX(this.scene, (distM) => this.audio.playThunder(distM));
    this.terrain = new TerrainSystem(
      this.scene,
      initialQuality,
      atlases.microNormalTexture
    );
    this.aircraft = new AircraftModel(this.scene);
    this.physics = new FlightPhysics();
    this.cameraSys = new CameraSystem(window.innerWidth / Math.max(1, window.innerHeight));
    this.gameplay = new GameplayManager(this.scene);

    this.combat = new CombatSystem(this.scene, {
      onMissileLaunch: () => this.audio.playMissileLaunch(),
      onCannonShot: () => this.audio.playCannonShot(),
      onFlarePop: () => this.audio.playFlarePop(),
      onExplosion: (distM) => this.audio.playExplosion(distM),
      onLockToneState: (st, threat) => this.audio.setLockToneState(st, threat),
    });

    if (saved.assists) this.physics.setAssistOptions(saved.assists);
    if (saved.audio) this.audio.settings = { ...this.audio.settings, ...saved.audio };
    const startAc: AircraftVariantId =
      saved.aircraft && AIRCRAFT_SPECS[saved.aircraft] ? saved.aircraft : 'raptor';
    this.aircraft.buildVariant(startAc);
    this.physics.setVariant(startAc);
    this.combat.syncAircraftLoadout(startAc);
    if (saved.livery) this.aircraft.setLivery(saved.livery);
    if (saved.weather && WEATHER_PRESETS[saved.weather]) this.activeWeatherId = saved.weather;
    if (saved.cameraMode && (CAMERA_ORDER as readonly string[]).includes(saved.cameraMode)) {
      this.cameraSys.setMode(saved.cameraMode);
    }
    if (saved.departureBase) this.gameplay.setSelectedDeparture(saved.departureBase);
    if (saved.destinationBase) {
      this.gameplay.setSelectedDestination(saved.destinationBase, this.physics);
    } else {
      this.gameplay.setSelectedDestination('rjfj', this.physics);
    }

    this.activeCompositeAtm = computeAtmosphereForHour(this.currentHour);

    this.input = new InputManager(canvas, (connected, label) => {
      this.ui?.showToast(
        connected ? `Controller Ready: ${label}` : `Disconnected: ${label}`,
        'gamepad'
      );
    });

    this.ui = new UIManager(
      this.input,
      this.physics,
      this.cameraSys,
      this.audio,
      this.gameplay,
      installer,
      {
        onStartFlight: (mode: GameplayModeId) => {
          this.flightStarted = true;
          this.clouds.setGameplayMode(mode);
          this.gameplay.startMode(
            mode,
            this.physics,
            this.terrain,
            this.combat,
            (recAircraft, recWeather) => {
              this.selectAircraftInternal(recAircraft);
              this.applyWeather(recWeather, false);
            },
            () => this.audio.playUiChime(true)
          );
          this.prevWasOnGround = this.physics.telemetry.onGround;
          this.aircraft.resetTrails(this.physics.telemetry.position);
          this.cameraSys.snapToAircraft(this.physics.telemetry);
        },
        onResumeFlight: () => {
          this.flightStarted = true;
        },
        onSaveCurrentFlight: () => {
          const t = this.physics.telemetry;
          saveFlightState({
            savedAtIso: new Date().toISOString(),
            aircraft: this.aircraft.getVariant(),
            livery: this.aircraft.getLivery(),
            position: [t.position.x, t.position.y, t.position.z],
            headingDeg: t.headingDeg,
            pitchDeg: t.pitchDeg,
            airspeedKts: t.airspeedKts,
            throttle: t.throttle,
            gearDown: t.gearDown,
            onGround: t.onGround,
            fuelPercent: t.fuelPercent,
            weather: this.activeWeatherId,
            hour: this.currentHour,
          });
        },
        onRestoreSavedFlight: (snap: SavedFlightSnapshot) => {
          this.flightStarted = true;
          this.selectAircraftInternal(snap.aircraft);
          this.aircraft.setLivery(snap.livery);
          this.applyWeather(snap.weather, false);
          this.physics.spawn({
            position: new THREE.Vector3(snap.position[0], snap.position[1], snap.position[2]),
            headingDeg: snap.headingDeg,
            pitchDeg: snap.pitchDeg,
            airspeedKts: snap.airspeedKts,
            throttle: snap.throttle,
            gearDown: snap.gearDown,
            onGround: snap.onGround,
            fuelPercent: snap.fuelPercent,
          });
          this.aircraft.resetTrails(this.physics.telemetry.position);
          this.cameraSys.snapToAircraft(this.physics.telemetry);
          this.ui.showToast('Saved flight state restored', 'check');
        },
        onSelectAircraft: (variant: AircraftVariantId) => {
          this.selectAircraftInternal(variant);
          this.persistSettings();
        },
        onSelectLivery: (livery: LiveryId) => {
          this.aircraft.setLivery(livery);
          this.persistSettings();
        },
        onSelectAtmosphere: (presetId: AtmospherePresetId) => {
          this.autoDayNight = false;
          this.activeAtmosphereId = presetId;
          this.currentHour = PRESET_REPRESENTATIVE_HOUR[presetId];
          this.refreshEnvironment(ATMOSPHERE_PRESETS[presetId]);
          this.persistSettings();
        },
        onSelectWeather: (weatherId: WeatherPresetId) => {
          this.applyWeather(weatherId, true);
          this.persistSettings();
        },
        onCycleWeather: () => this.cycleWeather(),
        onSetAutoDayNight: (enabled: boolean) => {
          this.autoDayNight = enabled;
          this.persistSettings();
          if (enabled) {
            this.currentHour = getCurrentLocalHour();
            this.refreshEnvironment(computeAtmosphereForHour(this.currentHour));
            this.ui.showToast(`Real-Time Clock (${formatHourClock(this.currentHour)})`, 'clock');
          }
        },
        onSetManualHour: (hour: number) => {
          this.autoDayNight = false;
          this.currentHour = hour;
          this.refreshEnvironment(computeAtmosphereForHour(hour));
          this.persistSettings();
        },
        onSelectGraphics: (gfxId: GraphicsPresetId) => {
          this.applyGraphics(gfxId);
          this.persistSettings();
        },
        onSetFpsLimit: (limit: FpsLimitOption) => {
          this.fpsLimit = limit;
          this.persistSettings();
        },
        onSetNavDestination: (id: IslandId) => {
          this.gameplay.setSelectedDestination(id, this.physics);
          this.persistSettings();
        },
        onDeployAtAirbase: (id: IslandId) => {
          this.gameplay.setSelectedDeparture(id);
          this.persistSettings();
        },
        getActiveAircraft: () => this.aircraft.getVariant(),
        getActiveLivery: () => this.aircraft.getLivery(),
        getActiveAtmosphere: () => this.activeAtmosphereId,
        getActiveWeather: () => this.activeWeatherId,
        isAutoDayNight: () => this.autoDayNight,
        getCurrentHour: () => this.currentHour,
        getActiveGraphics: () => this.selectedGraphicsId,
        getFpsLimit: () => this.fpsLimit,
        getCurrentFps: () => this.currentFps,
        getPilotProfile: () => this.pilotProfile,
        getDiagnostics: () => this.buildDiagnosticsSnapshot(),
        isDiagnosticsOpen: () => this.diagnosticsOpen,
        onToggleDiagnostics: () => {
          this.diagnosticsOpen = !this.diagnosticsOpen;
        },
        onPersistSettings: () => this.persistSettings(),
        onResetSavedSettings: () => clearSavedSettings(),
      }
    );

    if (saved.hudMode) this.ui.setHudMode(saved.hudMode);

    this.applyWeather(this.activeWeatherId, false);
    this.refreshEnvironment(computeAtmosphereForHour(this.currentHour));
    this.aircraft.resetTrails(this.physics.telemetry.position);
    this.cameraSys.snapToAircraft(this.physics.telemetry);

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('orientationchange', () => {
      window.setTimeout(() => this.onResize(), 120);
    });
    window.addEventListener('wheel', (e) => {
      if (!this.ui.isMapModalOpen()) {
        this.cameraSys.adjustOrbitZoom(Math.sign(e.deltaY) * 1.6);
      }
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    // Expose automation & benchmark API for browser QA testing
    (window as unknown as Record<string, unknown>).__DREAM_FLIGHT__ = {
      getTelemetry: () => this.physics.telemetry,
      getDiagnostics: () => this.buildDiagnosticsSnapshot(),
      getAtmosphere: () => this.activeAtmosphereId,
      getWeather: () => this.activeWeatherId,
      getCameraMode: () => this.cameraSys.getMode(),
      getFps: () => this.currentFps,
      getAirbases: () => this.terrain.airbases,
      isProceduralDemLoaded: () => this.terrain.isProceduralDemLoaded(),
      startSortie: (mode: GameplayModeId = 'free_flight') => {
        this.ui.closeMenu();
        this.flightStarted = true;
        this.gameplay.startMode(mode, this.physics, this.terrain, this.combat);
      },
      selectAircraft: (v: AircraftVariantId) => this.selectAircraftInternal(v),
      teleportToBase: (id: IslandId, airborne = true) => {
        const sp = this.terrain.getRunwaySpawnPoint(id, airborne);
        this.physics.spawn(sp);
      },
    };
  }

  public async finishAsyncTerrainLoad(): Promise<void> {
    await this.terrain.loadProceduralDem();
    this.ui.renderMenuDetail();
  }

  public startLoop(): void {
    this.clock.start();
    this.renderer.setAnimationLoop((timestamp) => this.tick(timestamp));
  }

  private selectAircraftInternal(variant: AircraftVariantId): void {
    this.aircraft.buildVariant(variant);
    this.physics.setVariant(variant);
    this.combat.syncAircraftLoadout(variant);
    this.aircraft.resetTrails(this.physics.telemetry.position);
  }

  private buildDiagnosticsSnapshot(): DiagnosticsSnapshot {
    const info = this.renderer.info;
    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    return {
      fps: this.currentFps,
      low1PctFps: this.low1PctFps,
      frameTimeMs: this.lastFrameMs,
      physicsTimeMs: this.physics.getLastPhysicsTimeMs(),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      activeIslandChunks: this.terrain.getActiveChunkCount(),
      backendLabel: this.atlases.backendLabel,
      qualityLabel: GRAPHICS_PRESETS[this.resolvedGraphicsId].id.toUpperCase(),
      dpr: this.renderer.getPixelRatio(),
      jsHeapMb: perfMem ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024)) : null,
    };
  }

  private persistSettings(): void {
    saveSettings({
      assists: this.physics.getAssistOptions(),
      graphics: this.selectedGraphicsId,
      fpsLimit: this.fpsLimit,
      aircraft: this.aircraft.getVariant(),
      livery: this.aircraft.getLivery(),
      weather: this.activeWeatherId,
      autoDayNight: this.autoDayNight,
      manualHour: this.currentHour,
      hudMode: this.ui ? this.ui.getHudMode() : undefined,
      audio: { ...this.audio.settings },
      cameraMode: this.cameraSys.getMode(),
      departureBase: this.gameplay.getSelectedDeparture(),
      destinationBase: this.gameplay.getSelectedDestination(),
    });
  }

  private refreshEnvironment(baseAtm: AtmospherePreset): void {
    const weather = WEATHER_PRESETS[this.activeWeatherId];
    this.activeAtmosphereId = baseAtm.id;
    this.activeCompositeAtm = applyWeatherToAtmosphere(baseAtm, weather, this.activeBiome);

    this.sky.applyPreset(this.activeCompositeAtm, this.scene, this.renderer);
    this.clouds.applyPreset(this.activeCompositeAtm, this.sky.sunDirection);
    this.terrain.applyPreset(this.activeCompositeAtm, this.sky.sunDirection);
  }

  private applyWeather(weatherId: WeatherPresetId, notify = true): void {
    this.activeWeatherId = weatherId;
    const weather = WEATHER_PRESETS[weatherId];
    this.clouds.applyWeather(weather);
    this.weatherFx.applyWeather(weather);
    this.refreshEnvironment(computeAtmosphereForHour(this.currentHour));

    if (notify) {
      this.ui.showToast(`Weather: ${weather.name}`, weather.icon as IconName);
    }
  }

  private cycleWeather(): void {
    this.physics.setAssistOptions({ regionalWeatherAuto: false });
    const idx = WEATHER_ORDER.indexOf(this.activeWeatherId);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.applyWeather(next, true);
  }

  private cycleTimePreset(): void {
    if (this.autoDayNight) {
      this.autoDayNight = false;
      const next = ATMOSPHERE_ORDER[0];
      this.currentHour = PRESET_REPRESENTATIVE_HOUR[next];
      this.refreshEnvironment(ATMOSPHERE_PRESETS[next]);
      this.ui.showToast(`Time: ${ATMOSPHERE_PRESETS[next].name}`, 'sun');
    } else {
      const idx = ATMOSPHERE_ORDER.indexOf(this.activeAtmosphereId);
      if (idx === ATMOSPHERE_ORDER.length - 1) {
        this.autoDayNight = true;
        this.currentHour = getCurrentLocalHour();
        this.refreshEnvironment(computeAtmosphereForHour(this.currentHour));
        this.ui.showToast(
          `Real-Time Sky (${formatHourClock(this.currentHour)} · ${getPhaseNameForHour(this.currentHour)})`,
          'clock'
        );
      } else {
        const next = ATMOSPHERE_ORDER[idx + 1];
        this.currentHour = PRESET_REPRESENTATIVE_HOUR[next];
        this.refreshEnvironment(ATMOSPHERE_PRESETS[next]);
        this.ui.showToast(`Time: ${ATMOSPHERE_PRESETS[next].name}`, 'sun');
      }
    }
  }

  private applyGraphics(gfxId: GraphicsPresetId): void {
    this.selectedGraphicsId = gfxId;
    this.resolvedGraphicsId = resolveGraphicsPreset(gfxId);
    this.adaptiveDprScale = 1.0;
    const q = GRAPHICS_PRESETS[this.resolvedGraphicsId];

    this.renderer.shadowMap.enabled = q.shadowsEnabled;
    this.cameraSys.camera.far = Math.max(38000, q.drawDistance + 8000);
    this.cameraSys.camera.updateProjectionMatrix();

    this.sky.applyGraphicsQuality(q);
    this.clouds.applyGraphicsQuality(q);
    this.terrain.applyGraphicsQuality(q);
    this.weatherFx.applyGraphicsQuality(q);
    this.updateRendererSize();
  }

  private updateRendererSize(): void {
    const q = GRAPHICS_PRESETS[this.resolvedGraphicsId];
    const targetDpr =
      Math.min(window.devicePixelRatio || 1, q.maxDpr) * this.adaptiveDprScale;
    const finalDpr = Math.max(0.65, targetDpr);
    this.renderer.setPixelRatio(finalDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.postFx.applyQuality(
      q,
      Math.floor(window.innerWidth * finalDpr),
      Math.floor(window.innerHeight * finalDpr)
    );
  }

  private onResize(): void {
    this.updateRendererSize();
    this.cameraSys.resize(window.innerWidth / Math.max(1, window.innerHeight));
  }

  private updateAdaptivePerformance(dt: number): void {
    const ms = dt * 1000;
    this.lastFrameMs = ms;
    this.frameTimesWindow.push(ms);
    if (this.frameTimesWindow.length > 120) this.frameTimesWindow.shift();

    this.fpsFrames++;
    this.fpsAccumTime += dt;
    if (this.fpsAccumTime < 0.5) return;

    this.currentFps = this.fpsFrames / this.fpsAccumTime;
    this.fpsFrames = 0;
    this.fpsAccumTime = 0;

    if (this.frameTimesWindow.length >= 10) {
      const sorted = [...this.frameTimesWindow].sort((a, b) => b - a);
      const worstMs = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.02))];
      this.low1PctFps = 1000 / Math.max(1, worstMs);
    }

    const q = GRAPHICS_PRESETS[this.resolvedGraphicsId];
    if (!q.adaptiveResolution) return;

    const minTarget = this.fpsLimit > 0 ? Math.min(45, this.fpsLimit * 0.85) : 44;
    const highTarget = this.fpsLimit > 0 ? this.fpsLimit * 0.96 : 57;

    if (this.currentFps < minTarget && this.adaptiveDprScale > 0.62) {
      this.adaptiveDprScale = Math.max(0.6, this.adaptiveDprScale - 0.1);
      this.updateRendererSize();
    } else if (this.currentFps > highTarget && this.adaptiveDprScale < 1.0) {
      this.adaptiveDprScale = Math.min(1.0, this.adaptiveDprScale + 0.06);
      this.updateRendererSize();
    }
  }

  private tick(timestamp = performance.now()): void {
    // Configurable FPS Cap Enforcement
    if (this.fpsLimit > 0) {
      const minInterval = 1000 / this.fpsLimit - 0.6;
      if (timestamp - this.lastFrameTimestamp < minInterval) return;
    }
    this.lastFrameTimestamp = timestamp;

    const rawDelta = this.clock.getDelta();
    const dt = Math.min(rawDelta, 0.05);
    this.elapsed += dt;
    this.updateAdaptivePerformance(Math.max(0.001, rawDelta));

    if (this.autoDayNight && this.elapsed - this.lastAutoSyncElapsed > 15.0) {
      this.lastAutoSyncElapsed = this.elapsed;
      this.currentHour = getCurrentLocalHour();
      this.refreshEnvironment(computeAtmosphereForHour(this.currentHour));
    }

    const inMenu = this.ui.isMenuOpen();
    const inputs = this.input.poll(inMenu);

    if (inputs.toggleDiagnostics) {
      this.diagnosticsOpen = !this.diagnosticsOpen;
    }

    if (inMenu) {
      this.ui.handleControllerMenuNav(inputs.menuNav);
    }

    if (inputs.togglePause && this.flightStarted) {
      if (this.ui.isMapModalOpen()) {
        this.ui.toggleInflightMap();
      } else if (inMenu) {
        this.ui.closeMenu();
      } else {
        this.ui.openMenu(true);
      }
    }

    if (!inMenu && inputs.toggleMap) {
      this.audio.playUiChime();
      this.ui.toggleInflightMap();
    }

    if (!inMenu && this.input.consumeHudCycle()) {
      this.ui.cycleHudMode();
    }

    if (!inMenu && inputs.switchCamera) {
      const nextCam = this.cameraSys.cycleMode();
      this.ui.showToast(`Camera: ${CAMERA_LABELS[nextCam]}`, 'camera');
    }

    if (!inMenu && inputs.cycleWeather) {
      this.audio.playUiChime();
      this.cycleWeather();
    }

    if (!inMenu && inputs.cycleTime) {
      this.audio.playUiChime();
      this.cycleTimePreset();
    }

    if (!inMenu && inputs.cycleAircraft) {
      const idx = AIRCRAFT_ORDER.indexOf(this.aircraft.getVariant());
      const next = AIRCRAFT_ORDER[(idx + 1) % AIRCRAFT_ORDER.length];
      this.selectAircraftInternal(next);
      this.audio.playUiChime(true);
      this.ui.showToast(`Aircraft: ${AIRCRAFT_SPECS[next].name}`, 'plane');
    }

    if (!inMenu && inputs.toggleZoom) {
      const label = this.cameraSys.cycleZoomPreset();
      this.ui.showToast(`Zoom: ${label}`, 'zoom');
    }

    if (!inMenu && inputs.resetAircraft && !this.physics.telemetry.crashed) {
      this.physics.recoverInAir();
      this.aircraft.resetTrails(this.physics.telemetry.position);
      this.ui.showToast('Aircraft recovered & stabilized', 'reset');
    }

    const telem = this.physics.telemetry;

    // Geodesic Lat/Lon, Nearest Airbase & Dynamic Regional Island Weather Transition!
    const geo = this.terrain.worldToLatLon(telem.position.x, telem.position.z);
    const nearest = this.terrain.findNearestAirbase(telem.position.x, telem.position.z);
    const dom = this.terrain.getDominantBiomeAt(telem.position.x, telem.position.z);

    this.physics.updateGeoAndNearestBase(
      geo.lat,
      geo.lon,
      nearest.airbase.id,
      nearest.airbase.icao,
      nearest.airbase.name,
      nearest.distanceM,
      dom.biome
    );

    if (dom.biome !== this.activeBiome) {
      this.activeBiome = dom.biome;
      this.refreshEnvironment(computeAtmosphereForHour(this.currentHour));
    }

    if (
      !inMenu &&
      dom.blend > 0.35 &&
      dom.airbase.id !== this.lastAnnouncedIslandId
    ) {
      this.lastAnnouncedIslandId = dom.airbase.id;
      this.ui.showToast(
        `Entering Airspace: ${dom.airbase.icao} · ${dom.airbase.country}`,
        'map'
      );
      if (
        this.physics.getAssistOptions().regionalWeatherAuto &&
        this.gameplay.getMode() !== 'missions' &&
        dom.airbase.regionalWeather !== this.activeWeatherId
      ) {
        this.applyWeather(dom.airbase.regionalWeather, false);
      }
    }

    const preset = this.activeCompositeAtm;
    const weather = WEATHER_PRESETS[this.activeWeatherId];
    this.cloudDensityTimer -= dt;
    if (this.cloudDensityTimer <= 0) {
      this.cachedCloudDensity = this.clouds.getCloudDensityAt(telem.position);
      this.cloudDensityTimer = 0.12;
    }
    const cloudDensity = this.cachedCloudDensity;
    this.sky.setInCloudFactor(cloudDensity);
    // Altitude-dependent wind shear
    const altWindScale = 1 + Math.min(1.2, telem.altitudeM / 6000);
    this.windVelocity.set(
      5.5 * weather.windStrength * altWindScale,
      0,
      -2.4 * weather.windStrength * altWindScale
    );

    let combatSnap;
    if (!inMenu) {
      this.physics.update(
        dt,
        inputs,
        (x, z) => this.terrain.getTerrainHeight(x, z),
        (x, z) => this.terrain.getWaterSurfaceHeight(x, z),
        (x, z) => this.terrain.classifySurface(x, z),
        cloudDensity,
        weather.turbulenceBoost,
        this.windVelocity
      );

      combatSnap = this.combat.update(
        dt,
        inputs,
        telem,
        this.physics,
        this.gameplay.getMode(),
        (x, z) => this.terrain.getTerrainHeight(x, z)
      );
      this.aircraft.setVisibleMissiles(combatSnap.missilesRemaining);

      const h = telem.haptics;
      this.input.processFlightHaptics(dt, h, telem.stalling);
      if (h.touchdownIntensity > 0.05) {
        this.audio.playTouchdownSound(h.touchdownIntensity, false);
      } else if (h.scrapeIntensity > 0.05) {
        this.audio.playTouchdownSound(h.scrapeIntensity, telem.surfaceType === 'water');
      }

      // Servo clunk when gear or flaps change state (any input source)
      if (this.prevGearDown !== null && telem.gearDown !== this.prevGearDown) {
        this.audio.playServoClunk();
      }
      if (this.prevFlapStage !== null && telem.flapStage !== this.prevFlapStage) {
        this.audio.playServoClunk();
      }
      this.prevGearDown = telem.gearDown;
      this.prevFlapStage = telem.flapStage;

      // Update Pilot Career Logbook Stats
      this.pilotProfile.totalFlightSeconds += dt;
      this.pilotProfile.totalDistanceKm += (telem.groundSpeedKts * 0.514444 * dt) / 1000;
      if (telem.airspeedKts > this.pilotProfile.maxSpeedKts) {
        this.pilotProfile.maxSpeedKts = telem.airspeedKts;
      }
      if (telem.altitudeFt > this.pilotProfile.maxAltitudeFt) {
        this.pilotProfile.maxAltitudeFt = telem.altitudeFt;
      }
      if (
        telem.onGround &&
        !this.prevWasOnGround &&
        !telem.crashed &&
        (telem.surfaceType === 'runway' || telem.surfaceType === 'carrier')
      ) {
        this.pilotProfile.successfulLandings++;
        if (!this.pilotProfile.airportsVisited.includes(telem.nearestAirbaseId)) {
          this.pilotProfile.airportsVisited.push(telem.nearestAirbaseId);
        }
      }
      this.prevWasOnGround = telem.onGround;
      this.pilotProfile.totalAerialTargetsDestroyed = combatSnap.killsTotal;

      this.profileSaveTimer -= dt;
      if (this.profileSaveTimer <= 0) {
        this.profileSaveTimer = 6.0;
        savePilotProfile(this.pilotProfile);
      }
    } else {
      if (!this.flightStarted) {
        const showcaseIn = {
          ...inputs,
          pitch: Math.sin(this.elapsed * 0.35) * 0.02,
          roll: Math.sin(this.elapsed * 0.22) * 0.08,
          yaw: 0,
          throttleDelta: 0,
          throttleDirect: 0.72,
          afterburner: false,
          airbrake: false,
          fireMissile: false,
          fireCannon: false,
          deployFlare: false,
          barrelRollDir: 0,
        };
        this.physics.update(
          dt * 0.65,
          showcaseIn,
          (x, z) => this.terrain.getTerrainHeight(x, z),
          (x, z) => this.terrain.getWaterSurfaceHeight(x, z),
          (x, z) => this.terrain.classifySurface(x, z),
          cloudDensity,
          0,
          this.windVelocity
        );
        if (Math.hypot(telem.position.x, telem.position.z) > 5500) {
          telem.position.set(-420, 520, 1400);
          this.aircraft.resetTrails(telem.position);
          this.cameraSys.snapToAircraft(telem);
        }
      }
      combatSnap = this.combat.update(
        0,
        {
          ...inputs,
          fireMissile: false,
          fireCannon: false,
          deployFlare: false,
        },
        telem,
        this.physics,
        this.gameplay.getMode(),
        (x, z) => this.terrain.getTerrainHeight(x, z)
      );
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      const targetFog = preset.fogDensity + cloudDensity * 0.0024;
      this.scene.fog.density += (targetFog - this.scene.fog.density) * Math.min(1, dt * 5.0);
      this.scene.fog.color
        .copy(preset.fogColor)
        .lerp(preset.cloudBrightColor, cloudDensity * 0.72);
    }

    const flash = this.weatherFx.currentLightningFlash;
    this.aircraft.update(dt, this.elapsed, telem, preset.nightLights);
    this.cameraSys.update(
      dt,
      telem,
      this.aircraft,
      inputs,
      inMenu && !this.flightStarted,
      this.physics.getAssistOptions().cameraShakeScale,
      (x, z) => this.terrain.getTerrainHeight(x, z)
    );
    this.sky.update(this.elapsed, telem.position, flash);
    this.clouds.update(dt, this.elapsed, telem.position, cloudDensity, flash);
    this.weatherFx.update(
      dt,
      this.elapsed,
      telem.position,
      telem.velocity,
      cloudDensity,
      telem.forward
    );
    this.terrain.update(this.elapsed, telem.position);

    const gpStatus = this.gameplay.update(
      dt,
      this.elapsed,
      telem,
      this.terrain,
      combatSnap,
      (completedMissionId, score) => {
        this.audio.playUiChime(true);
        if (completedMissionId) {
          if (!this.pilotProfile.missionsCompleted.includes(completedMissionId)) {
            this.pilotProfile.missionsCompleted.push(completedMissionId);
          }
          if (
            score &&
            score > (this.pilotProfile.bestMissionScores[completedMissionId] ?? 0)
          ) {
            this.pilotProfile.bestMissionScores[completedMissionId] = score;
          }
          savePilotProfile(this.pilotProfile);
        }
      }
    );

    this.audio.update(
      dt,
      telem,
      this.aircraft.getVariant(),
      this.cameraSys.getMode(),
      inMenu && this.flightStarted,
      inMenu,
      WEATHER_PRESETS[this.activeWeatherId].rainIntensity
    );
    this.ui.update(dt, telem, gpStatus, combatSnap, inputs.activeSource);

    this.postFx.render(this.scene, this.cameraSys.camera, telem.gForce, flash);
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  try {
    setBootProgress(20, 'Checking offline service worker cache...');
    const installer = new OfflineInstaller();
    await installer.ensureInstalledToBrowser();

    setBootProgress(48, 'Synthesizing volumetric & PBR atlases (WebGPU / WebGL2)...');
    const atlases = await WebGPUAccelerator.initializeAndBakeAtlases();

    setBootProgress(76, 'Initializing 3D world, fighter aerodynamics & avionics...');
    const app = new DreamFlightApp(installer, atlases);

    setBootProgress(92, 'Streaming procedural island elevation...');
    await app.finishAsyncTerrainLoad();

    setBootProgress(100, 'Ready for flight operations.');
    app.startLoop();

    const boot = document.getElementById('boot-screen');
    if (boot) {
      boot.classList.add('fade-out');
      window.setTimeout(() => boot.remove(), 380);
    }
  } catch (err) {
    console.error('Startup recovery:', err);
    const boot = document.getElementById('boot-screen');
    boot?.remove();
  }
});
