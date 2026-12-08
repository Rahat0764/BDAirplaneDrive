import * as THREE from 'three';
import {
  AIRCRAFT_ORDER,
  AIRCRAFT_SPECS,
  LIVERY_PALETTES,
} from '../aircraft/AircraftModel';
import { AudioSystem } from '../audio/AudioSystem';
import { CAMERA_LABELS, CameraSystem } from '../camera/CameraSystem';
import { InputManager, PITCH_CONTROL_LABEL } from '../controls/InputManager';
import { FlightPhysics } from '../flight/FlightPhysics';
import {
  GAMEPLAY_MODE_INFO,
  GameplayManager,
  GameplayStatus,
  MISSIONS,
  MissionCategory,
} from '../gameplay/GameplayManager';
import { OfflineInstaller } from '../offline/OfflineInstaller';
import {
  loadSavedFlightState,
  SavedFlightSnapshot,
} from '../settings/persistence';
import {
  AircraftCategory,
  AircraftVariantId,
  AtmospherePresetId,
  CombatHudSnapshot,
  DiagnosticsSnapshot,
  FlightModeId,
  FlightTelemetry,
  FpsLimitOption,
  GameplayModeId,
  GraphicsPresetId,
  HudModeId,
  IslandId,
  LiveryId,
  MenuNavActions,
  PilotProfileStats,
  WeatherPresetId,
} from '../types';
import {
  ATMOSPHERE_ORDER,
  ATMOSPHERE_PRESETS,
  formatHourClock,
  getPhaseNameForHour,
  WEATHER_ORDER,
  WEATHER_PRESETS,
} from '../world/AtmospherePresets';
import { ISLAND_AIRBASES } from '../world/TerrainSystem';
import { IconName, iconSvg } from './Icons';

type MenuTab =
  | 'operations'
  | 'hangar'
  | 'map'
  | 'flight_sys'
  | 'weather'
  | 'controls'
  | 'graphics'
  | 'logbook';

const MENU_TABS: MenuTab[] = [
  'operations',
  'hangar',
  'map',
  'flight_sys',
  'weather',
  'controls',
  'graphics',
  'logbook',
];

export interface UIHooks {
  onStartFlight: (mode: GameplayModeId) => void;
  onResumeFlight: () => void;
  onSaveCurrentFlight: () => void;
  onRestoreSavedFlight: (snap: SavedFlightSnapshot) => void;
  onSelectAircraft: (variant: AircraftVariantId) => void;
  onSelectLivery: (livery: LiveryId) => void;
  onSelectAtmosphere: (preset: AtmospherePresetId) => void;
  onSelectWeather: (weather: WeatherPresetId) => void;
  onCycleWeather: () => void;
  onSetAutoDayNight: (enabled: boolean) => void;
  onSetManualHour: (hour: number) => void;
  onSelectGraphics: (preset: GraphicsPresetId) => void;
  onSetFpsLimit: (limit: FpsLimitOption) => void;
  onSetNavDestination: (id: IslandId) => void;
  onDeployAtAirbase: (id: IslandId) => void;
  getActiveAircraft: () => AircraftVariantId;
  getActiveLivery: () => LiveryId;
  getActiveAtmosphere: () => AtmospherePresetId;
  getActiveWeather: () => WeatherPresetId;
  isAutoDayNight: () => boolean;
  getCurrentHour: () => number;
  getActiveGraphics: () => GraphicsPresetId;
  getFpsLimit: () => FpsLimitOption;
  getCurrentFps: () => number;
  getPilotProfile: () => PilotProfileStats;
  getDiagnostics: () => DiagnosticsSnapshot;
  isDiagnosticsOpen: () => boolean;
  onToggleDiagnostics: () => void;
  onPersistSettings?: () => void;
  onResetSavedSettings?: () => void;
}

const HUD_MODES: HudModeId[] = ['tactical', 'standard', 'minimal', 'immersive'];

export class UIManager {
  private root: HTMLElement;
  private cloudVeilEl: HTMLElement;
  private toastStackEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private bannerTitleEl!: HTMLElement;
  private bannerSubEl!: HTMLElement;

  private menuOverlayEl!: HTMLElement;
  private menuDetailEl!: HTMLElement;
  private primaryResumeBtn!: HTMLButtonElement;
  private menuInlineFsBtn!: HTMLButtonElement;
  private pwaInstallBtn!: HTMLButtonElement;

  private hudLayerEl!: HTMLElement;
  private hudCanvas!: HTMLCanvasElement;
  private hudCtx!: CanvasRenderingContext2D;
  private hudTopTelemetryEl!: HTMLElement;
  private hudGearBtn!: HTMLButtonElement;
  private hudFlapBtn!: HTMLButtonElement;
  private hudApBtn!: HTMLButtonElement;
  private hudFsBtn!: HTMLButtonElement;
  private diagOverlayEl!: HTMLElement;

  private inflightMapModalEl!: HTMLElement;
  private inflightMapCanvas!: HTMLCanvasElement;
  private mapModalOpen = false;

  private touchWrapEl!: HTMLElement;
  private joyZoneEl!: HTMLElement;
  private joyKnobEl!: HTMLElement;
  private thrFillEl!: HTMLElement;
  private thrPctLabelEl!: HTMLElement;

  private activeTab: MenuTab = 'operations';
  private hangarCatFilter: 'all' | AircraftCategory = 'all';
  private missionCatFilter: 'all' | MissionCategory = 'all';
  private hudMode: HudModeId = 'minimal';
  private inMenu = true;
  private hasStartedOnce = false;
  private focusedCardIdx = 0;

  // Interactive Pan/Zoom World Map state
  private mapZoom = 1.0;
  private mapPanX = 0; // world meters offset
  private mapPanZ = 0;
  private flightBreadcrumb: Array<[number, number]> = [];
  private breadcrumbTimer = 0;

  private lastHudTopText = '';
  private readonly projVec = new THREE.Vector3();

  constructor(
    private input: InputManager,
    private physics: FlightPhysics,
    private cameraSys: CameraSystem,
    private audio: AudioSystem,
    private gameplay: GameplayManager,
    private installer: OfflineInstaller,
    private hooks: UIHooks
  ) {
    this.root = document.getElementById('ui-root')!;
    this.cloudVeilEl = document.getElementById('cloud-veil')!;
    this.buildDom();
    this.bindTouchControls();
    this.bindFullscreenSync();
    this.resizeHudCanvas();
    window.addEventListener('resize', () => this.resizeHudCanvas());
    this.renderMenuDetail();
  }

  private resizeHudCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.hudCanvas.width = Math.max(2, Math.floor(window.innerWidth * dpr));
    this.hudCanvas.height = Math.max(2, Math.floor(window.innerHeight * dpr));
    this.hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public isMenuOpen(): boolean {
    return this.inMenu;
  }

  public isMapModalOpen(): boolean {
    return this.mapModalOpen;
  }

  public toggleInflightMap(): void {
    if (this.inMenu) return;
    this.mapModalOpen = !this.mapModalOpen;
    this.inflightMapModalEl.classList.toggle('hidden', !this.mapModalOpen);
  }

  public openMenu(pausedFromFlight = false): void {
    this.inMenu = true;
    this.mapModalOpen = false;
    this.inflightMapModalEl.classList.add('hidden');
    this.focusedCardIdx = 0;
    this.menuOverlayEl.classList.remove('hidden');
    this.hudLayerEl.classList.add('hidden');
    this.primaryResumeBtn.textContent =
      pausedFromFlight || this.hasStartedOnce ? 'Resume Flight' : 'Start Flight';
    this.syncHangarCameraMode();
    this.renderMenuDetail();
  }

  public closeMenu(): void {
    this.inMenu = false;
    this.hasStartedOnce = true;
    this.input.cancelRemapListen();
    this.cameraSys.setHangarShowcase(false);
    this.menuOverlayEl.classList.remove('hangar-mode');
    this.menuOverlayEl.classList.add('hidden');
    this.hudLayerEl.classList.remove('hidden');
  }

  private syncHangarCameraMode(): void {
    const isHangar = this.inMenu && this.activeTab === 'hangar';
    this.menuOverlayEl.classList.toggle('hangar-mode', isHangar);
    this.cameraSys.setHangarShowcase(isHangar);
  }

  public showToast(message: string, icon?: IconName): void {
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.innerHTML = `${icon ? iconSvg(icon, 13) : ''}<span>${message}</span>`;
    this.toastStackEl.appendChild(el);
    window.setTimeout(() => el.remove(), 2700);
  }

  public getHudMode(): HudModeId {
    return this.hudMode;
  }

  public setHudMode(m: HudModeId): void {
    this.hudMode = HUD_MODES.includes(m) ? m : 'minimal';
    this.applyHudModeLayout();
  }

  /** Reflects the HUD mode on the HUD layer so CSS can slim the top bar in
   * minimal/cinema modes (only essential buttons stay visible). */
  private applyHudModeLayout(): void {
    if (this.hudLayerEl) this.hudLayerEl.dataset.hudMode = this.hudMode;
  }

  public cycleHudMode(): void {
    const idx = HUD_MODES.indexOf(this.hudMode);
    this.hudMode = HUD_MODES[(idx + 1) % HUD_MODES.length];
    this.applyHudModeLayout();
    this.hooks.onPersistSettings?.();
    const labels: Record<HudModeId, string> = {
      tactical: 'HUD: Tactical',
      standard: 'HUD: Standard',
      minimal: 'HUD: Minimal',
      immersive: 'HUD: Cinema',
    };
    this.showToast(labels[this.hudMode], 'eye');
  }

  public handleControllerMenuNav(nav: MenuNavActions): void {
    if (!this.inMenu) return;

    if (nav.back && this.hasStartedOnce) {
      this.audio.playUiChime();
      this.closeMenu();
      this.hooks.onResumeFlight();
      return;
    }

    if (nav.prevTab || nav.nextTab) {
      const idx = MENU_TABS.indexOf(this.activeTab);
      const nextIdx = (idx + (nav.nextTab ? 1 : -1) + MENU_TABS.length) % MENU_TABS.length;
      this.activeTab = MENU_TABS[nextIdx];
      this.focusedCardIdx = 0;
      this.audio.playUiChime();
      document.querySelectorAll('.nav-tab-btn').forEach((b) => {
        b.classList.toggle('active', (b as HTMLElement).dataset.tab === this.activeTab);
      });
      this.syncHangarCameraMode();
      this.renderMenuDetail();
      this.highlightMenuFocus();
      return;
    }

    const focusables = Array.from(
      this.menuDetailEl.querySelectorAll<HTMLElement>('.choice-card, .pill-btn')
    );
    if (focusables.length === 0) return;

    if (nav.down || nav.right) {
      this.focusedCardIdx = (this.focusedCardIdx + 1) % focusables.length;
      this.audio.playUiChime();
      this.highlightMenuFocus();
    } else if (nav.up || nav.left) {
      this.focusedCardIdx = (this.focusedCardIdx - 1 + focusables.length) % focusables.length;
      this.audio.playUiChime();
      this.highlightMenuFocus();
    } else if (nav.confirm) {
      const target = focusables[this.focusedCardIdx];
      if (target) {
        this.audio.unlockAndStart();
        target.click();
      }
    }
  }

