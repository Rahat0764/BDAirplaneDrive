import { AIRCRAFT_SPECS } from '../aircraft/AircraftModel';
import { AircraftVariantId, AudioSettings, CameraModeId, FlightTelemetry } from '../types';
import { clamp } from '../utils/noise';

const AUDIO_STORAGE_KEY = 'dream_flight_audio_v4';

const AMBIENT_CHORDS: number[][] = [
  [146.83, 220.0, 293.66, 369.99],
  [130.81, 196.0, 261.63, 329.63],
  [164.81, 246.94, 329.63, 392.0],
  [110.0, 164.81, 220.0, 261.63],
];

export class AudioSystem {
  public settings: AudioSettings = {
    masterEnabled: true,
    masterVolume: 0.9,
    engineVolume: 0.54,
    combatVolume: 0.65,
    cockpitAlertsVolume: 0.6,
    ambientVolume: 0.52,
    musicVolume: 0.34,
    musicMuted: false,
  };

  private ctx: AudioContext | null = null;
  private initialized = false;
  private noiseBuf: AudioBuffer | null = null;

  // Multi-layer Jet / Prop Engine Graph
  private engineMasterGain!: GainNode;
  private cockpitMuffleFilter!: BiquadFilterNode;
  private turbineOsc1!: OscillatorNode;
  private turbineOsc2!: OscillatorNode;
  private turbineGain!: GainNode;
  private jetRoarGain!: GainNode;
  private jetRoarFilter!: BiquadFilterNode;
  private afterburnerGain!: GainNode;
  private afterburnerFilter!: BiquadFilterNode;

  // Aerodynamic slipstream wind & ground tire roll
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private tireRollGain!: GainNode;

  // Procedural rain loop (filtered noise, driven by weather rain intensity)
  private rainGain!: GainNode;

  // Music bus
  private musicMasterGain!: GainNode;
  private chordIndex = 0;
  private chordTimer = 0;

  // Tactical Seeker / Threat Warning Timers
  private lockState: 'NONE' | 'TRACKING' | 'LOCKED' = 'NONE';
  private incomingThreat = false;
  private tonePulseTimer = 0;
  private gpwsCooldown = 0;
  private prevAfterburner = false;

