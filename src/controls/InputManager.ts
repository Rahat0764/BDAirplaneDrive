import {
  ControlInputs,
  ControllerMapping,
  ControllerSettings,
  HapticFeedbackEvents,
  MenuNavActions,
} from '../types';
import { clamp } from '../utils/noise';

const STORAGE_KEY = 'apex_sky_controller_v4';

/**
 * Classic Dream Flight pitch convention — applies to EVERY pitch input
 * (touch stick, keyboard, gamepad, gyro) and is never flipped in FlightPhysics:
 *   pitch input +1 = nose UP / climb, pitch input -1 = nose DOWN / dive.
 *   Touch stick dragged DOWN = climb. ArrowDown / S = climb, ArrowUp / W = dive.
 *   Gamepad stick pushed DOWN (axis +1) = climb, pushed UP (axis -1) = dive.
 *   Gyro: device top tilted back TOWARD the player = climb, top AWAY = dive.
 * invertPitch=true flips all of the above consistently (applied once in poll()).
 */
export const PITCH_CONTROL_LABEL = 'Stick down = climb (classic Dream Flight)';

/** Machine-readable form of the convention above, for the settings UI to render. */
export const CONTROL_CONVENTION = {
  pitchLabel: PITCH_CONTROL_LABEL,
  pitchPositiveMeans: 'climb',
  pitchNegativeMeans: 'dive',
  touchStickDown: 'climb',
  touchStickUp: 'dive',
  keyboardClimb: ['ArrowDown', 'KeyS'],
  keyboardDive: ['ArrowUp', 'KeyW'],
  gamepadStickDownAxisPlusOne: 'climb',
  gamepadStickUpAxisMinusOne: 'dive',
  gyroTopTowardPlayer: 'climb',
  gyroTopAwayFromPlayer: 'dive',
  invertPitchDefault: false,
} as const;

/** Degrees of gyro tilt that map to full (+/-1) pitch / roll deflection. */
export const GYRO_PITCH_SCALE_DEG = 26;
export const GYRO_ROLL_SCALE_DEG = 32;

/**
 * Pure keyboard -> pitch mapping (classic Dream Flight).
 * ArrowDown / S = climb (+1); ArrowUp / W = dive (-1). Opposite keys cancel.
 */
export function mapKeyboardPitchFromCodes(codes: Iterable<string>): number {
  let pitch = 0;
  for (const code of codes) {
    if (code === 'KeyS' || code === 'ArrowDown') pitch += 1;
    else if (code === 'KeyW' || code === 'ArrowUp') pitch -= 1;
  }
  return clamp(pitch, -1, 1);
}

/** Pure touch-stick curve. Input is the UIManager stick deflection (-1..1, screen coords, down positive). */
export function applyStickCurve(value: number, exponent = 1.22): number {
  return Math.sign(value) * Math.pow(Math.abs(value), exponent);
}

/**
 * Pure touch-stick -> pitch mapping. UIManager sets touchStickY = dy/maxRadius,
 * so dragging the stick DOWN gives a positive value — and DOWN = climb (+pitch).
 */
export function mapTouchStickPitch(stickY: number): number {
  return applyStickCurve(stickY);
}

/**
 * Pure gamepad axis -> deflection mapping (deadzone, response curve, sensitivity).
 * The raw axis value is used AS-IS: W3C axis 1 is +1 when the stick is pushed
 * DOWN, so pushing down yields a positive (climb) pitch value. Never negate it.
 */
export function processGamepadAxisValue(
  raw: number,
  centerOffset = 0,
  deadzone = 0.1,
  sensitivity = 1.0
): number {
  const centered = raw - centerOffset;
  const abs = Math.abs(centered);
  if (abs <= deadzone) return 0;
  const norm = (abs - deadzone) / Math.max(1 - deadzone, 0.05);
  const curved = Math.pow(clamp(norm, 0, 1), 1.32) * sensitivity;
  return clamp(Math.sign(centered) * curved, -1, 1);
}

/**
 * Pure gyro tilt -> raw pitch/roll angles (degrees, before baseline subtraction).
 *
 * Derived from the W3C DeviceOrientation spec (MDN "Orientation and motion data
 * explained"): beta is the front-to-back tilt about the device X axis — 0 flat,
 * increasing toward 180 as the top tips forward TOWARD the user; gamma is the
 * left-to-right tilt about the device Y axis. The pitch axis is the axis along
 * the device's top edge, which is X in portrait and Y in landscape, and the
 * sign flips with the direction the device was rotated into landscape:
 *   portrait (0):            pitch = +beta,  roll = +gamma
 *   landscape-primary (90):  pitch = +gamma, roll = -beta
 *   upside-down (180):       pitch = -beta,  roll = -gamma
 *   landscape-secondary (270): pitch = -gamma, roll = +beta
 * Callers subtract the calibration baseline (captured when gyro is enabled)
 * and divide by GYRO_PITCH_SCALE_DEG / GYRO_ROLL_SCALE_DEG.
 */