  private highlightMenuFocus(): void {
    const list = Array.from(
      this.menuDetailEl.querySelectorAll<HTMLElement>('.choice-card, .pill-btn')
    );
    list.forEach((el, i) => {
      const active = i === this.focusedCardIdx;
      el.classList.toggle('gp-focus', active);
      if (active) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  public async enterOrToggleFullscreenLandscape(forceEnterOnly = false): Promise<void> {
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    const isFs = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);

    if (isFs && !forceEnterOnly) {
      if (document.exitFullscreen) await document.exitFullscreen().catch(() => {});
      else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen().catch(() => {});
      return;
    }

    try {
      if (docEl.requestFullscreen) await docEl.requestFullscreen({ navigationUI: 'hide' });
      else if (docEl.webkitRequestFullscreen) await docEl.webkitRequestFullscreen();
    } catch {
      // Ignore
    }

    try {
      const scr = screen as unknown as {
        orientation?: { lock?: (mode: string) => Promise<void> };
      };
      if (scr.orientation?.lock) {
        await scr.orientation
          .lock('landscape')
          .catch(() => scr.orientation?.lock?.('landscape-primary'));
      }
    } catch {
      // Ignore
    }
  }

  private bindFullscreenSync(): void {
    const syncLabels = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      const isFs = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      this.menuInlineFsBtn.innerHTML = isFs
        ? `${iconSvg('exit-fullscreen', 13)}<span>Exit</span>`
        : `${iconSvg('fullscreen', 13)}<span>Full</span>`;
      this.hudFsBtn.innerHTML = isFs
        ? iconSvg('exit-fullscreen', 13)
        : iconSvg('fullscreen', 13);
    };
    document.addEventListener('fullscreenchange', syncLabels);
    document.addEventListener('webkitfullscreenchange', syncLabels);
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="toast-stack" id="toast-stack"></div>

      <div class="vista-banner hidden" id="vista-banner">
        <h3 id="vista-title"></h3>
        <p id="vista-sub"></p>
      </div>

      <!-- Command Menu Overlay -->
      <div class="menu-overlay" id="menu-overlay">
        <div class="menu-sidebar">
          <div>
            <div class="brand-eyebrow">GHIBLI-SUNLIT 3D AVIATION</div>
            <h1 class="brand-title">DREAM FLIGHT</h1>
            <p class="brand-subtitle">
              Sunlit island skies, soft clouds &amp; gentle flying — fighters, airliners &amp; island hoppers.
            </p>
          </div>

          <div class="cta-row">
            <button class="primary-btn" id="btn-start-resume">Start Flight</button>
            <button class="fs-cta-btn" id="btn-menu-fs-inline" title="Fullscreen Landscape">
              ${iconSvg('fullscreen', 13)}<span>Full</span>
            </button>
          </div>

          <div class="menu-nav-list" id="menu-tabs">
            <button class="nav-tab-btn active" data-tab="operations">${iconSvg('plane', 13)}<span>Flights &amp; Missions</span></button>
            <button class="nav-tab-btn" data-tab="hangar">${iconSvg('sliders', 13)}<span>Aircraft Hangar</span></button>
            <button class="nav-tab-btn" data-tab="map">${iconSvg('map', 13)}<span>World Map</span></button>
            <button class="nav-tab-btn" data-tab="flight_sys">${iconSvg('crosshair', 13)}<span>Flight Physics &amp; AP</span></button>
            <button class="nav-tab-btn" data-tab="weather">${iconSvg('cloud-sun', 13)}<span>Atmosphere &amp; Weather</span></button>
            <button class="nav-tab-btn" data-tab="controls">${iconSvg('gamepad', 13)}<span>Controls &amp; Input</span></button>
            <button class="nav-tab-btn" data-tab="graphics">${iconSvg('eye', 13)}<span>Graphics &amp; Performance</span></button>
            <button class="nav-tab-btn" data-tab="logbook">${iconSvg('trophy', 13)}<span>Logbook &amp; Audio</span></button>
          </div>

          <div class="sidebar-footer">
            <div id="sidebar-status-txt">Ready for departure</div>
            <div>Sunlit skies · Soft clouds · 7 aircraft</div>
            <button class="pill-btn hidden" id="btn-pwa-install">${iconSvg('download', 12)}<span>Install Offline App</span></button>
          </div>
        </div>

        <div class="menu-detail-panel" id="menu-detail"></div>
      </div>

      <!-- Quick In-Flight Interactive World Map Modal (Key M) -->
      <div class="inflight-map-modal hidden" id="inflight-map-modal">
        <div class="panel-header" style="margin-bottom:4px;padding-bottom:6px">
          <div>
            <span class="panel-title">Archipelago Chart</span>
            <span class="panel-sub" style="margin-left:10px">Tap an airbase to set a Direct-To route · Drag to pan · Scroll to zoom</span>
          </div>
          <div class="pill-row">
            <button class="pill-btn" id="btn-modal-zoom-in">+ Zoom</button>
            <button class="pill-btn" id="btn-modal-zoom-out">- Zoom</button>
            <button class="pill-btn" id="btn-modal-center">Center Aircraft</button>
            <button class="pill-btn active" id="btn-modal-close">Close [M]</button>
          </div>
        </div>
        <div class="world-map-wrap" style="flex:1;height:auto">
          <canvas class="world-map-canvas" id="inflight-map-canvas"></canvas>
        </div>
      </div>

      <!-- HUD -->
      <div class="hud-layer hidden" id="hud-layer">
        <canvas id="hud-canvas"></canvas>
        <div class="minimap-hitbox" id="minimap-hitbox" title="Open World Map (M)"></div>

        <div class="hud-topbar">
          <div class="hud-telemetry-strip" id="hud-top-telemetry">
            <span id="hud-top-txt">Dream Flight · ready for takeoff</span>
            <span class="fps-badge" id="hud-fps-txt">60 FPS</span>
          </div>

          <div class="hud-btn-strip">
            <button class="hud-icon-btn hud-essential" id="btn-hud-map" title="World Map (M)">${iconSvg('map', 13)}<span>MAP</span><span class="control-hint">M</span></button>
            <button class="hud-icon-btn" id="btn-hud-ap" title="Autopilot (O)"><span>AP</span><span class="control-hint">O</span></button>
            <button class="hud-icon-btn" id="btn-hud-flaps" title="Flaps (L)"><span>FLP 0</span><span class="control-hint">L</span></button>
            <button class="hud-icon-btn" id="btn-hud-gear" title="Landing Gear (G)"><span>GEAR DN</span><span class="control-hint">G</span></button>
            <button class="hud-icon-btn hud-essential" id="btn-hud-cam" title="Switch Camera (C)">${iconSvg('camera', 13)}<span class="control-hint">C</span></button>
            <button class="hud-icon-btn hud-hide-narrow" id="btn-hud-weather" title="Cycle Weather (V)">${iconSvg('cloud-sun', 13)}<span class="control-hint">V</span></button>
            <button class="hud-icon-btn hud-hide-narrow" id="btn-hud-mode" title="HUD Mode (H)">${iconSvg('eye', 13)}<span class="control-hint">H</span></button>
            <button class="hud-icon-btn hud-hide-narrow" id="btn-hud-reset" title="Recover Aircraft">${iconSvg('reset', 13)}</button>
            <button class="hud-icon-btn" id="btn-hud-fs" title="Full Screen">${iconSvg('fullscreen', 13)}</button>
            <button class="hud-icon-btn hud-essential" id="btn-hud-pause" title="Command Menu (Esc / P)">${iconSvg('menu', 13)}</button>
          </div>
        </div>

        <div class="diag-overlay hidden" id="diag-overlay"></div>

        <!-- Mobile Multi-Touch Flight Cockpit -->
        <div class="touch-controls-wrap" id="touch-wrap">
          <div class="touch-left-cluster">
            <div class="touch-joystick-zone" id="joy-zone">
              <div class="joy-cross-h"></div>
              <div class="joy-cross-v"></div>
              <div class="touch-joystick-knob" id="joy-knob"></div>
            </div>
            <div class="touch-rudder-row">
              <button class="touch-mini-btn" id="btn-touch-yaw-l">YAW L</button>
              <button class="touch-mini-btn" id="btn-touch-yaw-r">YAW R</button>
            </div>
          </div>

          <div class="touch-right-cluster">
            <div class="touch-combat-grid">
              <button class="touch-tac-btn msl-btn" id="btn-touch-msl">MSL</button>
              <button class="touch-tac-btn gun-btn" id="btn-touch-gun">GUN</button>
              <button class="touch-tac-btn ab-btn" id="btn-touch-ab">THR+</button>
              <button class="touch-tac-btn" id="btn-touch-flr">FLR</button>
            </div>
            <div class="touch-flight-row">
              <button class="touch-tac-btn" id="btn-touch-brk">BRK</button>
              <button class="touch-tac-btn" id="btn-touch-cam">CAM</button>
            </div>
            <div class="touch-throttle-track" id="thr-track">
              <div class="touch-throttle-fill" id="thr-fill"></div>
              <div class="touch-throttle-label">
                <span>AB</span>
                <span id="thr-pct-lbl">72%</span>
                <span>IDLE</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.toastStackEl = document.getElementById('toast-stack')!;
    this.bannerEl = document.getElementById('vista-banner')!;
    this.bannerTitleEl = document.getElementById('vista-title')!;
    this.bannerSubEl = document.getElementById('vista-sub')!;

    this.menuOverlayEl = document.getElementById('menu-overlay')!;
    this.menuDetailEl = document.getElementById('menu-detail')!;
    this.primaryResumeBtn = document.getElementById('btn-start-resume') as HTMLButtonElement;
    this.menuInlineFsBtn = document.getElementById('btn-menu-fs-inline') as HTMLButtonElement;
    this.pwaInstallBtn = document.getElementById('btn-pwa-install') as HTMLButtonElement;

    this.hudLayerEl = document.getElementById('hud-layer')!;
    this.applyHudModeLayout();
    this.hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement;
    this.hudCtx = this.hudCanvas.getContext('2d')!;
    this.hudTopTelemetryEl = document.getElementById('hud-top-txt')!;
    this.hudGearBtn = document.getElementById('btn-hud-gear') as HTMLButtonElement;
    this.hudFlapBtn = document.getElementById('btn-hud-flaps') as HTMLButtonElement;
    this.hudApBtn = document.getElementById('btn-hud-ap') as HTMLButtonElement;
    this.hudFsBtn = document.getElementById('btn-hud-fs') as HTMLButtonElement;
    this.diagOverlayEl = document.getElementById('diag-overlay')!;

    this.inflightMapModalEl = document.getElementById('inflight-map-modal')!;
    this.inflightMapCanvas = document.getElementById('inflight-map-canvas') as HTMLCanvasElement;
    this.bindInteractiveMapCanvas(this.inflightMapCanvas, false);

    this.touchWrapEl = document.getElementById('touch-wrap')!;
    this.joyZoneEl = document.getElementById('joy-zone')!;
    this.joyKnobEl = document.getElementById('joy-knob')!;
    this.thrFillEl = document.getElementById('thr-fill')!;
    this.thrPctLabelEl = document.getElementById('thr-pct-lbl')!;

    const handleFs = () => {
      this.audio.unlockAndStart();
      this.audio.playUiChime(true);
      this.enterOrToggleFullscreenLandscape(false);
    };
    this.menuInlineFsBtn.addEventListener('click', handleFs);
    this.hudFsBtn.addEventListener('click', handleFs);

    this.pwaInstallBtn.addEventListener('click', async () => {
      const ok = await this.installer.promptPwaInstall();
      if (ok) {
        this.showToast('Installed for offline play', 'check');
        this.pwaInstallBtn.classList.add('hidden');
      }
    });

    this.primaryResumeBtn.addEventListener('click', () => {
      this.audio.unlockAndStart();
      this.audio.playUiChime(true);
      if (this.hasStartedOnce) {
        this.closeMenu();
        this.hooks.onResumeFlight();
      } else {
        this.closeMenu();
        this.hooks.onStartFlight(this.gameplay.getMode());
      }
    });

    document.getElementById('menu-tabs')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('.nav-tab-btn') as HTMLButtonElement | null;
      if (!btn) return;
      this.audio.unlockAndStart();
      this.audio.playUiChime();
      this.activeTab = btn.dataset.tab as MenuTab;
      this.focusedCardIdx = 0;
      document
        .querySelectorAll('.nav-tab-btn')
        .forEach((b) => b.classList.toggle('active', b === btn));
      this.syncHangarCameraMode();
      this.renderMenuDetail();
    });

    document.getElementById('minimap-hitbox')!.addEventListener('click', () => {
      this.audio.playUiChime();
      this.toggleInflightMap();
    });
    document.getElementById('btn-hud-map')!.addEventListener('click', () => {
      this.audio.playUiChime();
      this.toggleInflightMap();
    });
    document.getElementById('btn-modal-close')!.addEventListener('click', () => {
      this.toggleInflightMap();
    });
    document.getElementById('btn-modal-zoom-in')!.addEventListener('click', () => {
      this.mapZoom = Math.min(3.8, this.mapZoom * 1.3);
    });
    document.getElementById('btn-modal-zoom-out')!.addEventListener('click', () => {
      this.mapZoom = Math.max(0.55, this.mapZoom / 1.3);
    });
    document.getElementById('btn-modal-center')!.addEventListener('click', () => {
      this.mapPanX = this.physics.telemetry.position.x;
      this.mapPanZ = this.physics.telemetry.position.z;
    });