  constructor() {
    this.loadSettings();
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
      if (raw) {
        this.settings = { ...this.settings, ...JSON.parse(raw) };
      }
    } catch {
      // Ignore
    }
  }

  public saveSettings(): void {
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore
    }
  }

  public unlockAndStart(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupGraph();
      this.initialized = true;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const len = sampleRate * seconds;
    const buffer = ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.032;
      b1 = 0.982 * b1 + white * 0.038;
      b2 = 0.94 * b2 + white * 0.062;
      data[i] = clamp((b0 + b1 + b2 + white * 0.14) * 0.44, -1, 1);
    }
    return buffer;
  }

  private setupGraph(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.noiseBuf = this.createNoiseBuffer(ctx, 4);

    this.cockpitMuffleFilter = ctx.createBiquadFilter();
    this.cockpitMuffleFilter.type = 'lowpass';
    this.cockpitMuffleFilter.frequency.value = 12000;
    this.cockpitMuffleFilter.connect(ctx.destination);

    this.engineMasterGain = ctx.createGain();
    this.engineMasterGain.gain.value = 0;
    this.engineMasterGain.connect(this.cockpitMuffleFilter);

    // 1. N1/N2 Turbine Compressor Whine / Prop Harmonics
    this.turbineGain = ctx.createGain();
    this.turbineGain.gain.value = 0.25;

    const turbFilter = ctx.createBiquadFilter();
    turbFilter.type = 'bandpass';
    turbFilter.frequency.value = 420;
    turbFilter.Q.value = 2.4;

    this.turbineOsc1 = ctx.createOscillator();
    this.turbineOsc1.type = 'sawtooth';
    this.turbineOsc1.frequency.value = 140;

    this.turbineOsc2 = ctx.createOscillator();
    this.turbineOsc2.type = 'triangle';
    this.turbineOsc2.frequency.value = 285;

    this.turbineOsc1.connect(turbFilter);
    this.turbineOsc2.connect(turbFilter);
    turbFilter.connect(this.turbineGain);
    this.turbineGain.connect(this.engineMasterGain);
    this.turbineOsc1.start();
    this.turbineOsc2.start();

    // 2. Jet Core Combustion Rush / Bypass Noise
    const jetSrc = ctx.createBufferSource();
    jetSrc.buffer = this.noiseBuf;
    jetSrc.loop = true;

    this.jetRoarFilter = ctx.createBiquadFilter();
    this.jetRoarFilter.type = 'lowpass';
    this.jetRoarFilter.frequency.value = 380;
    this.jetRoarFilter.Q.value = 0.9;

    this.jetRoarGain = ctx.createGain();
    this.jetRoarGain.gain.value = 0.45;

    jetSrc.connect(this.jetRoarFilter);
    this.jetRoarFilter.connect(this.jetRoarGain);
    this.jetRoarGain.connect(this.engineMasterGain);
    jetSrc.start();

    // 3. Afterburner Deep Plasma Thruster Roar
    const abSrc = ctx.createBufferSource();
    abSrc.buffer = this.noiseBuf;
    abSrc.loop = true;

    this.afterburnerFilter = ctx.createBiquadFilter();
    this.afterburnerFilter.type = 'lowpass';
    this.afterburnerFilter.frequency.value = 260;
    this.afterburnerFilter.Q.value = 1.6;

    this.afterburnerGain = ctx.createGain();
    this.afterburnerGain.gain.value = 0.0;

    abSrc.connect(this.afterburnerFilter);
    this.afterburnerFilter.connect(this.afterburnerGain);
    this.afterburnerGain.connect(this.engineMasterGain);
    abSrc.start();

    // 4. Aerodynamic Slipstream Wind
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuf;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 380;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.cockpitMuffleFilter);
    windSrc.start();

    // 4b. Rain patter loop (silent until weather drives it)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.45;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.cockpitMuffleFilter);
    rainSrc.start();

    // 5. Ground Wheel Tire Rolling Rumble
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = this.noiseBuf;
    tireSrc.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'lowpass';
    tireFilter.frequency.value = 115;
    this.tireRollGain = ctx.createGain();
    this.tireRollGain.gain.value = 0;
    tireSrc.connect(tireFilter);
    tireFilter.connect(this.tireRollGain);
    this.tireRollGain.connect(ctx.destination);
    tireSrc.start();

    // 6. Ambient Flight Soundtrack Bus
    this.musicMasterGain = ctx.createGain();
    this.musicMasterGain.gain.value = 0;
    this.musicMasterGain.connect(ctx.destination);
  }

  public setLockToneState(
    state: 'NONE' | 'TRACKING' | 'LOCKED',
    incomingThreat: boolean
  ): void {
    this.lockState = state;
    this.incomingThreat = incomingThreat;
  }

  public playMissileLaunch(): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled || !this.noiseBuf) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = this.settings.combatVolume * (this.settings.masterVolume ?? 0.9);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.65);
    bp.Q.value = 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32 * vol, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.75);
  }

  public playCannonShot(): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = this.settings.combatVolume * (this.settings.masterVolume ?? 0.9);

    // Punchy pulse cannon burst
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.048);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.052);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playFlarePop(): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16 * this.settings.combatVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playExplosion(distanceM: number): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled || !this.noiseBuf) return;
    const ctx = this.ctx;
    // Speed-of-sound delay capped gently for responsive gameplay feel
    const delay = clamp(distanceM / 1200, 0, 0.55);
    const start = ctx.currentTime + delay;
    const atten = clamp(1 - distanceM / 6800, 0.12, 1.0);
    const vol = atten * this.settings.combatVolume * (this.settings.masterVolume ?? 0.9);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340 * atten + 90, start);
    lp.frequency.exponentialRampToValueAtTime(55, start + 1.1);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(0.46 * vol, start + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);

    src.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    src.start(start);
    src.stop(start + 1.3);
  }

  public playSonicBoom(): void {
    this.playExplosion(120);
  }

  public playThunder(distanceM: number): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled || !this.noiseBuf) return;
    const ctx = this.ctx;
    const delay = clamp(distanceM / 950, 0.15, 1.4);
    const start = ctx.currentTime + delay;
    const atten = clamp(1 - distanceM / 7500, 0.18, 0.9);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 160;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(0.38 * atten * this.settings.ambientVolume, start + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 2.6);

    src.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    src.start(start);
    src.stop(start + 2.7);
  }

  public playTouchdownSound(intensity: number, isWater = false): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = isWater ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isWater ? 170 : 125, now);
    osc.frequency.exponentialRampToValueAtTime(isWater ? 58 : 38, now + 0.16);

    const g = ctx.createGain();
    const peak = Math.min(0.26, 0.06 + intensity * 0.16) * this.settings.engineVolume;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.01, peak), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Short mechanical clunk for gear / flap movement. */
  public playServoClunk(): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = (this.settings.cockpitAlertsVolume ?? 0.6) * 0.5;
    // Low thud + brief metallic click
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    const click = ctx.createOscillator();
    click.type = 'square';
    click.frequency.setValueAtTime(1250, now + 0.05);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.05 * vol, now + 0.05);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    click.connect(cg);
    cg.connect(ctx.destination);
    click.start(now + 0.05);
    click.stop(now + 0.1);
  }

  public playUiChime(higher = false): void {
    if (!this.ctx || !this.initialized || !this.settings.masterEnabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(higher ? 740 : 540, now);
    osc.frequency.exponentialRampToValueAtTime(higher ? 980 : 680, now + 0.075);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  private playAlertBeep(freq1: number, freq2: number, durSec: number): void {
    if (!this.ctx || !this.initialized) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = (this.settings.cockpitAlertsVolume ?? 0.6) * 0.09;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq1, now);
    osc.frequency.setValueAtTime(freq2, now + durSec * 0.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
    osc.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.01);
  }

  private playAmbientPad(freqs: number[], durationSec: number): void {
    if (!this.ctx || !this.initialized) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.08, now + durationSec * 0.35);
      env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec + 1.2);
      osc.connect(env);
      env.connect(this.musicMasterGain);
      osc.start(now);
      osc.stop(now + durationSec + 1.3);
    }
  }

  public update(
    dt: number,
    telemetry: FlightTelemetry,
    variant: AircraftVariantId,
    cameraMode: CameraModeId,
    paused: boolean,
    inMenu: boolean,
    rainIntensity = 0
  ): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;
    const master = this.settings.masterVolume ?? 0.9;

    if (!this.settings.masterEnabled || paused) {
      this.engineMasterGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      this.rainGain.gain.setTargetAtTime(0, now, 0.08);
      this.tireRollGain.gain.setTargetAtTime(0, now, 0.08);
      this.musicMasterGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    const spec = AIRCRAFT_SPECS[variant];
    const menuAtten = inMenu ? 0.32 : 1.0;

    // Cockpit interior sound damping vs crisp exterior camera sound
    const targetCutoff = cameraMode === 'cockpit' && !inMenu ? 1550 : 12000;
    this.cockpitMuffleFilter.frequency.setTargetAtTime(targetCutoff, now, 0.08);

    // Sonic boom trigger
    if (telemetry.sonicBoomJustTriggered && !inMenu) {
      this.playSonicBoom();
    }

    // Afterburner ignition thump
    if (telemetry.afterburnerActive && !this.prevAfterburner && !inMenu) {
      this.playExplosion(950);
    }
    this.prevAfterburner = telemetry.afterburnerActive;

    // 1. Aircraft-Specific Engine Synthesis (Jet Turbofan vs Propeller)
    if (spec.isJet) {
      const n1Freq = (spec.isFighter ? 165 : 135) + telemetry.rpmNormalized * 310;
      this.turbineOsc1.frequency.setTargetAtTime(n1Freq, now, 0.07);
      this.turbineOsc2.frequency.setTargetAtTime(n1Freq * 1.62, now, 0.07);
      this.turbineGain.gain.setTargetAtTime(0.11 + telemetry.rpmNormalized * 0.14, now, 0.08);

      this.jetRoarFilter.frequency.setTargetAtTime(
        220 + telemetry.rpmNormalized * 620,
        now,
        0.08
      );
      this.jetRoarGain.gain.setTargetAtTime(0.32 + telemetry.rpmNormalized * 0.45, now, 0.08);
      this.afterburnerGain.gain.setTargetAtTime(telemetry.afterburnerAmount * 0.95, now, 0.06);
    } else {
      const propFreq = 42 + telemetry.rpmNormalized * 64;
      this.turbineOsc1.frequency.setTargetAtTime(propFreq, now, 0.08);
      this.turbineOsc2.frequency.setTargetAtTime(propFreq * 2.0, now, 0.08);
      this.turbineGain.gain.setTargetAtTime(0.34, now, 0.08);
      this.jetRoarGain.gain.setTargetAtTime(0.14, now, 0.08);
      this.afterburnerGain.gain.setTargetAtTime(0, now, 0.05);
    }

    const engTarget =
      telemetry.engineFailed || telemetry.fuelPercent <= 0
        ? 0
        : this.settings.engineVolume *
          master *
          (0.08 + telemetry.rpmNormalized * 0.19 + telemetry.afterburnerAmount * 0.14) *
          menuAtten;
    this.engineMasterGain.gain.setTargetAtTime(engTarget, now, 0.08);

    // 2. High-Speed Slipstream Wind & G-Load Buffet
    const speedNorm = clamp(telemetry.airspeedKts / 550, 0, 1.4);
    const gRush = clamp((Math.abs(telemetry.gForce) - 2) / 6, 0, 1) * 0.35;
    this.windFilter.frequency.setTargetAtTime(
      260 + speedNorm * 680 + gRush * 260,
      now,
      0.1
    );
    this.windGain.gain.setTargetAtTime(
      this.settings.ambientVolume * master * (0.025 + speedNorm * 0.16 + gRush * 0.08) * menuAtten,
      now,
      0.1
    );

    // 2b. Rain patter, driven by the active weather preset
    this.rainGain.gain.setTargetAtTime(
      this.settings.ambientVolume * master * clamp(rainIntensity, 0, 1) * 0.14 * menuAtten,
      now,
      0.15
    );

    // 3. Ground Wheel Rolling Audio
    const rollTarget = telemetry.onGround
      ? telemetry.haptics.groundRollSpeedNorm * 0.18 * this.settings.engineVolume * master * menuAtten
      : 0;
    this.tireRollGain.gain.setTargetAtTime(rollTarget, now, 0.06);

    // 4. Seeker Lock, RWR Threat & Cockpit GPWS Alerts
    if (!inMenu) {
      this.tonePulseTimer -= dt;
      if (this.incomingThreat && this.tonePulseTimer <= 0) {
        this.tonePulseTimer = 0.18;
        this.playAlertBeep(1480, 1120, 0.13);
      } else if (this.lockState === 'LOCKED' && this.tonePulseTimer <= 0) {
        this.tonePulseTimer = 0.14;
        this.playAlertBeep(1180, 1180, 0.11);
      } else if (this.lockState === 'TRACKING' && this.tonePulseTimer <= 0) {
        this.tonePulseTimer = 0.28;
        this.playAlertBeep(540, 590, 0.09);
      }

      this.gpwsCooldown -= dt;
      if ((telemetry.pullUpWarning || telemetry.stalling) && this.gpwsCooldown <= 0) {
        this.gpwsCooldown = 0.65;
        this.playAlertBeep(
          telemetry.pullUpWarning ? 960 : 680,
          telemetry.pullUpWarning ? 720 : 520,
          0.22
        );
      }
    }

    // 5. Subtle Atmospheric Flight Pad Music
    const musicTarget = this.settings.musicMuted
      ? 0
      : this.settings.musicVolume * master * 0.22;
    this.musicMasterGain.gain.setTargetAtTime(musicTarget, now, 0.25);

    if (!this.settings.musicMuted && this.settings.musicVolume > 0.01) {
      this.chordTimer += dt;
      if (this.chordTimer >= 8.5) {
        this.chordTimer = 0;
        this.chordIndex = (this.chordIndex + 1) % AMBIENT_CHORDS.length;
        this.playAmbientPad(AMBIENT_CHORDS[this.chordIndex], 8.5);
      }
    }
  }
}