export function gyroTiltToPitchRoll(
  beta: number,
  gamma: number,
  screenAngleDeg: number
): { pitchRawDeg: number; rollRawDeg: number } {
  const quarters = (((Math.round(screenAngleDeg / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  switch (quarters) {
    case 1:
      return { pitchRawDeg: gamma, rollRawDeg: -beta };
    case 2:
      return { pitchRawDeg: -beta, rollRawDeg: -gamma };
    case 3:
      return { pitchRawDeg: -gamma, rollRawDeg: beta };
    default:
      return { pitchRawDeg: beta, rollRawDeg: gamma };
  }
}

/** Screen-orientation angle in degrees (0/90/180/270). Falls back to aspect ratio. */
function getScreenOrientationAngle(): number {
  try {
    const so = window.screen?.orientation;
    if (so && typeof so.angle === 'number' && Number.isFinite(so.angle)) {
      return so.angle;
    }
    const legacy = (window as unknown as { orientation?: unknown }).orientation;
    if (typeof legacy === 'number' && Number.isFinite(legacy)) return legacy;
  } catch {
    // Ignore — fall through to the aspect-ratio guess below.
  }
  // No orientation API: assume landscape-primary (the usual game posture) when wide.
  return window.innerWidth > window.innerHeight ? 90 : 0;
}

export const DEFAULT_CONTROLLER_MAPPING: ControllerMapping = {
  pitchAxis: 1,
  rollAxis: 0,
  yawAxis: 2,
  throttleUpBtn: 7,   // R2 / RT -> Throttle + Afterburner
  throttleDownBtn: 6, // L2 / LT -> Reduce Throttle / Brake
  fireMissileBtn: 5,  // R1 / RB -> Fire Guided Missile
  fireCannonBtn: 2,   // Square / X -> Pulse Cannon
  flareBtn: 1,        // Circle / B -> Countermeasure Flares
  afterburnerBtn: 10, // L3 -> Thruster Boost Hold
  cameraBtn: 4,       // L1 / LB -> Switch Camera
  weatherBtn: 13,     // D-Pad Down -> Cycle Weather
  timeBtn: 3,         // Triangle / Y -> Switch Time of Day
  gearBtn: 0,         // Cross / A -> Landing Gear
  airbrakeBtn: 6,     // L2 -> Airbrake
  resetBtn: 8,        // Share / Back -> Stabilize / Map
  pauseBtn: 9,        // Options / Start -> Menu
  hudBtn: 15,         // D-Pad Right -> Toggle HUD Mode
  zoomBtn: 11,        // R3 -> Camera Zoom Distance
};

export interface GamepadSnapshot {
  connected: boolean;
  id: string;
  profileLabel: string;
  standardMapping: boolean;
  vibrationSupported: boolean;
  axes: number[];
  buttons: Array<{ pressed: boolean; value: number }>;
  compatibilityNote: string;
}

type ExtendedGamepad = Omit<Gamepad, 'vibrationActuator'> & {
  vibrationActuator?: {
    type?: string;
    playEffect?: (
      type: string,
      params: {
        startDelay?: number;
        duration: number;
        weakMagnitude?: number;
        strongMagnitude?: number;
      }
    ) => Promise<unknown>;
  } | null;
  hapticActuators?: Array<{
    pulse?: (value: number, duration: number) => Promise<unknown>;
  }>;
};

export class InputManager {
  public settings: ControllerSettings = {
    deadzone: 0.1,
    sensitivity: 1.0,
    pitchSensitivity: 1.0,
    rollSensitivity: 1.0,
    yawSensitivity: 1.0,
    invertPitch: false,
    invertRoll: false,
    gyroEnabled: false,
    touchLayoutScale: 1.0,
    vibrationEnabled: true,
    axisCenterOffsets: [0, 0, 0, 0],
    mapping: { ...DEFAULT_CONTROLLER_MAPPING },
  };

  private keys = new Set<string>();
  private rightMouseFire = false;
  private gyroPitch = 0;
  private gyroRoll = 0;
  /** Calibration baselines (raw gyro degrees at enable time) — neutral = where the player holds the phone. */
  private gyroBaselinePitchDeg: number | null = null;
  private gyroBaselineRollDeg: number | null = null;
  private gyroBound = false;
  private oneShotActions = {
    fireMissile: false,
    deployFlare: false,
    cycleFlaps: false,
    toggleParkingBrake: false,
    toggleAutopilot: false,
    toggleDiagnostics: false,
    toggleGear: false,
    switchCamera: false,
    cycleWeather: false,
    cycleTime: false,
    cycleAircraft: false,
    toggleZoom: false,
    toggleMap: false,
    resetAircraft: false,
    togglePause: false,
    cycleHud: false,
  };

  public touchStickX = 0;
  public touchStickY = 0;
  public touchYaw = 0;
  public touchThrottleDirect: number | null = null;
  public touchAfterburner = false;
  public touchAirbrake = false;
  public touchCannonHold = false;
  private touchActive = false;

  private lookAccumX = 0;
  private lookAccumY = 0;
  private pointerDraggingLook = false;
  private lookPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private activeGamepadIndex: number | null = null;
  private prevBtnPressed: boolean[] = [];
  private activeSource: 'keyboard' | 'gamepad' | 'touch' | 'gyro' = 'keyboard';
  private onConnectionChange?: (connected: boolean, label: string) => void;
  private remapCaptureCallback: ((kind: 'button' | 'axis', index: number) => void) | null = null;

  private rollRumbleTimer = 0;
  private impulseLockUntil = 0;
  private stickNavCooldown = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onGamepadNotice?: (connected: boolean, label: string) => void
  ) {
    this.onConnectionChange = onGamepadNotice;
    this.loadSettings();
    this.bindKeyboard();
    this.bindPointerLook(canvas);
    this.bindGamepadEvents();
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ControllerSettings>;
        this.settings = {
          ...this.settings,
          ...parsed,
          mapping: { ...DEFAULT_CONTROLLER_MAPPING, ...(parsed.mapping || {}) },
        };
      }
    } catch {
      // Ignore
    }
  }

  public saveSettings(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore
    }
  }

  /** Exact label for the controls settings UI (rendered by the UI agent). */
  public static readonly PITCH_LABEL = PITCH_CONTROL_LABEL;

  public resetControllerDefaults(): void {
    this.settings = {
      deadzone: 0.1,
      sensitivity: 1.0,
      pitchSensitivity: 1.0,
      rollSensitivity: 1.0,
      yawSensitivity: 1.0,
      invertPitch: false,
      invertRoll: false,
      gyroEnabled: false,
      touchLayoutScale: 1.0,
      vibrationEnabled: true,
      axisCenterOffsets: [0, 0, 0, 0],
      mapping: { ...DEFAULT_CONTROLLER_MAPPING },
    };
    this.saveSettings();
  }

  public triggerVibration(
    durationMs: number,
    strongMag: number,
    weakMag: number,
    allowPhoneFallback = true
  ): void {
    if (!this.settings.vibrationEnabled) return;

    const gp = this.findActiveGamepad() as ExtendedGamepad | null;
    let handledByGamepad = false;

    if (gp) {
      if (gp.vibrationActuator && typeof gp.vibrationActuator.playEffect === 'function') {
        handledByGamepad = true;
        gp.vibrationActuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: Math.round(durationMs),
            strongMagnitude: clamp(strongMag, 0, 1),
            weakMagnitude: clamp(weakMag, 0, 1),
          })
          .catch(() => {});
      } else if (
        gp.hapticActuators &&
        gp.hapticActuators.length > 0 &&
        typeof gp.hapticActuators[0]?.pulse === 'function'
      ) {
        handledByGamepad = true;
        gp.hapticActuators[0]
          .pulse(clamp(Math.max(strongMag, weakMag), 0, 1), durationMs)
          .catch(() => {});
      }
    }

    if (!handledByGamepad && allowPhoneFallback && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(
          Math.min(200, Math.max(14, Math.round(durationMs * Math.max(strongMag, 0.32))))
        );
      } catch {
        // Ignore
      }
    }
  }

  public processFlightHaptics(
    dt: number,
    haptics: HapticFeedbackEvents,
    stalling: boolean
  ): void {
    if (!this.settings.vibrationEnabled) return;
    const now = performance.now();

    if (haptics.explosionPulse > 0.05) {
      const mag = clamp(haptics.explosionPulse, 0.45, 1.0);
      this.impulseLockUntil = now + 240;
      this.triggerVibration(240, mag, mag * 0.9, true);
      return;
    }

    if (haptics.weaponFirePulse > 0.05) {
      const mag = clamp(haptics.weaponFirePulse, 0.25, 0.85);
      this.impulseLockUntil = now + 110;
      this.triggerVibration(110, mag, mag * 0.7, true);
      return;
    }

    if (haptics.scrapeIntensity > 0.05) {
      const mag = clamp(haptics.scrapeIntensity, 0.35, 1.0);
      this.impulseLockUntil = now + 210;
      this.triggerVibration(210, mag, mag * 0.82, true);
      return;
    }

    if (haptics.touchdownIntensity > 0.05) {
      const mag = clamp(haptics.touchdownIntensity, 0.28, 1.0);
      this.impulseLockUntil = now + 170;
      this.triggerVibration(170, mag * 0.9, mag * 0.62, true);
      return;
    }

    if (now < this.impulseLockUntil) return;

    this.rollRumbleTimer -= dt;
    if (this.rollRumbleTimer <= 0) {
      if (haptics.groundRollSpeedNorm > 0.08) {
        this.rollRumbleTimer = 0.09;
        const r = haptics.groundRollSpeedNorm;
        this.triggerVibration(90, r * 0.16, r * 0.36, false);
      } else if (stalling) {
        this.rollRumbleTimer = 0.14;
        this.triggerVibration(110, 0.14, 0.3, false);
      }
    }
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(e.code);
      this.activeSource = 'keyboard';

      if (e.code === 'KeyF' || e.code === 'Enter') this.oneShotActions.fireMissile = true;
      if (e.code === 'KeyX') this.oneShotActions.deployFlare = true;
      if (e.code === 'KeyL') this.oneShotActions.cycleFlaps = true;
      if (e.code === 'KeyK') this.oneShotActions.toggleParkingBrake = true;
      if (e.code === 'KeyO') this.oneShotActions.toggleAutopilot = true;
      if (e.code === 'F3' || e.code === 'Semicolon') this.oneShotActions.toggleDiagnostics = true;
      if (e.code === 'KeyG') this.oneShotActions.toggleGear = true;
      if (e.code === 'KeyC') this.oneShotActions.switchCamera = true;
      if (e.code === 'KeyV') this.oneShotActions.cycleWeather = true;
      if (e.code === 'KeyT') this.oneShotActions.cycleTime = true;
      if (e.code === 'KeyU') this.oneShotActions.cycleAircraft = true;
      if (e.code === 'KeyZ') this.oneShotActions.toggleZoom = true;
      if (e.code === 'KeyM') this.oneShotActions.toggleMap = true;
      if (e.code === 'Backspace' || e.code === 'Backquote') this.oneShotActions.resetAircraft = true;
      if (e.code === 'Escape' || e.code === 'KeyP') this.oneShotActions.togglePause = true;
      if (e.code === 'KeyH') this.oneShotActions.cycleHud = true;
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.rightMouseFire = false;
    });
  }

  private bindPointerLook(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button === 2) {
        this.oneShotActions.fireMissile = true;
        this.rightMouseFire = true;
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.pointerDraggingLook) return;
      this.pointerDraggingLook = true;
      this.lookPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.pointerDraggingLook || e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.lookAccumX += dx * 0.0036;
      this.lookAccumY += dy * 0.0036;
    });

    const endLook = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button === 2) {
        this.rightMouseFire = false;
      }
      if (e.pointerId === this.lookPointerId) {
        this.pointerDraggingLook = false;
        this.lookPointerId = null;
      }
    };
    window.addEventListener('pointerup', endLook);
    window.addEventListener('pointercancel', endLook);
  }

  private bindGamepadEvents(): void {
    window.addEventListener('gamepadconnected', (e) => {
      this.activeGamepadIndex = e.gamepad.index;
      this.prevBtnPressed = new Array(e.gamepad.buttons.length).fill(false);
      const label = this.identifyControllerProfile(e.gamepad).profileLabel;
      this.activeSource = 'gamepad';
      this.onConnectionChange?.(true, label);
      this.triggerVibration(110, 0.3, 0.45, false);
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      const label = this.identifyControllerProfile(e.gamepad).profileLabel;
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
      }
      this.onConnectionChange?.(false, label);
    });
  }

  public identifyControllerProfile(gp: Gamepad): {
    profileLabel: string;
    compatibilityNote: string;
  } {
    const idLower = gp.id.toLowerCase();
    const isStandard = gp.mapping === 'standard';
    let profileLabel = 'Bluetooth / USB Flight Pad';

    if (idLower.includes('054c') && (idLower.includes('0ce6') || idLower.includes('dualsense'))) {
      profileLabel = 'DualSense Wireless Controller';
    } else if (
      idLower.includes('054c') ||
      idLower.includes('dualshock') ||
      idLower.includes('wireless controller')
    ) {
      profileLabel = 'DualShock 4 Controller';
    } else if (idLower.includes('xbox') || idLower.includes('045e') || idLower.includes('xinput')) {
      profileLabel = 'Xbox Wireless Controller';
    }

    const compatibilityNote = isStandard
      ? 'Standard mapping active (R2 Throttle/Thruster, R1 Missile, Square Cannon, L1 Camera).'
      : 'Custom mapping active — remap axes or buttons below if needed.';

    return { profileLabel, compatibilityNote };
  }

  private findActiveGamepad(): Gamepad | null {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (this.activeGamepadIndex !== null && pads[this.activeGamepadIndex]?.connected) {
      return pads[this.activeGamepadIndex];
    }
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) {
        this.activeGamepadIndex = p.index;
        const label = this.identifyControllerProfile(p).profileLabel;
        this.onConnectionChange?.(true, label);
        return p;
      }
    }
    return null;
  }

  public getLiveGamepadSnapshot(): GamepadSnapshot {
    const gp = this.findActiveGamepad() as ExtendedGamepad | null;
    if (!gp) {
      return {
        connected: false,
        id: 'No controller detected',
        profileLabel: 'Not Connected',
        standardMapping: false,
        vibrationSupported: typeof navigator.vibrate === 'function',
        axes: [],
        buttons: [],
        compatibilityNote:
          'Press any button on a paired PS4, DualSense, Xbox, or Bluetooth gamepad to connect.',
      };
    }

    const info = this.identifyControllerProfile(gp as unknown as Gamepad);
    const vibSupported = Boolean(
      gp.vibrationActuator?.playEffect ||
        (gp.hapticActuators && gp.hapticActuators.length > 0) ||
        typeof navigator.vibrate === 'function'
    );

    return {
      connected: true,
      id: gp.id,
      profileLabel: info.profileLabel,
      standardMapping: gp.mapping === 'standard',
      vibrationSupported: vibSupported,
      axes: gp.axes.map((a) => Number(a.toFixed(3))),
      buttons: gp.buttons.map((b) => ({ pressed: b.pressed, value: Number(b.value.toFixed(2)) })),
      compatibilityNote: info.compatibilityNote,
    };
  }

  public calibrateGamepadCenters(): boolean {
    const gp = this.findActiveGamepad();
    if (!gp) return false;
    for (let i = 0; i < 4; i++) {
      this.settings.axisCenterOffsets[i] = gp.axes[i] ?? 0;
    }
    this.saveSettings();
    return true;
  }

  public listenForNextGamepadInput(
    kind: 'button' | 'axis',
    cb: (kind: 'button' | 'axis', index: number) => void
  ): void {
    this.remapCaptureCallback = (detectedKind, index) => {
      if (detectedKind === kind) {
        this.remapCaptureCallback = null;
        cb(detectedKind, index);
      }
    };
  }

  public cancelRemapListen(): void {
    this.remapCaptureCallback = null;
  }

  public triggerUiAction(action: keyof typeof this.oneShotActions): void {
    this.oneShotActions[action] = true;
  }

  public consumeHudCycle(): boolean {
    const v = this.oneShotActions.cycleHud;
    this.oneShotActions.cycleHud = false;
    return v;
  }

  public async enableGyroscope(enable: boolean): Promise<boolean> {
    if (!enable) {
      this.settings.gyroEnabled = false;
      this.gyroPitch = 0;
      this.gyroRoll = 0;
      this.gyroBaselinePitchDeg = null;
      this.gyroBaselineRollDeg = null;
      this.saveSettings();
      return false;
    }
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        if (res !== 'granted') return false;
      } catch {
        return false;
      }
    }
    if (!this.gyroBound) {
      this.gyroBound = true;
      window.addEventListener('deviceorientation', (ev) => {
        if (!this.settings.gyroEnabled || ev.beta === null || ev.gamma === null) return;
        // Orientation-aware mapping (see gyroTiltToPitchRoll): in portrait the
        // pitch axis is beta; in landscape it is gamma, with the sign set by
        // which way the device was rotated. Baseline = the hold posture at
        // enable time, so neutral stick is wherever the player holds the phone.
        const { pitchRawDeg, rollRawDeg } = gyroTiltToPitchRoll(
          ev.beta,
          ev.gamma,
          getScreenOrientationAngle()
        );
        if (this.gyroBaselinePitchDeg === null || this.gyroBaselineRollDeg === null) {
          this.gyroBaselinePitchDeg = pitchRawDeg;
          this.gyroBaselineRollDeg = rollRawDeg;
        }
        this.gyroPitch = clamp(
          (pitchRawDeg - this.gyroBaselinePitchDeg) / GYRO_PITCH_SCALE_DEG,
          -1,
          1
        );
        this.gyroRoll = clamp(
          (rollRawDeg - this.gyroBaselineRollDeg) / GYRO_ROLL_SCALE_DEG,
          -1,
          1
        );
      });
    }
    this.gyroBaselinePitchDeg = null;
    this.gyroBaselineRollDeg = null;
    this.settings.gyroEnabled = true;
    this.saveSettings();
    return true;
  }

  /** Re-capture the gyro neutral posture (call after the player re-holds the phone). */
  public recalibrateGyro(): void {
    this.gyroBaselinePitchDeg = null;
    this.gyroBaselineRollDeg = null;
  }

  public notifyTouchUsed(): void {
    this.touchActive = true;
    this.activeSource = 'touch';
  }

  private processAxis(raw: number, centerOffset = 0): number {
    return processGamepadAxisValue(
      raw,
      centerOffset,
      this.settings.deadzone,
      this.settings.sensitivity
    );
  }

  public poll(inMenu = false): ControlInputs {
    // Sign convention (100% consistent across Keyboard, Touch & Gamepad):
    // pitch > 0 => CLIMB (Nose Up) | pitch < 0 => DIVE (Nose Down)
    // roll  < 0 => BANK/TURN LEFT  | roll  > 0 => BANK/TURN RIGHT
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let throttleDelta = 0;
    let throttleDirect: number | null = null;
    let afterburner = false;
    let airbrake = false;
    let fireCannon = false;
    let barrelRollDir = 0;
    let trimDelta = 0;

    const menuNav: MenuNavActions = {
      up: false,
      down: false,
      left: false,
      right: false,
      confirm: false,
      back: false,
      prevTab: false,
      nextTab: false,
    };

    // Keyboard flight stick — classic Dream Flight, keys match the touch stick:
    // ArrowDown / S = stick DOWN = climb (+1), ArrowUp / W = stick UP = dive (-1).
    pitch += mapKeyboardPitchFromCodes(this.keys);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) roll -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) roll += 1;
    if (this.keys.has('KeyQ')) yaw -= 1;
    if (this.keys.has('KeyE')) yaw += 1;

    // Deliberate evasive 360 barrel roll when holding Alt + A/D
    if (this.keys.has('AltLeft') || this.keys.has('AltRight')) {
      if (roll < -0.2) barrelRollDir = -1;
      else if (roll > 0.2) barrelRollDir = 1;
    }

    if (
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyR') ||
      this.keys.has('Equal')
    ) {
      throttleDelta += 1;
    }
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Tab')) {
      afterburner = true;
    }
    if (
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.keys.has('Minus')
    ) {
      throttleDelta -= 1;
    }
    if (this.keys.has('KeyB')) {
      airbrake = true;
    }
    if (this.keys.has('Space')) {
      fireCannon = true;
    }
    if (this.keys.has('BracketRight')) trimDelta += 1;
    if (this.keys.has('BracketLeft')) trimDelta -= 1;

    // Optional Gyroscope tilt control
    if (this.settings.gyroEnabled && !inMenu) {
      if (Math.abs(this.gyroRoll) > 0.04 || Math.abs(this.gyroPitch) > 0.04) {
        roll += this.gyroRoll;
        pitch += this.gyroPitch;
        this.activeSource = 'gyro';
      }
    }

    // Touch controls: UIManager sets touchStickY = dy/maxRadius (screen coords,
    // DOWN positive), and classic Dream Flight says stick DOWN = climb (+pitch).
    // No negation here — mapTouchStickPitch keeps the stick's own sign.
    if (Math.abs(this.touchStickX) > 0.01 || Math.abs(this.touchStickY) > 0.01) {
      const curveX = applyStickCurve(this.touchStickX);
      const curveY = mapTouchStickPitch(this.touchStickY);
      roll += curveX * this.settings.sensitivity;
      pitch += curveY * this.settings.sensitivity;
      this.activeSource = 'touch';
    }
    if (Math.abs(this.touchYaw) > 0.01) {
      yaw += this.touchYaw;
      this.activeSource = 'touch';
    }
    if (this.touchThrottleDirect !== null) {
      throttleDirect = this.touchThrottleDirect;
      this.activeSource = 'touch';
    }
    if (this.touchAfterburner) {
      afterburner = true;
      throttleDelta += 1;
      this.activeSource = 'touch';
    }
    if (this.touchAirbrake) {
      airbrake = true;
    }
    if (this.touchCannonHold) {
      fireCannon = true;
      this.activeSource = 'touch';
    }

    const nowMs = performance.now();
    const gp = this.findActiveGamepad();
    if (gp) {
      const m = this.settings.mapping;

      if (this.remapCaptureCallback) {
        for (let b = 0; b < gp.buttons.length; b++) {
          if (gp.buttons[b].pressed && !this.prevBtnPressed[b]) {
            this.remapCaptureCallback('button', b);
            break;
          }
        }
        for (let a = 0; a < gp.axes.length; a++) {
          if (Math.abs(gp.axes[a] - (this.settings.axisCenterOffsets[a] || 0)) > 0.65) {
            this.remapCaptureCallback('axis', a);
            break;
          }
        }
      }

      const gpRoll = this.processAxis(
        gp.axes[m.rollAxis] ?? 0,
        this.settings.axisCenterOffsets[m.rollAxis] || 0
      );
      // Classic Dream Flight: W3C gamepad axis 1 is +1 when the stick is pushed
      // DOWN, and stick DOWN = climb (+pitch). Use the raw axis — do NOT negate.
      const gpPitch = this.processAxis(
        gp.axes[m.pitchAxis] ?? 0,
        this.settings.axisCenterOffsets[m.pitchAxis] || 0
      );
      const gpYaw = this.processAxis(
        gp.axes[m.yawAxis] ?? 0,
        this.settings.axisCenterOffsets[m.yawAxis] || 0
      );

      const rightStickY =
        gp.axes.length > 3
          ? this.processAxis(gp.axes[3] ?? 0, this.settings.axisCenterOffsets[3] || 0)
          : 0;

      if (!inMenu) {
        if (Math.abs(gpYaw) > 0.05) {
          this.lookAccumX += gpYaw * 0.025;
        }
        if (Math.abs(rightStickY) > 0.05) {
          this.lookAccumY += rightStickY * 0.024;
        }
      }

      const r2Val = gp.buttons[m.throttleUpBtn]?.value ?? 0;
      const l2Val = gp.buttons[m.throttleDownBtn]?.value ?? 0;

      if (
        Math.abs(gpRoll) > 0.02 ||
        Math.abs(gpPitch) > 0.02 ||
        Math.abs(gpYaw) > 0.02 ||
        r2Val > 0.05 ||
        l2Val > 0.05
      ) {
        this.activeSource = 'gamepad';
      }

      const checkJustPressed = (btnIdx: number): boolean => {
        const now = Boolean(gp.buttons[btnIdx]?.pressed);
        const was = Boolean(this.prevBtnPressed[btnIdx]);
        if (now) this.activeSource = 'gamepad';
        return now && !was;
      };

      if (checkJustPressed(m.pauseBtn)) this.oneShotActions.togglePause = true;

      if (inMenu) {
        if (checkJustPressed(12)) menuNav.up = true;
        if (checkJustPressed(13)) menuNav.down = true;
        if (checkJustPressed(14)) menuNav.left = true;
        if (checkJustPressed(15)) menuNav.right = true;
        if (checkJustPressed(m.gearBtn)) menuNav.confirm = true;
        if (checkJustPressed(m.flareBtn)) menuNav.back = true;
        if (checkJustPressed(m.cameraBtn)) menuNav.prevTab = true;
        if (checkJustPressed(m.fireMissileBtn)) menuNav.nextTab = true;

        if (nowMs > this.stickNavCooldown) {
          // Menu nav is NOT flight pitch: stick UP moves the selection UP.
          // Stick up = axis -1 = gpPitch negative.
          if (gpPitch < -0.58) {
            menuNav.up = true;
            this.stickNavCooldown = nowMs + 210;
          } else if (gpPitch > 0.58) {
            menuNav.down = true;
            this.stickNavCooldown = nowMs + 210;
          } else if (gpRoll < -0.58) {
            menuNav.left = true;
            this.stickNavCooldown = nowMs + 210;
          } else if (gpRoll > 0.58) {
            menuNav.right = true;
            this.stickNavCooldown = nowMs + 210;
          }
        }
      } else {
        roll += gpRoll;
        pitch += gpPitch;
        yaw += gpYaw;
        throttleDelta += (r2Val - l2Val) * 1.25;

        if (r2Val > 0.88 || gp.buttons[m.afterburnerBtn]?.pressed) {
          afterburner = true;
        }
        if (l2Val > 0.72) {
          airbrake = true;
        }
        if (gp.buttons[m.fireCannonBtn]?.pressed) {
          fireCannon = true;
        }

        if (checkJustPressed(m.fireMissileBtn)) this.oneShotActions.fireMissile = true;
        if (checkJustPressed(m.flareBtn)) this.oneShotActions.deployFlare = true;
        if (checkJustPressed(m.cameraBtn)) this.oneShotActions.switchCamera = true;
        if (checkJustPressed(m.weatherBtn)) this.oneShotActions.cycleWeather = true;
        if (checkJustPressed(m.timeBtn)) this.oneShotActions.cycleTime = true;
        if (checkJustPressed(m.gearBtn)) this.oneShotActions.toggleGear = true;
        if (checkJustPressed(m.resetBtn)) this.oneShotActions.toggleMap = true;
        if (checkJustPressed(m.hudBtn)) this.oneShotActions.cycleHud = true;
        if (checkJustPressed(m.zoomBtn)) this.oneShotActions.toggleZoom = true;
        if (checkJustPressed(12)) this.oneShotActions.cycleTime = true;
        if (checkJustPressed(14)) this.oneShotActions.cycleAircraft = true;
      }

      for (let b = 0; b < gp.buttons.length; b++) {
        this.prevBtnPressed[b] = gp.buttons[b].pressed;
      }
    }

    pitch *= this.settings.pitchSensitivity ?? 1.0;
    roll *= this.settings.rollSensitivity ?? 1.0;
    yaw *= this.settings.yawSensitivity ?? 1.0;

    if (this.settings.invertPitch) {
      pitch = -pitch;
    }
    if (this.settings.invertRoll) {
      roll = -roll;
    }

    const out: ControlInputs = {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      yaw: clamp(yaw, -1, 1),
      throttleDelta: clamp(throttleDelta, -1, 1),
      throttleDirect,
      afterburner,
      airbrake,
      fireMissile: this.oneShotActions.fireMissile,
      fireCannon,
      deployFlare: this.oneShotActions.deployFlare,
      barrelRollDir,
      cycleFlaps: this.oneShotActions.cycleFlaps,
      toggleParkingBrake: this.oneShotActions.toggleParkingBrake,
      toggleAutopilot: this.oneShotActions.toggleAutopilot,
      trimDelta,
      toggleDiagnostics: this.oneShotActions.toggleDiagnostics,
      toggleGear: this.oneShotActions.toggleGear,
      switchCamera: this.oneShotActions.switchCamera,
      cycleWeather: this.oneShotActions.cycleWeather,
      cycleTime: this.oneShotActions.cycleTime,
      cycleAircraft: this.oneShotActions.cycleAircraft,
      toggleZoom: this.oneShotActions.toggleZoom,
      toggleMap: this.oneShotActions.toggleMap,
      resetAircraft: this.oneShotActions.resetAircraft,
      togglePause: this.oneShotActions.togglePause,
      lookDeltaX: this.lookAccumX,
      lookDeltaY: this.lookAccumY,
      activeSource: this.activeSource,
      menuNav,
    };

    this.oneShotActions.fireMissile = false;
    this.oneShotActions.deployFlare = false;
    this.oneShotActions.cycleFlaps = false;
    this.oneShotActions.toggleParkingBrake = false;
    this.oneShotActions.toggleAutopilot = false;
    this.oneShotActions.toggleDiagnostics = false;
    this.oneShotActions.toggleGear = false;
    this.oneShotActions.switchCamera = false;
    this.oneShotActions.cycleWeather = false;
    this.oneShotActions.cycleTime = false;
    this.oneShotActions.cycleAircraft = false;
    this.oneShotActions.toggleZoom = false;
    this.oneShotActions.toggleMap = false;
    this.oneShotActions.resetAircraft = false;
    this.oneShotActions.togglePause = false;
    this.lookAccumX = 0;
    this.lookAccumY = 0;
    this.touchThrottleDirect = null;

    return out;
  }

  public getGamepadButtonLabel(action: keyof ControllerMapping): string {
    const idx = this.settings.mapping[action];
    const labels: Record<number, string> = {
      0: '✕',
      1: '○',
      2: '□',
      3: '△',
      4: 'L1',
      5: 'R1',
      6: 'L2',
      7: 'R2',
      8: 'Map',
      9: 'Opt',
      10: 'L3',
      11: 'R3',
      12: 'D↑',
      13: 'D↓',
      14: 'D←',
      15: 'D→',
    };
    return labels[idx] ?? `B${idx}`;
  }

  public getActionGamepadLabel(action: string): string {
    const map: Record<string, keyof ControllerMapping> = {
      missile: 'fireMissileBtn',
      cannon: 'fireCannonBtn',
      flare: 'flareBtn',
      afterburner: 'afterburnerBtn',
      camera: 'cameraBtn',
      weather: 'weatherBtn',
      time: 'timeBtn',
      gear: 'gearBtn',
      airbrake: 'airbrakeBtn',
      reset: 'resetBtn',
      pause: 'pauseBtn',
      hud: 'hudBtn',
      zoom: 'zoomBtn',
    };
    const k = map[action];
    return k ? this.getGamepadButtonLabel(k) : '';
  }

  public isGamepadConnected(): boolean {
    return this.findActiveGamepad() !== null;
  }

  public isTouchDevice(): boolean {
    return (
      this.touchActive ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    );
  }
}