    this.hudApBtn.addEventListener('click', () => {
      this.audio.playUiChime(true);
      this.input.triggerUiAction('toggleAutopilot');
    });
    this.hudFlapBtn.addEventListener('click', () => {
      this.audio.playServoClunk();
      this.input.triggerUiAction('cycleFlaps');
    });
    this.hudGearBtn.addEventListener('click', () => {
      this.audio.playServoClunk();
      this.input.triggerUiAction('toggleGear');
    });
    document.getElementById('btn-hud-cam')!.addEventListener('click', () => {
      this.audio.playUiChime();
      const next = this.cameraSys.cycleMode();
      this.showToast(`Camera: ${CAMERA_LABELS[next]}`, 'camera');
    });
    document.getElementById('btn-hud-weather')!.addEventListener('click', () => {
      this.audio.playUiChime();
      this.hooks.onCycleWeather();
    });
    document.getElementById('btn-hud-mode')!.addEventListener('click', () => {
      this.audio.playUiChime();
      this.cycleHudMode();
    });
    document.getElementById('btn-hud-reset')!.addEventListener('click', () => {
      this.audio.playUiChime();
      this.input.triggerUiAction('resetAircraft');
      this.showToast('Aircraft recovered & stabilized', 'reset');
    });
    document.getElementById('btn-hud-pause')!.addEventListener('click', () => {
      this.audio.playUiChime();
      this.openMenu(true);
    });
  }

  private bindTouchControls(): void {
    let joyPointerId: number | null = null;
    const maxRadius = 48;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = this.joyZoneEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      this.joyKnobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.input.touchStickX = dx / maxRadius;
      this.input.touchStickY = dy / maxRadius;
      this.input.notifyTouchUsed();
    };

    this.joyZoneEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlockAndStart();
      joyPointerId = e.pointerId;
      this.joyZoneEl.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    this.joyZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.stopPropagation();
      updateStick(e.clientX, e.clientY);
    });
    const resetStick = (e: PointerEvent) => {
      if (e.pointerId !== joyPointerId) return;
      joyPointerId = null;
      this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
      this.input.touchStickX = 0;
      this.input.touchStickY = 0;
    };
    this.joyZoneEl.addEventListener('pointerup', resetStick);
    this.joyZoneEl.addEventListener('pointercancel', resetStick);

    const bindHoldYaw = (btnId: string, dir: number) => {
      const btn = document.getElementById(btnId)!;
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.audio.unlockAndStart();
        this.input.touchYaw = dir;
        this.input.notifyTouchUsed();
        btn.classList.add('active');
      });
      const rel = () => {
        if (this.input.touchYaw === dir) this.input.touchYaw = 0;
        btn.classList.remove('active');
      };
      btn.addEventListener('pointerup', rel);
      btn.addEventListener('pointercancel', rel);
      btn.addEventListener('pointerleave', rel);
    };
    bindHoldYaw('btn-touch-yaw-l', -0.85);
    bindHoldYaw('btn-touch-yaw-r', 0.85);

    // Tactical Mobile Combat & Flight Buttons
    document.getElementById('btn-touch-msl')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlockAndStart();
      this.input.triggerUiAction('fireMissile');
      this.input.notifyTouchUsed();
    });

    const gunBtn = document.getElementById('btn-touch-gun')!;
    gunBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlockAndStart();
      this.input.touchCannonHold = true;
      this.input.notifyTouchUsed();
      gunBtn.classList.add('active');
    });
    const relGun = () => {
      this.input.touchCannonHold = false;
      gunBtn.classList.remove('active');
    };
    gunBtn.addEventListener('pointerup', relGun);
    gunBtn.addEventListener('pointercancel', relGun);
    gunBtn.addEventListener('pointerleave', relGun);

    const abBtn = document.getElementById('btn-touch-ab')!;
    abBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlockAndStart();
      this.input.touchAfterburner = true;
      this.input.notifyTouchUsed();
      abBtn.classList.add('active');
    });
    const relAb = () => {
      this.input.touchAfterburner = false;
      abBtn.classList.remove('active');
    };
    abBtn.addEventListener('pointerup', relAb);
    abBtn.addEventListener('pointercancel', relAb);
    abBtn.addEventListener('pointerleave', relAb);

    document.getElementById('btn-touch-flr')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlockAndStart();
      this.input.triggerUiAction('deployFlare');
      this.input.notifyTouchUsed();
    });

    const brkBtn = document.getElementById('btn-touch-brk')!;
    brkBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.input.touchAirbrake = true;
      this.input.notifyTouchUsed();
      brkBtn.classList.add('active');
    });
    const relBrk = () => {
      this.input.touchAirbrake = false;
      brkBtn.classList.remove('active');
    };
    brkBtn.addEventListener('pointerup', relBrk);
    brkBtn.addEventListener('pointercancel', relBrk);
    brkBtn.addEventListener('pointerleave', relBrk);

    document.getElementById('btn-touch-cam')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const next = this.cameraSys.cycleMode();
      this.showToast(`Camera: ${CAMERA_LABELS[next]}`, 'camera');
    });

    // Vertical Throttle Slider
    const thrTrack = document.getElementById('thr-track')!;
    let thrPid: number | null = null;
    const setThr = (clientY: number) => {
      const rect = thrTrack.getBoundingClientRect();
      const pct = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      this.input.touchThrottleDirect = pct;
      this.input.notifyTouchUsed();
    };
    thrTrack.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlockAndStart();
      thrPid = e.pointerId;
      thrTrack.setPointerCapture(e.pointerId);
      setThr(e.clientY);
    });
    thrTrack.addEventListener('pointermove', (e) => {
      if (e.pointerId === thrPid) {
        e.stopPropagation();
        setThr(e.clientY);
      }
    });
    thrTrack.addEventListener('pointerup', (e) => {
      if (e.pointerId === thrPid) thrPid = null;
    });
  }

  private bindInteractiveMapCanvas(canvas: HTMLCanvasElement, allowDeployInMenu: boolean): void {
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.hypot(dx, dy) > 4) moved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      const rect = canvas.getBoundingClientRect();
      const metersPerPx = 46000 / (Math.min(rect.width, rect.height) * this.mapZoom);
      this.mapPanX -= dx * metersPerPx;
      this.mapPanZ -= dy * metersPerPx;
    });

    canvas.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      if (!moved) {
        const rect = canvas.getBoundingClientRect();
        const cx = e.clientX - rect.left - rect.width * 0.5;
        const cy = e.clientY - rect.top - rect.height * 0.5;
        const metersPerPx = 46000 / (Math.min(rect.width, rect.height) * this.mapZoom);
        const wx = this.mapPanX + cx * metersPerPx;
        const wz = this.mapPanZ + cy * metersPerPx;

        for (const ab of ISLAND_AIRBASES) {
          if (Math.hypot(wx - ab.centerX, wz - ab.centerZ) < Math.max(1800, ab.islandRadius * 0.55)) {
            this.audio.playUiChime(true);
            if (allowDeployInMenu && e.shiftKey) {
              this.hooks.onDeployAtAirbase(ab.id);
              this.showToast(`Departure set: ${ab.icao} (${ab.country})`, 'plane');
            } else {
              this.hooks.onSetNavDestination(ab.id);
              this.showToast(`Direct-To Route: ${ab.icao} · ${ab.name}`, 'map');
            }
            if (this.inMenu && this.activeTab === 'map') this.renderMenuDetail();
            break;
          }
        }
      }
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        this.mapZoom = Math.max(0.55, Math.min(3.8, this.mapZoom * factor));
      },
      { passive: false }
    );
  }

  private drawArchipelagoMapOnCanvas(
    canvas: HTMLCanvasElement,
    telem: FlightTelemetry,
    gp: GameplayStatus,
    combat: CombatHudSnapshot | null
  ): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep maritime chart background
    ctx.fillStyle = '#0a2038';
    ctx.fillRect(0, 0, w, h);

    const scale = (Math.min(w, h) * this.mapZoom) / 46000;
    const toScreen = (wx: number, wz: number): [number, number] => [
      w * 0.5 + (wx - this.mapPanX) * scale,
      h * 0.5 + (wz - this.mapPanZ) * scale,
    ];

    // Coordinate Grid (5 km tactical grid lines)
    ctx.strokeStyle = 'rgba(124, 196, 255, 0.10)';
    ctx.lineWidth = 1;
    for (let g = -25000; g <= 25000; g += 5000) {
      const [sx] = toScreen(g, 0);
      const [, sz] = toScreen(0, g);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, sz);
      ctx.lineTo(w, sz);
      ctx.stroke();
    }

    // Biome colors for the 6 procedural islands
    const biomeFill: Record<string, string> = {
      tropical_bengal: 'rgba(22, 101, 52, 0.72)',
      volcanic_fuji: 'rgba(51, 65, 85, 0.78)',
      arctic_fjord: 'rgba(148, 163, 184, 0.65)',
      mediterranean: 'rgba(180, 132, 78, 0.68)',
      arid_redrock: 'rgba(154, 52, 18, 0.70)',
      pacific_emerald: 'rgba(21, 128, 61, 0.74)',
      open_ocean: 'rgba(56, 189, 248, 0.35)',
    };

    for (const ab of ISLAND_AIRBASES) {
      const [ix, iz] = toScreen(ab.centerX, ab.centerZ);
      const rPx = Math.max(8, ab.islandRadius * 0.85 * scale);

      if (!ab.isCarrier) {
        // Shallow reef halo + island topography contour rings
        ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
        ctx.beginPath();
        ctx.arc(ix, iz, rPx * 1.15, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = biomeFill[ab.biome] || 'rgba(30,64,40,0.7)';
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(ix, iz, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.arc(ix, iz, rPx * 0.55, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Runway orientation bar
      const [rx, rz] = toScreen(ab.runwayCenter.x, ab.runwayCenter.z);
      const rLen = Math.max(9, ab.runwayLength * scale * 1.35);
      const rad = THREE.MathUtils.degToRad(ab.runwayHeadingDeg);
      const dx = Math.sin(rad) * rLen * 0.5;
      const dz = -Math.cos(rad) * rLen * 0.5;

      ctx.strokeStyle = ab.isCarrier ? '#ffe09e' : '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(rx - dx, rz - dz);
      ctx.lineTo(rx + dx, rz + dz);
      ctx.stroke();

      // ICAO & Country label (carrier destination may carry the fictional
      // DFC-01 display code instead of the registry ICAO — see GameplayManager)
      const isDest =
        gp.navWaypointIcao === ab.icao ||
        (ab.isCarrier === true && gp.navWaypointIcao === 'DFC-01');
      ctx.fillStyle = isDest ? '#7cc4ff' : '#e2e8f0';
      ctx.font = 'bold 11px Inter, system-ui, sans-serif';
      ctx.fillText(`${ab.icao} · ${ab.country}`, rx + 10, rz - 6);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px sans-serif';
      ctx.fillText(ab.name, rx + 10, rz + 7);
    }

    // Active Navigation Route Vector
    const [px, pz] = toScreen(telem.position.x, telem.position.z);
    if (gp.navWaypointPos) {
      const [wx, wz] = toScreen(gp.navWaypointPos.x, gp.navWaypointPos.z);
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = '#7cc4ff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px, pz);
      ctx.lineTo(wx, wz);
      ctx.stroke();
      ctx.restore();
    }

    // Breadcrumb flight path trail
    if (this.flightBreadcrumb.length > 1) {
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < this.flightBreadcrumb.length; i++) {
        const [bx, bz] = toScreen(this.flightBreadcrumb[i][0], this.flightBreadcrumb[i][1]);
        if (i === 0) ctx.moveTo(bx, bz);
        else ctx.lineTo(bx, bz);
      }
      ctx.stroke();
    }

    // AI Air Traffic & Hostile Radar Contacts
    if (combat) {
      for (const c of combat.contacts) {
        const [cx, cz] = toScreen(c.position.x, c.position.z);
        ctx.fillStyle = c.isFriendly ? '#7cc4ff' : '#fda4af';
        ctx.beginPath();
        ctx.arc(cx, cz, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player Aircraft Chevron
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(THREE.MathUtils.degToRad(telem.headingDeg));
    ctx.fillStyle = '#6ee7b7';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Map Telemetry Overlay Footer
    const etaStr =
      gp.navEtaSec !== null
        ? `${Math.floor(gp.navEtaSec / 60)}m ${gp.navEtaSec % 60}s`
        : '--';
    ctx.fillStyle = 'rgba(9, 22, 46, 0.85)';
    ctx.fillRect(8, h - 28, Math.min(w - 16, 480), 20);
    ctx.fillStyle = '#cbe6ff';
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.fillText(
      `POS ${telem.latitudeDeg.toFixed(3)}°N ${telem.longitudeDeg.toFixed(3)}°E  |  DEST ${gp.navWaypointIcao} ${(gp.navDistanceM / 1000).toFixed(1)} KM  |  BRG ${String(gp.navBearingDeg).padStart(3, '0')}°  |  ETA ${etaStr}`,
      14,
      h - 14
    );
  }

  public renderMenuDetail(): void {
    const diag = this.hooks.getDiagnostics();
    const statusEl = document.getElementById('sidebar-status-txt');
    if (statusEl) {
      statusEl.textContent = `${MISSIONS.length} missions · 7 aircraft · 6 islands + carrier`;
    }

    if (this.installer.canPromptPwaInstall()) {
      this.pwaInstallBtn.classList.remove('hidden');
    }

    if (this.activeTab === 'operations') {
      const activeMode = this.gameplay.getMode();
      const depId = this.gameplay.getSelectedDeparture();
      const dstId = this.gameplay.getSelectedDestination();
      const savedFlight = loadSavedFlightState();
      const profile = this.hooks.getPilotProfile();

      const filteredMissions = MISSIONS.map((m, idx) => ({ m, idx })).filter(
        ({ m }) => this.missionCatFilter === 'all' || m.category === this.missionCatFilter
      );

      this.menuDetailEl.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-title">Flights &amp; Missions</div>
            <div class="panel-sub">Free flight across the islands, or fly a structured mission</div>
          </div>
          <div class="pill-row">
            <button class="pill-btn" id="btn-save-flight">Save Current Flight</button>
            ${
              savedFlight
                ? `<button class="pill-btn active" id="btn-load-flight">Resume Saved (${AIRCRAFT_SPECS[savedFlight.aircraft]?.name || savedFlight.aircraft})</button>`
                : ''
            }
          </div>
        </div>

        <div class="sec-label">1 · Flight mode</div>
        <div class="card-grid">
          ${(Object.keys(GAMEPLAY_MODE_INFO) as GameplayModeId[])
            .map(
              (mId) => `
            <button class="choice-card ${activeMode === mId ? 'selected' : ''}" data-mode="${mId}">
              <div class="card-top">
                <span class="card-title">${GAMEPLAY_MODE_INFO[mId].title}</span>
                <span class="card-tag">${mId === 'combat_patrol' ? 'COMBAT' : 'MODE'}</span>
              </div>
              <div class="card-desc">${GAMEPLAY_MODE_INFO[mId].subtitle}</div>
            </button>
          `
            )
            .join('')}
        </div>

        <div class="sec-label">2 · Free flight departure, destination &amp; start</div>
        <div class="pill-row" style="margin-bottom:8px">
          <button class="pill-btn ${!this.gameplay.isFreeFlightAirborneStart() ? 'active' : ''}" id="btn-start-ground">Runway Takeoff Start</button>
          <button class="pill-btn ${this.gameplay.isFreeFlightAirborneStart() ? 'active' : ''}" id="btn-start-air">Airborne Cruise Start</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">
          <div>
            <div style="font-size:11px;color:var(--txt-muted);margin-bottom:4px">Departure Airbase / Carrier:</div>
            <div class="pill-row">
              ${ISLAND_AIRBASES.map(
                (ab) =>
                  `<button class="pill-btn ${depId === ab.id ? 'active' : ''}" data-dep="${ab.id}" title="${ab.name} (${ab.country})">${ab.icao}</button>`
              ).join('')}
            </div>
          </div>
          <div>
            <div style="font-size:11px;color:var(--txt-muted);margin-bottom:4px">Navigation Destination:</div>
            <div class="pill-row">
              ${ISLAND_AIRBASES.map(
                (ab) =>
                  `<button class="pill-btn ${dstId === ab.id ? 'active' : ''}" data-dst="${ab.id}" title="${ab.name} (${ab.country})">${ab.icao}</button>`
              ).join('')}
            </div>
          </div>
        </div>

        <div class="sec-label">3 · Missions &amp; operations (${MISSIONS.length} total)</div>
        <div class="pill-row" style="margin-bottom:10px">
          ${(['all', 'combat', 'civil', 'training', 'special'] as const)
            .map(
              (cat) =>
                `<button class="pill-btn ${this.missionCatFilter === cat ? 'active' : ''}" data-mcat="${cat}">${cat.toUpperCase()}</button>`
            )
            .join('')}
        </div>
        <div class="card-grid">
          ${filteredMissions
            .map(({ m, idx }) => {
              const done = profile.missionsCompleted.includes(m.id);
              const best = profile.bestMissionScores[m.id];
              const survBest =
                m.kind === 'survival_waves' ? this.gameplay.getSurvivalBest() : null;
              return `
              <button class="choice-card ${this.gameplay.getActiveMissionIndex() === idx && activeMode === 'missions' ? 'selected' : ''}" data-mission-idx="${idx}">
                <div class="card-top">
                  <span class="card-title">${idx + 1}. ${m.title}</span>
                  <span class="card-tag">${done ? `DONE · ${best || ''}` : m.difficulty}</span>
                </div>
                <div class="card-desc">${m.briefing}</div>
                <div style="margin-top:6px;font-size:10px;color:var(--acc-cyan)">
                  AIRFRAME: ${AIRCRAFT_SPECS[m.recommendedAircraft].name} · BASE: ${m.departureBase.toUpperCase()}
                  ${survBest ? ` · BEST: WAVE ${survBest.wave} · SCORE ${survBest.score}` : ''}
                </div>
              </button>
            `;
            })
            .join('')}
        </div>
      `;

      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-mode]').forEach((el) => {
        el.addEventListener('click', () => {
          const m = el.dataset.mode as GameplayModeId;
          this.audio.playUiChime(true);
          this.closeMenu();
          this.hooks.onStartFlight(m);
        });
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-dep]').forEach((el) => {
        el.addEventListener('click', () => {
          this.hooks.onDeployAtAirbase(el.dataset.dep as IslandId);
          this.renderMenuDetail();
        });
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-dst]').forEach((el) => {
        el.addEventListener('click', () => {
          this.hooks.onSetNavDestination(el.dataset.dst as IslandId);
          this.renderMenuDetail();
        });
      });
      document.getElementById('btn-start-ground')?.addEventListener('click', () => {
        this.gameplay.setFreeFlightAirborneStart(false);
        this.renderMenuDetail();
      });
      document.getElementById('btn-start-air')?.addEventListener('click', () => {
        this.gameplay.setFreeFlightAirborneStart(true);
        this.renderMenuDetail();
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-mcat]').forEach((el) => {
        el.addEventListener('click', () => {
          this.missionCatFilter = el.dataset.mcat as 'all' | MissionCategory;
          this.renderMenuDetail();
        });
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-mission-idx]').forEach((el) => {
        el.addEventListener('click', () => {
          const idx = Number(el.dataset.missionIdx);
          this.gameplay.setActiveMissionIndex(idx);
          this.audio.playUiChime(true);
          this.closeMenu();
          this.hooks.onStartFlight('missions');
        });
      });
      document.getElementById('btn-save-flight')?.addEventListener('click', () => {
        this.hooks.onSaveCurrentFlight();
        this.showToast('Flight state saved locally', 'check');
        this.renderMenuDetail();
      });
      document.getElementById('btn-load-flight')?.addEventListener('click', () => {
        if (savedFlight) {
          this.closeMenu();
          this.hooks.onRestoreSavedFlight(savedFlight);
        }
      });
      return;
    }

    if (this.activeTab === 'hangar') {
      const curId = this.hooks.getActiveAircraft();
      const curSpec = AIRCRAFT_SPECS[curId];
      const curLiv = this.hooks.getActiveLivery();
      const list = AIRCRAFT_ORDER.filter(
        (id) => this.hangarCatFilter === 'all' || AIRCRAFT_SPECS[id].category === this.hangarCatFilter
      );
      const topSpeed = curSpec.hasAfterburner ? curSpec.afterburnerMaxKts : curSpec.maxSpeedKts;

      this.menuDetailEl.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-title">Aircraft Hangar</div>
            <div class="panel-sub">Drag the center view to orbit 360° · Scroll to zoom</div>
          </div>
        </div>

        <div class="pill-row" style="margin-bottom:10px">
          ${(['all', 'fighter', 'commercial', 'prop'] as const)
            .map(
              (c) =>
                `<button class="pill-btn ${this.hangarCatFilter === c ? 'active' : ''}" data-hcat="${c}">${c.toUpperCase()}</button>`
            )
            .join('')}
        </div>

        <div style="display:flex;flex-direction:column;gap:6px">
          ${list
            .map((id) => {
              const s = AIRCRAFT_SPECS[id];
              return `
              <button class="choice-card ${id === curId ? 'selected' : ''}" data-ac="${id}">
                <div class="card-top">
                  <span class="card-title">${s.name}</span>
                  <span class="card-tag">${s.hasAfterburner ? `${s.afterburnerMaxKts} KT AB` : `${s.maxSpeedKts} KT`}</span>
                </div>
                <div class="card-desc">${s.subtitle}</div>
              </button>
            `;
            })
            .join('')}
        </div>

        <div class="sec-label">Livery &amp; colours</div>
        <div class="pill-row">
          ${(Object.keys(LIVERY_PALETTES) as LiveryId[])
            .map(
              (lId) =>
                `<button class="pill-btn ${curLiv === lId ? 'active' : ''}" data-liv="${lId}">${LIVERY_PALETTES[lId].label}</button>`
            )
            .join('')}
        </div>

        <div class="spec-bars">
          <div style="font-size:11.5px;color:#fff;font-weight:600">${curSpec.name} — ${curSpec.roleTag}</div>
          <div style="font-size:11px;color:var(--txt-muted);margin-bottom:4px">${curSpec.description}</div>
          <div class="spec-row"><span>MAX SPD</span><div class="spec-track"><div class="spec-fill" style="width:${Math.min(100, (topSpeed / 1300) * 100)}%"></div></div><span>${topSpeed} KT</span></div>
          <div class="spec-row"><span>AGILITY</span><div class="spec-track"><div class="spec-fill" style="width:${Math.min(100, (curSpec.rollRate / 3.6) * 100)}%"></div></div><span>${curSpec.maxG.toFixed(1)} G</span></div>
          <div class="spec-row"><span>STALL</span><div class="spec-track"><div class="spec-fill" style="width:${Math.min(100, (curSpec.stallSpeedKts / 140) * 100)}%"></div></div><span>${curSpec.stallSpeedKts} KT</span></div>
          <div class="spec-row"><span>MASS</span><div class="spec-track"><div class="spec-fill" style="width:${Math.min(100, (curSpec.massKg / 60000) * 100)}%"></div></div><span>${(curSpec.massKg / 1000).toFixed(1)} T</span></div>
          <div class="spec-row"><span>ORDNANCE</span><div class="spec-track"><div class="spec-fill" style="width:${(curSpec.missileCapacity / 8) * 100}%"></div></div><span>${curSpec.missileCapacity} MSL</span></div>
        </div>
      `;

      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-hcat]').forEach((el) => {
        el.addEventListener('click', () => {
          this.hangarCatFilter = el.dataset.hcat as 'all' | AircraftCategory;
          this.renderMenuDetail();
        });
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-ac]').forEach((el) => {
        el.addEventListener('click', () => {
          this.audio.playUiChime(true);
          this.hooks.onSelectAircraft(el.dataset.ac as AircraftVariantId);
          this.renderMenuDetail();
        });
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-liv]').forEach((el) => {
        el.addEventListener('click', () => {
          this.audio.playUiChime();
          this.hooks.onSelectLivery(el.dataset.liv as LiveryId);
          this.renderMenuDetail();
        });
      });
      return;
    }

    if (this.activeTab === 'map') {
      this.menuDetailEl.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-title">World Map</div>
            <div class="panel-sub">Tap an island airbase to set a waypoint · Shift+Tap to set departure</div>
          </div>
          <div class="pill-row">
            <button class="pill-btn" id="btn-tabmap-zin">+ Zoom</button>
            <button class="pill-btn" id="btn-tabmap-zout">- Zoom</button>
            <button class="pill-btn" id="btn-tabmap-reset">Reset View</button>
          </div>
        </div>
        <div class="world-map-wrap">
          <canvas class="world-map-canvas" id="menu-world-map-canvas"></canvas>
        </div>
        <div class="pill-row" style="margin-top:10px">
          ${ISLAND_AIRBASES.map(
            (ab) =>
              `<button class="pill-btn ${this.gameplay.getSelectedDestination() === ab.id ? 'active' : ''}" data-nav-ab="${ab.id}">Route -> ${ab.icao} (${ab.country})</button>`
          ).join('')}
        </div>
      `;
      const mapCanvas = document.getElementById('menu-world-map-canvas') as HTMLCanvasElement;
      this.bindInteractiveMapCanvas(mapCanvas, true);
      document.getElementById('btn-tabmap-zin')!.addEventListener('click', () => {
        this.mapZoom = Math.min(3.8, this.mapZoom * 1.3);
      });
      document.getElementById('btn-tabmap-zout')!.addEventListener('click', () => {
        this.mapZoom = Math.max(0.55, this.mapZoom / 1.3);
      });
      document.getElementById('btn-tabmap-reset')!.addEventListener('click', () => {
        this.mapZoom = 1.0;
        this.mapPanX = 0;
        this.mapPanZ = 0;
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-nav-ab]').forEach((el) => {
        el.addEventListener('click', () => {
          const id = el.dataset.navAb as IslandId;
          this.hooks.onSetNavDestination(id);
          this.showToast(`Navigation set to ${id.toUpperCase()}`, 'map');
          this.renderMenuDetail();
        });
      });
      return;
    }

    if (this.activeTab === 'flight_sys') {
      const opts = this.physics.getAssistOptions();
      const t = this.physics.telemetry;
      const modes: Array<{ id: FlightModeId; title: string; tag: string; desc: string }> = [
        {
          id: 'arcade',
          title: 'Arcade Fly-By-Wire',
          tag: 'ACCESSIBLE',
          desc: 'Immediate Metalstorm / Sky Gamblers responsiveness. Bank-angle command (±68°), pitch attitude protection (never flips upside down!), stall protection & forgiving landings.',
        },
        {
          id: 'assisted',
          title: 'Assisted Tactical FBW',
          tag: 'RECOMMENDED',
          desc: 'Real SI dynamic-pressure aerodynamics, Mach wave drag, wind & climb energy management paired with Digital Fly-By-Wire bank/pitch envelope protection (Alt+A/D for 360° barrel roll).',
        },
        {
          id: 'realistic',
          title: 'Realistic 6-DOF Simulation',
          tag: 'UNRESTRICTED',
          desc: 'Full unrestricted 360° body-rate aerodynamics (loops, rolls, inverted flight), manual pitch trim ([ / ]), sharp critical-AoA stall break, fuel burn & structural overspeed/gear damage.',
        },
      ];

      this.menuDetailEl.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-title">Flight Physics &amp; Autopilot</div>
            <div class="panel-sub">Smooth 6-DOF flight model, running at 120 Hz</div>
          </div>
        </div>

        <div class="sec-label">Flight simulation mode</div>
        <div class="card-grid">
          ${modes
            .map(
              (m) => `
            <button class="choice-card ${opts.flightMode === m.id ? 'selected' : ''}" data-fmode="${m.id}">
              <div class="card-top">
                <span class="card-title">${m.title}</span>
                <span class="card-tag">${m.tag}</span>
              </div>
              <div class="card-desc">${m.desc}</div>
            </button>
          `
            )
            .join('')}
        </div>

        <div class="sec-label">Aircraft systems &amp; autopilot</div>
        <div class="pill-row">
          <button class="pill-btn ${t.autopilot.enabled ? 'active' : ''}" id="btn-sys-ap">Autopilot Master [O]: ${t.autopilot.enabled ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${t.autopilot.navToWaypoint ? 'active' : ''}" id="btn-sys-apnav">AP LNAV Waypoint: ${t.autopilot.navToWaypoint ? 'ON' : 'OFF'}</button>
          <button class="pill-btn" id="btn-sys-flap">Flaps [L]: Stage ${t.flapStage}</button>
          <button class="pill-btn ${t.gearDown ? 'active' : ''}" id="btn-sys-gear">Landing Gear [G]: ${t.gearDown ? 'DOWN' : 'UP'}</button>
          <button class="pill-btn" id="btn-sys-trim-dn">Trim − [</button>
          <button class="pill-btn" id="btn-sys-trim-up">Trim + ]</button>
          <button class="pill-btn" id="btn-sys-trim0">Reset Pitch Trim (${t.elevatorTrim.toFixed(2)})</button>
        </div>

        <div class="sec-label">Realism &amp; safety options</div>
        <div class="pill-row">
          <button class="pill-btn ${opts.collisionDamage ? 'active' : ''}" id="btn-opt-dmg">Collision &amp; Combat Damage: ${opts.collisionDamage ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${opts.stallSimulation ? 'active' : ''}" id="btn-opt-stall">Stall Aerodynamics: ${opts.stallSimulation ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${opts.coordinatedTurnAssist ? 'active' : ''}" id="btn-opt-coord">Coordinated Turn Yaw: ${opts.coordinatedTurnAssist ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${opts.regionalWeatherAuto ? 'active' : ''}" id="btn-opt-regwx">Regional Island Weather: ${opts.regionalWeatherAuto ? 'AUTO' : 'MANUAL'}</button>
        </div>
      `;

      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-fmode]').forEach((el) => {
        el.addEventListener('click', () => {
          this.physics.setAssistOptions({ flightMode: el.dataset.fmode as FlightModeId });
          this.hooks.onPersistSettings?.();
          this.renderMenuDetail();
        });
      });
      document.getElementById('btn-sys-ap')!.addEventListener('click', () => {
        this.physics.toggleAutopilot();
        this.renderMenuDetail();
      });
      document.getElementById('btn-sys-apnav')!.addEventListener('click', () => {
        t.autopilot.navToWaypoint = !t.autopilot.navToWaypoint;
        this.renderMenuDetail();
      });
      document.getElementById('btn-sys-flap')!.addEventListener('click', () => {
        this.audio.playServoClunk();
        this.physics.cycleFlaps();
        this.renderMenuDetail();
      });
      document.getElementById('btn-sys-gear')!.addEventListener('click', () => {
        this.audio.playServoClunk();
        if (!t.onGround) t.gearDown = !t.gearDown;
        this.renderMenuDetail();
      });
      document.getElementById('btn-sys-trim-dn')!.addEventListener('click', () => {
        t.elevatorTrim = Math.max(-1, Math.min(1, t.elevatorTrim - 0.05));
        this.renderMenuDetail();
      });
      document.getElementById('btn-sys-trim-up')!.addEventListener('click', () => {
        t.elevatorTrim = Math.max(-1, Math.min(1, t.elevatorTrim + 0.05));
        this.renderMenuDetail();
      });
      document.getElementById('btn-sys-trim0')!.addEventListener('click', () => {
        t.elevatorTrim = 0;
        this.renderMenuDetail();
      });
      document.getElementById('btn-opt-dmg')!.addEventListener('click', () => {
        this.physics.setAssistOptions({ collisionDamage: !opts.collisionDamage });
        this.hooks.onPersistSettings?.();
        this.renderMenuDetail();
      });
      document.getElementById('btn-opt-stall')!.addEventListener('click', () => {
        this.physics.setAssistOptions({ stallSimulation: !opts.stallSimulation });
        this.hooks.onPersistSettings?.();
        this.renderMenuDetail();
      });
      document.getElementById('btn-opt-coord')!.addEventListener('click', () => {
        this.physics.setAssistOptions({ coordinatedTurnAssist: !opts.coordinatedTurnAssist });
        this.hooks.onPersistSettings?.();
        this.renderMenuDetail();
      });
      document.getElementById('btn-opt-regwx')!.addEventListener('click', () => {
        this.physics.setAssistOptions({ regionalWeatherAuto: !opts.regionalWeatherAuto });
        this.hooks.onPersistSettings?.();
        this.renderMenuDetail();
      });
      return;
    }

    if (this.activeTab === 'weather') {
      const curWx = this.hooks.getActiveWeather();
      const curAtm = this.hooks.getActiveAtmosphere();
      const autoClock = this.hooks.isAutoDayNight();
      const hr = this.hooks.getCurrentHour();

      this.menuDetailEl.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-title">Weather &amp; Time of Day</div>
            <div class="panel-sub">Soft clouds, storms, snow squalls &amp; a full 24-hour sky</div>
          </div>
        </div>

        <div class="sec-label">Weather</div>
        <div class="card-grid">
          ${WEATHER_ORDER.map((wId) => {
            const w = WEATHER_PRESETS[wId];
            return `
              <button class="choice-card ${curWx === wId ? 'selected' : ''}" data-wx="${wId}">
                <div class="card-top">
                  <span class="card-title">${w.name}</span>
                  <span class="card-tag">WIND ${w.windStrength.toFixed(1)}X</span>
                </div>
                <div class="card-desc">${w.subtitle}</div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="sec-label">24-HOUR DAY-NIGHT CYCLE (${formatHourClock(hr)} · ${getPhaseNameForHour(hr)})</div>
        <div class="setting-row">
          <span>Solar Time Slider</span>
          <input type="range" id="rng-hour" min="0" max="23.9" step="0.1" value="${hr.toFixed(1)}" />
        </div>
        <div class="pill-row" style="margin-top:8px">
          <button class="pill-btn ${autoClock ? 'active' : ''}" id="btn-auto-clock">Real-Time Local Clock</button>
          ${ATMOSPHERE_ORDER.map(
            (aId) =>
              `<button class="pill-btn ${!autoClock && curAtm === aId ? 'active' : ''}" data-atm="${aId}">${ATMOSPHERE_PRESETS[aId].name}</button>`
          ).join('')}
        </div>
      `;

      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-wx]').forEach((el) => {
        el.addEventListener('click', () => {
          this.physics.setAssistOptions({ regionalWeatherAuto: false });
          this.hooks.onSelectWeather(el.dataset.wx as WeatherPresetId);
          this.renderMenuDetail();
        });
      });
      document.getElementById('rng-hour')!.addEventListener('input', (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        this.hooks.onSetManualHour(val);
      });
      document.getElementById('btn-auto-clock')!.addEventListener('click', () => {
        this.hooks.onSetAutoDayNight(!autoClock);
        this.renderMenuDetail();
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-atm]').forEach((el) => {
        el.addEventListener('click', () => {
          this.hooks.onSelectAtmosphere(el.dataset.atm as AtmospherePresetId);
          this.renderMenuDetail();
        });
      });
      return;
    }

    if (this.activeTab === 'controls') {
      const s = this.input.settings;
      const gp = this.input.getLiveGamepadSnapshot();

      this.menuDetailEl.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-title">Controls &amp; Input</div>
            <div class="panel-sub">Stick down / ArrowDown / S = climb · A/D = bank left / right</div>
          </div>
          <button class="pill-btn" id="btn-ctrl-reset">Reset Defaults</button>
        </div>

        <div class="pill-row" style="margin-bottom:10px">
          <button class="pill-btn ${s.invertPitch ? 'active' : ''}" id="btn-inv-pitch">Invert Pitch: ${s.invertPitch ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${s.invertRoll ? 'active' : ''}" id="btn-inv-roll">Invert Roll: ${s.invertRoll ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${s.gyroEnabled ? 'active' : ''}" id="btn-gyro">Mobile Gyroscope Tilt: ${s.gyroEnabled ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${s.vibrationEnabled ? 'active' : ''}" id="btn-vib">Haptic Rumble: ${s.vibrationEnabled ? 'ON' : 'OFF'}</button>
        </div>

        <div class="ctrl-note">${PITCH_CONTROL_LABEL} — pull the stick (or S / ↓) toward you to climb, push away to dive. Invert Pitch reverses this.</div>

        <div class="setting-row"><span>Master Sensitivity (${s.sensitivity.toFixed(2)})</span><input type="range" id="rng-sens" min="0.4" max="1.8" step="0.05" value="${s.sensitivity}" /></div>
        <div class="setting-row"><span>Pitch Sensitivity (${(s.pitchSensitivity ?? 1).toFixed(2)})</span><input type="range" id="rng-psens" min="0.4" max="1.8" step="0.05" value="${s.pitchSensitivity ?? 1}" /></div>
        <div class="setting-row"><span>Roll Sensitivity (${(s.rollSensitivity ?? 1).toFixed(2)})</span><input type="range" id="rng-rsens" min="0.4" max="1.8" step="0.05" value="${s.rollSensitivity ?? 1}" /></div>
        <div class="setting-row"><span>Yaw Sensitivity (${(s.yawSensitivity ?? 1).toFixed(2)})</span><input type="range" id="rng-ysens" min="0.4" max="1.8" step="0.05" value="${s.yawSensitivity ?? 1}" /></div>
        <div class="setting-row"><span>Stick Deadzone (${s.deadzone.toFixed(2)})</span><input type="range" id="rng-dz" min="0.02" max="0.30" step="0.01" value="${s.deadzone}" /></div>

        <div class="sec-label">Keyboard</div>
        <div class="spec-bars">
          <div class="bind-row"><span class="bind-key">S / ↓ · W / ↑</span><span>Pitch — stick down = climb, stick up = dive (reversed when Invert Pitch is ON)</span></div>
          <div class="bind-row"><span class="bind-key">A / ← · D / →</span><span>Roll / bank left &amp; right</span></div>
          <div class="bind-row"><span class="bind-key">Q / E</span><span>Rudder yaw left / right</span></div>
          <div class="bind-row"><span class="bind-key">Alt + A / D</span><span>360° barrel roll</span></div>
          <div class="bind-row"><span class="bind-key">Shift / R / =</span><span>Throttle up</span></div>
          <div class="bind-row"><span class="bind-key">Shift / Tab (hold)</span><span>Afterburner</span></div>
          <div class="bind-row"><span class="bind-key">Ctrl / −</span><span>Throttle down</span></div>
          <div class="bind-row"><span class="bind-key">B (hold)</span><span>Airbrake</span></div>
          <div class="bind-row"><span class="bind-key">Space (hold)</span><span>Pulse cannon</span></div>
          <div class="bind-row"><span class="bind-key">F / Enter / Right-click</span><span>Seeker missile</span></div>
          <div class="bind-row"><span class="bind-key">X</span><span>Flares</span></div>
          <div class="bind-row"><span class="bind-key">G · L · K</span><span>Landing gear · Flaps · Parking brake</span></div>
          <div class="bind-row"><span class="bind-key">[ / ]</span><span>Pitch trim down / up (keyboard only — see Trim buttons in Flight Physics for touch)</span></div>
          <div class="bind-row"><span class="bind-key">O · M · C · H</span><span>Autopilot · World map · Camera · HUD mode</span></div>
          <div class="bind-row"><span class="bind-key">V · T · U · Z</span><span>Weather · Time of day · Next aircraft · Camera zoom</span></div>
          <div class="bind-row"><span class="bind-key">Backspace / \` · Esc / P · F3 / ;</span><span>Recover aircraft · Menu / pause · Diagnostics</span></div>
        </div>

        <div class="sec-label">Touch (phone)</div>
        <div class="spec-bars">
          <div class="bind-row"><span class="bind-key">Virtual stick</span><span>Drag down = climb, up = dive · left / right = bank</span></div>
          <div class="bind-row"><span class="bind-key">YAW L / YAW R</span><span>Rudder</span></div>
          <div class="bind-row"><span class="bind-key">Throttle slider</span><span>Drag up for thrust (top = afterburner)</span></div>
          <div class="bind-row"><span class="bind-key">THR+ (hold)</span><span>Afterburner (fighters only)</span></div>
          <div class="bind-row"><span class="bind-key">BRK (hold) · CAM</span><span>Airbrake · Switch camera</span></div>
          <div class="bind-row"><span class="bind-key">MSL · GUN · FLR</span><span>Seeker missile · Pulse cannon (hold) · Flares</span></div>
          <div class="bind-row"><span class="bind-key">Trim</span><span>No touch trim binding — use [ / ] or the Trim buttons in Flight Physics</span></div>
        </div>

        <div class="sec-label">Gamepad</div>
        <div class="spec-bars">
          <div class="bind-row"><span class="bind-key">Left stick</span><span>Pitch (down = climb) &amp; roll · Right stick = look around</span></div>
          <div class="bind-row"><span class="bind-key">R2 · L2</span><span>Throttle up (full pull = afterburner) · Throttle down / airbrake</span></div>
          <div class="bind-row"><span class="bind-key">R1 · Square / X · Circle / B</span><span>Seeker missile · Pulse cannon · Flares</span></div>
          <div class="bind-row"><span class="bind-key">L3 (hold)</span><span>Afterburner</span></div>
          <div class="bind-row"><span class="bind-key">L1 · Cross / A</span><span>Switch camera · Landing gear</span></div>
          <div class="bind-row"><span class="bind-key">D-Pad ↓ · △ / Y · D-Pad ← · R3</span><span>Weather · Time of day · Next aircraft · Camera zoom</span></div>
          <div class="bind-row"><span class="bind-key">D-Pad → · Share · Options</span><span>HUD mode · World map · Menu / pause</span></div>
          <div class="bind-row"><span class="bind-key">In menus</span><span>D-Pad navigates · Cross confirms · Circle goes back · R1 / L1 switch tabs</span></div>
          <div class="bind-row"><span class="bind-key">Trim</span><span>No gamepad trim binding — use [ / ] or the Trim buttons in Flight Physics</span></div>
          <div style="color:var(--acc-cyan);margin-top:4px">CONTROLLER: ${gp.profileLabel} (${gp.connected ? 'CONNECTED' : 'STANDBY'})</div>
        </div>

        <div class="sec-label">Gyroscope</div>
        <div class="spec-bars">
          <div class="bind-row"><span class="bind-key">Tilt phone</span><span>Top toward you = climb, away = dive · tilt sideways = bank (turn on “Mobile Gyroscope Tilt” above; iPhone asks permission first)</span></div>
        </div>
      `;

      document.getElementById('btn-ctrl-reset')!.addEventListener('click', () => {
        this.input.resetControllerDefaults();
        this.renderMenuDetail();
      });
      document.getElementById('btn-inv-pitch')!.addEventListener('click', () => {
        s.invertPitch = !s.invertPitch;
        this.input.saveSettings();
        this.renderMenuDetail();
      });
      document.getElementById('btn-inv-roll')!.addEventListener('click', () => {
        s.invertRoll = !s.invertRoll;
        this.input.saveSettings();
        this.renderMenuDetail();
      });
      document.getElementById('btn-gyro')!.addEventListener('click', async () => {
        const ok = await this.input.enableGyroscope(!s.gyroEnabled);
        this.showToast(ok ? 'Gyroscope tilt enabled' : 'Gyroscope disabled', 'vibrate');
        this.renderMenuDetail();
      });
      document.getElementById('btn-vib')!.addEventListener('click', () => {
        s.vibrationEnabled = !s.vibrationEnabled;
        this.input.saveSettings();
        this.renderMenuDetail();
      });

      const bindRange = (id: string, fn: (v: number) => void) => {
        document.getElementById(id)!.addEventListener('change', (e) => {
          fn(parseFloat((e.target as HTMLInputElement).value));
          this.input.saveSettings();
          this.renderMenuDetail();
        });
      };
      bindRange('rng-sens', (v) => (s.sensitivity = v));
      bindRange('rng-psens', (v) => (s.pitchSensitivity = v));
      bindRange('rng-rsens', (v) => (s.rollSensitivity = v));
      bindRange('rng-ysens', (v) => (s.yawSensitivity = v));
      bindRange('rng-dz', (v) => (s.deadzone = v));
      return;
    }

    if (this.activeTab === 'graphics') {
      const curGfx = this.hooks.getActiveGraphics();
      const fpsLim = this.hooks.getFpsLimit();
      const shake = this.physics.getAssistOptions().cameraShakeScale;
      const presets: Array<{ id: GraphicsPresetId; title: string; desc: string }> = [
        { id: 'auto', title: 'Auto Hardware Detect', desc: 'Automatically selects preset & dynamic DPR scaling for stable FPS' },
        { id: 'ultra_low', title: 'Ultra Low', desc: '1.0x DPR, simplified clouds & terrain LOD, shadows off for entry mobile' },
        { id: 'low', title: 'Low', desc: '1.25x DPR, 1024p shadows, fast terrain & cloud decks' },
        { id: 'medium', title: 'Medium', desc: '1.55x DPR, Half-Float HDR Bloom, 2x MSAA, 2048p shadows' },
        { id: 'high', title: 'High', desc: '1.75x DPR, 4x MSAA HDR Bloom, dense forests & 104 volumetric clusters' },
        { id: 'ultra', title: 'Ultra', desc: '2.0x DPR, 4x MSAA HDR, maximum 46 km draw distance & 132 cloud towers' },
      ];

      this.menuDetailEl.innerHTML = `
        <div class="panel-header">
          <div>
            <div class="panel-title">Graphics &amp; Performance</div>
            <div class="panel-sub">${diag.backendLabel} · Live ${Math.round(diag.fps)} FPS (${diag.frameTimeMs.toFixed(1)} ms)</div>
          </div>
          <button class="pill-btn ${this.hooks.isDiagnosticsOpen() ? 'active' : ''}" id="btn-toggle-diag">Diagnostics [F3]: ${this.hooks.isDiagnosticsOpen() ? 'ON' : 'OFF'}</button>
        </div>

        <div class="sec-label">Quality preset</div>
        <div class="card-grid">
          ${presets
            .map(
              (p) => `
            <button class="choice-card ${curGfx === p.id ? 'selected' : ''}" data-gfx="${p.id}">
              <div class="card-top"><span class="card-title">${p.title}</span><span class="card-tag">${p.id.toUpperCase()}</span></div>
              <div class="card-desc">${p.desc}</div>
            </button>
          `
            )
            .join('')}
        </div>

        <div class="sec-label">Frame-rate limit</div>
        <div class="pill-row">
          ${([30, 45, 60, 90, 120, 0] as FpsLimitOption[])
            .map(
              (lim) =>
                `<button class="pill-btn ${fpsLim === lim ? 'active' : ''}" data-fps="${lim}">${lim === 0 ? 'Unlocked' : `${lim} FPS`}</button>`
            )
            .join('')}
        </div>

        <div class="setting-row" style="margin-top:10px">
          <span>Camera G-Force &amp; Afterburner Shake (${Math.round(shake * 100)}%)</span>
          <input type="range" id="rng-shake" min="0" max="1.4" step="0.1" value="${shake}" />
        </div>
      `;

      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-gfx]').forEach((el) => {
        el.addEventListener('click', () => {
          this.hooks.onSelectGraphics(el.dataset.gfx as GraphicsPresetId);
          this.renderMenuDetail();
        });
      });
      this.menuDetailEl.querySelectorAll<HTMLElement>('[data-fps]').forEach((el) => {
        el.addEventListener('click', () => {
          this.hooks.onSetFpsLimit(Number(el.dataset.fps) as FpsLimitOption);
          this.renderMenuDetail();
        });
      });
      document.getElementById('btn-toggle-diag')!.addEventListener('click', () => {
        this.hooks.onToggleDiagnostics();
        this.renderMenuDetail();
      });
      document.getElementById('rng-shake')!.addEventListener('change', (e) => {
        this.physics.setAssistOptions({
          cameraShakeScale: parseFloat((e.target as HTMLInputElement).value),
        });
        this.hooks.onPersistSettings?.();
        this.renderMenuDetail();
      });
      return;
    }

    // LOGBOOK & AUDIO
    const prof = this.hooks.getPilotProfile();
    const aud = this.audio.settings;
    const survBest = this.gameplay.getSurvivalBest();
    this.menuDetailEl.innerHTML = `
      <div class="panel-header">
        <div>
          <div class="panel-title">Logbook &amp; Audio</div>
          <div class="panel-sub">Your flights, scores &amp; sound — stored only on this device</div>
        </div>
      </div>

      <div class="sec-label">Flight statistics</div>
      <div class="card-grid">
        <div class="choice-card stat-card"><div class="card-top"><span class="card-title">${(prof.totalFlightSeconds / 3600).toFixed(2)} HRS</span><span class="card-tag">FLIGHT TIME</span></div><div class="card-desc">Total Distance: ${prof.totalDistanceKm.toFixed(1)} km</div></div>
        <div class="choice-card stat-card"><div class="card-top"><span class="card-title">${prof.successfulLandings} LANDINGS</span><span class="card-tag">BASES: ${prof.airportsVisited.length}/7</span></div><div class="card-desc">Visited: ${prof.airportsVisited.map((x) => x.toUpperCase()).join(', ')}</div></div>
        <div class="choice-card stat-card"><div class="card-top"><span class="card-title">${Math.round(prof.maxSpeedKts)} KTS</span><span class="card-tag">RECORDS</span></div><div class="card-desc">Max Altitude: ${Math.round(prof.maxAltitudeFt).toLocaleString()} ft</div></div>
        <div class="choice-card stat-card"><div class="card-top"><span class="card-title">${prof.totalAerialTargetsDestroyed} SPLASHED</span><span class="card-tag">OPS: ${prof.missionsCompleted.length}/${MISSIONS.length}</span></div><div class="card-desc">Achievements: ${prof.achievements.length > 0 ? prof.achievements.join(' · ') : 'Fly sorties to unlock'}</div></div>
        <div class="choice-card stat-card"><div class="card-top"><span class="card-title">${survBest ? `WAVE ${survBest.wave}` : 'NO RUN YET'}</span><span class="card-tag">SURVIVAL BEST</span></div><div class="card-desc">${survBest ? `Best score: ${survBest.score} · Endless Sky Survival` : 'Fly Endless Sky Survival from Flights & Missions to set a best run'}</div></div>
      </div>

      <div class="sec-label">Sound mixer</div>
      <div class="pill-row" style="margin-bottom:8px">
        <button class="pill-btn ${aud.masterEnabled ? 'active' : ''}" id="btn-aud-master">Master Audio: ${aud.masterEnabled ? 'ENABLED' : 'MUTED'}</button>
        <button class="pill-btn ${!aud.musicMuted ? 'active' : ''}" id="btn-aud-mus">Ambient Music: ${aud.musicMuted ? 'OFF' : 'ON'}</button>
      </div>
      <div class="setting-row"><span>Master Volume</span><input type="range" id="rng-a-master" min="0" max="1" step="0.05" value="${aud.masterVolume ?? 0.9}" /></div>
      <div class="setting-row"><span>Engine &amp; Afterburner</span><input type="range" id="rng-a-eng" min="0" max="1" step="0.05" value="${aud.engineVolume}" /></div>
      <div class="setting-row"><span>Combat SFX</span><input type="range" id="rng-a-cmb" min="0" max="1" step="0.05" value="${aud.combatVolume}" /></div>
      <div class="setting-row"><span>Cockpit Alerts</span><input type="range" id="rng-a-alert" min="0" max="1" step="0.05" value="${aud.cockpitAlertsVolume ?? 0.6}" /></div>
      <div class="setting-row"><span>Environment, Wind &amp; Thunder</span><input type="range" id="rng-a-amb" min="0" max="1" step="0.05" value="${aud.ambientVolume}" /></div>
      <div class="setting-row"><span>Music</span><input type="range" id="rng-a-mus" min="0" max="1" step="0.05" value="${aud.musicVolume}" /></div>

      <div class="sec-label">Credits</div>
      <div class="spec-bars" style="font-size:11px;line-height:1.45;color:var(--txt-muted)">
        <div>• <b>Island Terrain</b>: Procedurally generated seeded islands with hand-tuned biomes — no real-world elevation data.</div>
        <div>• <b>3D Graphics, Shaders, Flight Dynamics &amp; Audio</b>: Original procedural geometry, GLSL/WGSL shaders &amp; Web Audio synthesis built with Three.js (MIT License).</div>
      </div>
    `;

    document.getElementById('btn-aud-master')!.addEventListener('click', () => {
      aud.masterEnabled = !aud.masterEnabled;
      this.audio.saveSettings();
      this.hooks.onPersistSettings?.();
      this.renderMenuDetail();
    });
    document.getElementById('btn-aud-mus')!.addEventListener('click', () => {
      aud.musicMuted = !aud.musicMuted;
      this.audio.saveSettings();
      this.hooks.onPersistSettings?.();
      this.renderMenuDetail();
    });
    const bindAud = (id: string, fn: (v: number) => void) => {
      document.getElementById(id)!.addEventListener('input', (e) => {
        fn(parseFloat((e.target as HTMLInputElement).value));
        this.audio.saveSettings();
        this.hooks.onPersistSettings?.();
      });
    };
    bindAud('rng-a-master', (v) => (aud.masterVolume = v));
    bindAud('rng-a-eng', (v) => (aud.engineVolume = v));
    bindAud('rng-a-cmb', (v) => (aud.combatVolume = v));
    bindAud('rng-a-alert', (v) => (aud.cockpitAlertsVolume = v));
    bindAud('rng-a-amb', (v) => (aud.ambientVolume = v));
    bindAud('rng-a-mus', (v) => (aud.musicVolume = v));
  }

  public update(
    dt: number,
    telem: FlightTelemetry,
    gpStatus: GameplayStatus,
    combatSnap: CombatHudSnapshot,
    _activeSource: string
  ): void {
    // Cloud entry whiteout veil
    const veilAlpha = Math.min(0.56, telem.cloudDensity * 0.62);
    this.cloudVeilEl.style.opacity = veilAlpha.toFixed(3);

    // Record flight breadcrumb every 1.2s
    this.breadcrumbTimer -= dt;
    if (this.breadcrumbTimer <= 0) {
      this.breadcrumbTimer = 1.2;
      this.flightBreadcrumb.push([telem.position.x, telem.position.z]);
      if (this.flightBreadcrumb.length > 160) this.flightBreadcrumb.shift();
    }

    // Banner updates
    if (gpStatus.bannerTitle) {
      this.bannerEl.classList.remove('hidden');
      this.bannerTitleEl.textContent = gpStatus.bannerTitle;
      this.bannerSubEl.textContent = gpStatus.bannerSubtitle || '';
    } else {
      this.bannerEl.classList.add('hidden');
    }

    // Update World Map canvas if open in Menu or In-Flight Modal
    if (this.inMenu && this.activeTab === 'map') {
      const mc = document.getElementById('menu-world-map-canvas') as HTMLCanvasElement | null;
      if (mc) this.drawArchipelagoMapOnCanvas(mc, telem, gpStatus, combatSnap);
    }
    if (this.mapModalOpen) {
      this.drawArchipelagoMapOnCanvas(this.inflightMapCanvas, telem, gpStatus, combatSnap);
    }

    if (this.inMenu) return;

    // Show combat touch buttons only on armed aircraft; hide the afterburner
    // button on aircraft without one (civil / prop).
    const activeSpec = AIRCRAFT_SPECS[this.hooks.getActiveAircraft()];
    this.touchWrapEl.classList.toggle(
      'no-combat',
      !(activeSpec.missileCapacity > 0 || activeSpec.hasCannon)
    );
    document
      .getElementById('btn-touch-ab')
      ?.classList.toggle('hidden', !activeSpec.hasAfterburner);

    // Top telemetry strip (dirty-checked DOM writes)
    const fps = Math.round(this.hooks.getCurrentFps());
    const topStr = `${telem.nearestAirbaseIcao} · ${telem.latitudeDeg.toFixed(2)}°N ${telem.longitudeDeg.toFixed(2)}°E · ${Math.round(telem.airspeedKts)} KT · M${telem.mach.toFixed(2)} · ${Math.round(telem.altitudeFt).toLocaleString()} FT`;
    if (topStr !== this.lastHudTopText) {
      this.lastHudTopText = topStr;
      this.hudTopTelemetryEl.textContent = topStr;
      document.getElementById('hud-fps-txt')!.textContent = `${fps} FPS`;
    }

    this.hudGearBtn.textContent = telem.gearDamaged
      ? 'GEAR DMG'
      : telem.gearDown
        ? 'GEAR DN'
        : 'GEAR UP';
    this.hudGearBtn.classList.toggle('active-sys', telem.gearDown);
    this.hudFlapBtn.textContent = `FLP ${telem.flapStage === 0 ? '0' : telem.flapStage === 1 ? '15' : '35'}`;
    this.hudFlapBtn.classList.toggle('active-sys', telem.flapStage > 0);
    this.hudApBtn.classList.toggle('active-sys', telem.autopilot.enabled);

    // Touch throttle visual
    const thrPct = Math.round(telem.throttle * 100);
    this.thrFillEl.style.height = `${thrPct}%`;
    this.thrPctLabelEl.textContent = telem.afterburnerActive ? 'MAX AB' : `${thrPct}%`;

    // Developer Diagnostics Overlay (F3)
    if (this.hooks.isDiagnosticsOpen()) {
      this.diagOverlayEl.classList.remove('hidden');
      const d = this.hooks.getDiagnostics();
      this.diagOverlayEl.textContent =
        `FPS: ${d.fps.toFixed(1)} (1% Low: ${d.low1PctFps.toFixed(1)}) | Frame: ${d.frameTimeMs.toFixed(2)} ms\n` +
        `Physics 120Hz: ${d.physicsTimeMs.toFixed(2)} ms | DPR: ${d.dpr.toFixed(2)} (${d.qualityLabel})\n` +
        `Backend: ${d.backendLabel}\n` +
        `Draw Calls: ${d.drawCalls} | Tris: ${d.triangles.toLocaleString()} | LOD Chunks: ${d.activeIslandChunks}/6\n` +
        `IAS/TAS/GS: ${Math.round(telem.airspeedKts)}/${Math.round(telem.trueAirspeedKts)}/${Math.round(telem.groundSpeedKts)} KT | Mach ${telem.mach.toFixed(2)}\n` +
        `AoA: ${telem.aoaDeg.toFixed(1)}° | Beta: ${telem.sideslipDeg.toFixed(1)}° | G: ${telem.gForce.toFixed(2)}\n` +
        `Forces (kN): L=${(telem.liftForceN / 1000).toFixed(1)} D=${(telem.dragForceN / 1000).toFixed(1)} T=${(telem.thrustForceN / 1000).toFixed(1)}`;
    } else {
      this.diagOverlayEl.classList.add('hidden');
    }

    this.drawCollimatedCanvasHud(telem, gpStatus, combatSnap);
  }

  private drawCollimatedCanvasHud(
    telem: FlightTelemetry,
    gp: GameplayStatus,
    combat: CombatHudSnapshot
  ): void {
    const ctx = this.hudCtx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    if (this.hudMode === 'immersive') return;

    const spec = AIRCRAFT_SPECS[this.hooks.getActiveAircraft()];
    const hudCol =
      this.hudMode === 'tactical' && spec.isFighter ? '#6ee7b7' : '#7cc4ff';

    // 1. Top-Left Compact Archipelago Radar Minimap (116x116)
    const mmX = 72;
    const mmY = 106;
    const mmR = 54;
    ctx.save();
    ctx.beginPath();
    ctx.arc(mmX, mmY, mmR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(9, 22, 46, 0.72)';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(124, 196, 255, 0.45)';
    ctx.stroke();
    ctx.clip();

    const radarRange = 18000; // 18 km tactical radar radius
    const hdgRad = THREE.MathUtils.degToRad(telem.headingDeg);
    const cosH = Math.cos(hdgRad);
    const sinH = Math.sin(hdgRad);

    const worldToRadar = (wx: number, wz: number): [number, number] => {
      const dx = (wx - telem.position.x) / radarRange;
      const dz = (wz - telem.position.z) / radarRange;
      // Rotate so aircraft heading points UP on radar
      const rx = dx * cosH + dz * sinH;
      const rz = -dx * sinH + dz * cosH;
      return [mmX + rx * mmR, mmY + rz * mmR];
    };

    for (const ab of ISLAND_AIRBASES) {
      const [ix, iz] = worldToRadar(ab.centerX, ab.centerZ);
      ctx.fillStyle = ab.isCarrier ? '#ffe09e' : 'rgba(110, 231, 183, 0.28)';
      ctx.beginPath();
      ctx.arc(ix, iz, Math.max(3, (ab.islandRadius / radarRange) * mmR), 0, Math.PI * 2);
      ctx.fill();
    }

    if (gp.navWaypointPos) {
      const [nx, nz] = worldToRadar(gp.navWaypointPos.x, gp.navWaypointPos.z);
      ctx.strokeStyle = '#7cc4ff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mmX, mmY);
      ctx.lineTo(nx, nz);
      ctx.stroke();
    }

    for (const c of combat.contacts) {
      const [cx, cz] = worldToRadar(c.position.x, c.position.z);
      ctx.fillStyle = c.isFriendly ? '#7cc4ff' : '#fda4af';
      ctx.fillRect(cx - 2, cz - 2, 4, 4);
    }

    // Center player chevron
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(mmX, mmY - 5);
    ctx.lineTo(mmX + 4, mmY + 4);
    ctx.lineTo(mmX - 4, mmY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (this.hudMode === 'minimal') return;

    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.strokeStyle = hudCol;
    ctx.fillStyle = hudCol;
    ctx.font = 'bold 11px Inter, system-ui, sans-serif';

    // 2. Top Compass Heading Tape + Active Waypoint Readout
    const tapeW = Math.min(280, w * 0.42);
    ctx.fillStyle = 'rgba(9, 22, 46, 0.55)';
    ctx.fillRect(cx - tapeW * 0.5, 42, tapeW, 22);
    ctx.strokeStyle = 'rgba(220, 238, 255, 0.25)';
    ctx.strokeRect(cx - tapeW * 0.5, 42, tapeW, 22);

    ctx.fillStyle = hudCol;
    ctx.textAlign = 'center';
    ctx.fillText(`HDG ${String(Math.round(telem.headingDeg)).padStart(3, '0')}°`, cx, 57);
    if (gp.navWaypointPos) {
      const etaTxt =
        gp.navEtaSec !== null
          ? `ETA ${Math.floor(gp.navEtaSec / 60)}:${String(gp.navEtaSec % 60).padStart(2, '0')}`
          : '';
      ctx.fillStyle = '#7cc4ff';
      ctx.fillText(
        `NAV ${gp.navWaypointIcao} · ${(gp.navDistanceM / 1000).toFixed(1)} KM · BRG ${String(gp.navBearingDeg).padStart(3, '0')}° ${etaTxt}`,
        cx,
        78
      );
    }

    // Active Mission Objective Tracker
    if (gp.missionObjective) {
      const objTxt = gp.survivalWave
        ? `${gp.missionObjective} · Wave ${gp.survivalWave}`
        : gp.missionObjective;
      ctx.fillStyle = 'rgba(9, 22, 46, 0.68)';
      ctx.fillRect(cx - 195, 86, 390, 20);
      ctx.fillStyle = '#ffe09e';
      ctx.fillText(objTxt.slice(0, 58), cx, 100);
    }

    // 3. Collimated Pitch Ladder & Aircraft Boresight Waterline
    ctx.save();
    ctx.strokeStyle = hudCol;
    ctx.lineWidth = 1.5;
    // Boresight W symbol
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.lineTo(cx - 4, cy + 5);
    ctx.moveTo(cx + 22, cy);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx + 4, cy + 5);
    ctx.stroke();

    // Clip & draw rotating Pitch Ladder
    ctx.beginPath();
    ctx.rect(cx - 135, cy - 115, 270, 230);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-telem.rollDeg));

    const pxPerDeg = 4.2;
    const pitchOff = telem.pitchDeg * pxPerDeg;
    ctx.fillStyle = hudCol;
    ctx.font = '10px Inter, system-ui, sans-serif';

    for (let deg = -60; deg <= 70; deg += 10) {
      const y = pitchOff - deg * pxPerDeg;
      if (y < -125 || y > 125) continue;
      if (deg === 0) {
        ctx.beginPath();
        ctx.moveTo(-82, y);
        ctx.lineTo(-26, y);
        ctx.moveTo(26, y);
        ctx.lineTo(82, y);
        ctx.stroke();
      } else {
        ctx.save();
        if (deg < 0) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(-48, y);
        ctx.lineTo(-18, y);
        ctx.lineTo(-18, y + (deg > 0 ? 6 : -6));
        ctx.moveTo(48, y);
        ctx.lineTo(18, y);
        ctx.lineTo(18, y + (deg > 0 ? 6 : -6));
        ctx.stroke();
        ctx.restore();
        ctx.fillText(`${deg}`, -60, y + 3);
        ctx.fillText(`${deg}`, 60, y + 3);
      }
    }
    ctx.restore();

    // 4. True 3D-Projected Flight Path Vector (Velocity Vector Circle)
    this.projVec
      .copy(telem.position)
      .addScaledVector(telem.flightPathDir, 120)
      .project(this.cameraSys.camera);
    if (this.projVec.z < 1) {
      const fpvX = Math.max(cx - 140, Math.min(cx + 140, (this.projVec.x * 0.5 + 0.5) * w));
      const fpvY = Math.max(cy - 120, Math.min(cy + 120, (-this.projVec.y * 0.5 + 0.5) * h));
      ctx.strokeStyle = hudCol;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(fpvX, fpvY, 6.5, 0, Math.PI * 2);
      ctx.moveTo(fpvX - 14, fpvY);
      ctx.lineTo(fpvX - 6.5, fpvY);
      ctx.moveTo(fpvX + 6.5, fpvY);
      ctx.lineTo(fpvX + 14, fpvY);
      ctx.moveTo(fpvX, fpvY - 6.5);
      ctx.lineTo(fpvX, fpvY - 12);
      ctx.stroke();
    }

    // 5. Left Airspeed / Mach / G-Load Box & Right Altitude / VSI Box
    const tapeOffset = Math.min(215, w * 0.31);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(9, 22, 46, 0.62)';
    ctx.fillRect(cx - tapeOffset - 78, cy - 42, 78, 88);
    ctx.strokeStyle = 'rgba(220, 238, 255, 0.28)';
    ctx.strokeRect(cx - tapeOffset - 78, cy - 42, 78, 88);
    ctx.fillStyle = hudCol;
    ctx.font = 'bold 14px Inter, system-ui, sans-serif';
    ctx.fillText(`${Math.round(telem.airspeedKts)}`, cx - tapeOffset - 72, cy - 20);
    ctx.font = '10px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(226, 239, 255, 0.78)';
    ctx.fillText(`IAS KT`, cx - tapeOffset - 72, cy - 7);
    ctx.fillStyle = hudCol;
    ctx.fillText(`M ${telem.mach.toFixed(2)}`, cx - tapeOffset - 72, cy + 10);
    ctx.fillText(`G ${telem.gForce.toFixed(1)}`, cx - tapeOffset - 72, cy + 24);
    ctx.fillText(`α ${telem.aoaDeg.toFixed(1)}°`, cx - tapeOffset - 72, cy + 38);

    ctx.fillStyle = 'rgba(9, 22, 46, 0.62)';
    ctx.fillRect(cx + tapeOffset, cy - 42, 86, 88);
    ctx.strokeRect(cx + tapeOffset, cy - 42, 86, 88);
    ctx.fillStyle = hudCol;
    ctx.font = 'bold 14px Inter, system-ui, sans-serif';
    ctx.fillText(`${Math.round(telem.altitudeFt)}`, cx + tapeOffset + 6, cy - 20);
    ctx.font = '10px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(226, 239, 255, 0.78)';
    ctx.fillText(`ALT FT`, cx + tapeOffset + 6, cy - 7);
    ctx.fillStyle = hudCol;
    ctx.fillText(`AGL ${Math.round(telem.aglM * 3.28084)}`, cx + tapeOffset + 6, cy + 10);
    ctx.fillText(
      `VS ${telem.verticalSpeedFpm >= 0 ? '+' : ''}${Math.round(telem.verticalSpeedFpm)}`,
      cx + tapeOffset + 6,
      cy + 24
    );
    ctx.fillText(
      telem.afterburnerActive ? 'THR MAX AB' : `THR ${Math.round(telem.throttle * 100)}%`,
      cx + tapeOffset + 6,
      cy + 38
    );

    // 6. Fuel, Hull & Ordnance Status Readout
    ctx.fillStyle = 'rgba(9, 22, 46, 0.62)';
    ctx.fillRect(cx - 165, h - 42, 330, 26);
    ctx.fillStyle = hudCol;
    ctx.textAlign = 'center';
    const sysLine =
      spec.missileCapacity > 0
        ? `MSL ${combat.missilesRemaining}/${combat.missilesMax}  |  FLR ${combat.flaresRemaining}  |  GUN ${Math.round((1 - combat.cannonHeat) * 100)}%  |  FUEL ${Math.round(telem.fuelPercent)}%  |  HULL ${Math.round(telem.hullIntegrity)}%`
        : `FUEL ${Math.round(telem.fuelPercent)}%  |  GS ${Math.round(telem.groundSpeedKts)} KT  |  TRIM ${telem.elevatorTrim.toFixed(2)}  |  HULL ${Math.round(telem.hullIntegrity)}%`;
    ctx.fillText(sysLine, cx, h - 25);

    // 7. 3D-Projected Target Diamond Reticles & Seeker Lock Symbology!
    for (const c of combat.contacts) {
      this.projVec.copy(c.position).project(this.cameraSys.camera);
      if (this.projVec.z >= 1) continue;
      const sx = (this.projVec.x * 0.5 + 0.5) * w;
      const sy = (-this.projVec.y * 0.5 + 0.5) * h;
      if (sx < 15 || sx > w - 15 || sy < 15 || sy > h - 15) continue;

      const col = c.isLocked
        ? '#fda4af'
        : c.isTracking
          ? '#ffe09e'
          : c.isFriendly
            ? '#7cc4ff'
            : '#6ee7b7';
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = c.isLocked ? 2.2 : 1.4;

      const boxR = c.isLocked ? 15 : 11;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.strokeRect(-boxR, -boxR, boxR * 2, boxR * 2);
      ctx.restore();

      if (c.isTracking || c.isLocked) {
        const ringR = 36 - combat.lockProgress * 20;
        ctx.beginPath();
        ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (c.distanceM < 9000) {
        ctx.font = '10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${c.callsign} ${(c.distanceM / 1000).toFixed(1)}K`, sx + 16, sy + 3);
      }
      if (c.isLocked) {
        ctx.font = 'bold 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SEEKER LOCK · FIRE', sx, sy - 22);
      }
    }

    // Kill confirmation flash
    if (combat.lastKillCallsign) {
      ctx.fillStyle = '#6ee7b7';
      ctx.font = 'bold 14px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`SPLASHED ${combat.lastKillCallsign}!`, cx, cy - 135);
    }

    // 8. Critical Cockpit Alerts (MISSILE WARNING, PULL UP, STALL, OVERSPEED, ENGINE OUT)
    let warnTxt = '';
    if (combat.incomingMissileWarning) {
      warnTxt = `MISSILE LAUNCH (${Math.round(combat.incomingMissileDistM)}M) · DEPLOY FLARES [X]`;
    } else if (telem.pullUpWarning) {
      warnTxt = 'TERRAIN · PULL UP!';
    } else if (telem.stalling) {
      warnTxt = 'STALL WARNING · LOWER NOSE & ADD THRUST';
    } else if (telem.engineFailed || telem.fuelPercent <= 0) {
      warnTxt = telem.fuelPercent <= 0 ? 'FUEL DEPLETED · GLIDE TO RUNWAY' : 'ENGINE FLAMEOUT · EMERGENCY GLIDE';
    } else if (telem.overspeed) {
      warnTxt = 'OVERSPEED · REDUCE THROTTLE';
    }

    if (warnTxt) {
      ctx.fillStyle = 'rgba(127, 29, 29, 0.86)';
      ctx.fillRect(cx - 195, cy + 128, 390, 24);
      ctx.strokeStyle = '#fda4af';
      ctx.strokeRect(cx - 195, cy + 128, 390, 24);
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 11.5px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(warnTxt, cx, cy + 144);
    }
  }
}
