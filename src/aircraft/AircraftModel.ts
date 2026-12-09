import * as THREE from 'three';
import { AircraftSpec, AircraftVariantId, FlightTelemetry, LiveryId } from '../types';
import { clamp } from '../utils/noise';

export const AIRCRAFT_SPECS: Record<AircraftVariantId, AircraftSpec> = {
  raptor: {
    id: 'raptor',
    category: 'fighter',
    name: 'Strike Raptor',
    roleTag: '5TH-GEN STEALTH AIR SUPERIORITY',
    subtitle: 'Twin-Turbofan Supersonic Stealth Fighter · Mach 1.85',
    description:
      'Twin thrust-vectoring turbofans with plasma afterburners, clipped diamond delta wings, canted twin tails, 9G Fly-By-Wire agility, 6 Seeker missiles & pulse cannon.',
    isFighter: true,
    isJet: true,
    hasAfterburner: true,
    engineCount: 2,
    missileCapacity: 6,
    hasCannon: true,
    fuelCapacityKg: 8200,
    fuelBurnRateKgPerSec: 1.85,
    cruiseSpeedKts: 520,
    maxSpeedKts: 760,
    afterburnerMaxKts: 1210,
    stallSpeedKts: 108,
    rollRate: 3.1,
    pitchRate: 1.28,
    yawRate: 1.05,
    maxG: 9.0,
    liftFactor: 1.0,
    wingSpan: 13.56,
    massKg: 19700,
    wingAreaM2: 78.04,
    enginePowerW: 0,
    propEfficiency: 0,
    maxStaticThrustN: 208000,
    afterburnerThrustN: 342000,
    cd0: 0.0175,
    oswaldEfficiency: 0.82,
    cl0: 0.14,
    clAlphaPerRad: 4.35,
    clMax: 1.68,
    primaryColor: '#93a9bd',
    secondaryColor: '#475569',
    accentColor: '#22d3ee',
  },
  viper: {
    id: 'viper',
    category: 'fighter',
    name: 'Viper Bengal',
    roleTag: 'MULTIROLE TACTICAL STRIKE FIGHTER',
    subtitle: 'Agile Single-Engine Supersonic Fighter · Mach 1.68',
    description:
      'Frameless bubble canopy, ventral chin intake, razor-sharp roll rate, high-output turbofan afterburner, 6 tactical Seeker missiles & rapid-fire pulse cannon.',
    isFighter: true,
    isJet: true,
    hasAfterburner: true,
    engineCount: 1,
    missileCapacity: 6,
    hasCannon: true,
    fuelCapacityKg: 4200,
    fuelBurnRateKgPerSec: 1.15,
    cruiseSpeedKts: 490,
    maxSpeedKts: 720,
    afterburnerMaxKts: 1120,
    stallSpeedKts: 104,
    rollRate: 3.55,
    pitchRate: 1.38,
    yawRate: 1.1,
    maxG: 9.0,
    liftFactor: 1.0,
    wingSpan: 9.96,
    massKg: 12100,
    wingAreaM2: 27.87,
    enginePowerW: 0,
    propEfficiency: 0,
    maxStaticThrustN: 98000,
    afterburnerThrustN: 168000,
    cd0: 0.0185,
    oswaldEfficiency: 0.79,
    cl0: 0.16,
    clAlphaPerRad: 4.5,
    clMax: 1.72,
    primaryColor: '#aebfcc',
    secondaryColor: '#526173',
    accentColor: '#34d399',
  },
  felon: {
    id: 'felon',
    category: 'fighter',
    name: 'Felon',
    roleTag: 'HEAVY SUPER-MANEUVERABLE INTERCEPTOR',
    subtitle: 'Twin-Engine Blended-Body Heavy Fighter · Mach 1.92',
    description:
      'Wide blended wing-body lifting airframe with extreme high-alpha turn authority, twin plasma afterburners, 8 heavy Seeker missiles & pulse cannon.',
    isFighter: true,
    isJet: true,
    hasAfterburner: true,
    engineCount: 2,
    missileCapacity: 8,
    hasCannon: true,
    fuelCapacityKg: 10300,
    fuelBurnRateKgPerSec: 2.1,
    cruiseSpeedKts: 540,
    maxSpeedKts: 780,
    afterburnerMaxKts: 1265,
    stallSpeedKts: 106,
    rollRate: 2.95,
    pitchRate: 1.34,
    yawRate: 1.18,
    maxG: 9.5,
    liftFactor: 1.05,
    wingSpan: 14.1,
    massKg: 21500,
    wingAreaM2: 78.8,
    enginePowerW: 0,
    propEfficiency: 0,
    maxStaticThrustN: 220000,
    afterburnerThrustN: 368000,
    cd0: 0.018,
    oswaldEfficiency: 0.83,
    cl0: 0.16,
    clAlphaPerRad: 4.45,
    clMax: 1.78,
    primaryColor: '#9db4c6',
    secondaryColor: '#40546b',
    accentColor: '#fb7185',
  },
  airliner: {
    id: 'airliner',
    category: 'commercial',
    name: 'B787-9 Dreamliner',
    roleTag: 'COMMERCIAL NARROW-BODY AIRLINER',
    subtitle: 'Twin High-Bypass Turbofan Passenger Jet · 495 KTS',
    description:
      'Inter-island commercial passenger jetliner with under-wing high-bypass turbofans, scimitar winglets, illuminated cabin windows, smooth heavy inertia & full flaps.',
    isFighter: false,
    isJet: true,
    hasAfterburner: false,
    engineCount: 2,
    missileCapacity: 0,
    hasCannon: false,
    fuelCapacityKg: 20800,
    fuelBurnRateKgPerSec: 0.82,
    cruiseSpeedKts: 445,
    maxSpeedKts: 515,
    afterburnerMaxKts: 515,
    stallSpeedKts: 112,
    rollRate: 1.05,
    pitchRate: 0.62,
    yawRate: 0.62,
    maxG: 2.8,
    liftFactor: 1.0,
    wingSpan: 28.8,
    massKg: 58000,
    wingAreaM2: 124.6,
    enginePowerW: 0,
    propEfficiency: 0,
    maxStaticThrustN: 242000,
    afterburnerThrustN: 242000,
    cd0: 0.021,
    oswaldEfficiency: 0.85,
    cl0: 0.28,
    clAlphaPerRad: 5.1,
    clMax: 1.85,
    primaryColor: '#f8fafc',
    secondaryColor: '#0f766e',
    accentColor: '#e11d48',
  },
  bizjet: {
    id: 'bizjet',
    category: 'commercial',
    name: 'Citation XLS Executive',
    roleTag: 'HIGH-SPEED PRIVATE BUSINESS JET',
    subtitle: 'Rear Twin-Turbofan T-Tail Executive Jet · 475 KTS',
    description:
      'Fast inter-island VIP executive jet combining sport-plane responsiveness with high-altitude transonic cruise above the cumulus cloud sea.',
    isFighter: false,
    isJet: true,
    hasAfterburner: false,
    engineCount: 2,
    missileCapacity: 0,
    hasCannon: false,
    fuelCapacityKg: 3100,
    fuelBurnRateKgPerSec: 0.28,
    cruiseSpeedKts: 420,
    maxSpeedKts: 495,
    afterburnerMaxKts: 495,
    stallSpeedKts: 86,
    rollRate: 1.72,
    pitchRate: 0.88,
    yawRate: 0.82,
    maxG: 4.2,
    liftFactor: 1.0,
    wingSpan: 17.2,
    massKg: 9200,
    wingAreaM2: 34.3,
    enginePowerW: 0,
    propEfficiency: 0,
    maxStaticThrustN: 46000,
    afterburnerThrustN: 46000,
    cd0: 0.02,
    oswaldEfficiency: 0.84,
    cl0: 0.24,
    clAlphaPerRad: 5.0,
    clMax: 1.74,
    primaryColor: '#f1f5f9',
    secondaryColor: '#1e3a8a',
    accentColor: '#d97706',
  },
  cloudrunner: {
    id: 'cloudrunner',
    category: 'prop',
    name: 'SR-9 Turboprop Aerobatic',
    roleTag: 'HIGH-OUTPUT TURBOPROP TRAINER',
    subtitle: 'Fast Low-Wing Aerobatic & Tactical Trainer · 310 KTS',
    description:
      'PT6-inspired 1,100 shp turboprop monoplane with bubble canopy, crisp aerobatic roll rate, short-field capability & light training rockets.',
    isFighter: false,
    isJet: false,
    hasAfterburner: false,
    engineCount: 1,
    missileCapacity: 2,
    hasCannon: true,
    fuelCapacityKg: 920,
    fuelBurnRateKgPerSec: 0.09,
    cruiseSpeedKts: 245,
    maxSpeedKts: 325,
    afterburnerMaxKts: 325,
    stallSpeedKts: 58,
    rollRate: 2.35,
    pitchRate: 1.02,
    yawRate: 0.92,
    maxG: 6.5,
    liftFactor: 1.0,
    wingSpan: 10.8,
    massKg: 2150,
    wingAreaM2: 18.0,
    enginePowerW: 850000,
    propEfficiency: 0.84,
    maxStaticThrustN: 16500,
    afterburnerThrustN: 16500,
    cd0: 0.023,
    oswaldEfficiency: 0.81,
    cl0: 0.24,
    clAlphaPerRad: 5.0,
    clMax: 1.68,
    primaryColor: '#f8fafc',
    secondaryColor: '#1e293b',
    accentColor: '#dc2626',
  },
  skyhawk: {
    id: 'skyhawk',
    category: 'prop',
    name: 'Skyhawk Amphibian 180',
    roleTag: 'AMPHIBIOUS STOL ISLAND EXPLORER',
    subtitle: 'High-Wing Bush & Lagoon Seaplane · 195 KTS',
    description:
      'Strut-braced STOL explorer engineered for short mountain airstrips, coastal highways, and hydroplaning landings directly on calm island lagoons.',
    isFighter: false,
    isJet: false,
    hasAfterburner: false,
    engineCount: 1,
    missileCapacity: 0,
    hasCannon: false,
    fuelCapacityKg: 420,
    fuelBurnRateKgPerSec: 0.04,
    cruiseSpeedKts: 158,
    maxSpeedKts: 205,
    afterburnerMaxKts: 205,
    stallSpeedKts: 44,
    rollRate: 1.55,
    pitchRate: 0.86,
    yawRate: 0.88,
    maxG: 4.4,
    liftFactor: 1.15,
    wingSpan: 11.6,
    massKg: 1180,
    wingAreaM2: 19.2,
    enginePowerW: 320000,
    propEfficiency: 0.82,
    maxStaticThrustN: 8200,
    afterburnerThrustN: 8200,
    cd0: 0.028,
    oswaldEfficiency: 0.78,
    cl0: 0.28,
    clAlphaPerRad: 5.2,
    clMax: 1.82,
    primaryColor: '#f8fafc',
    secondaryColor: '#0284c7',
    accentColor: '#0284c7',
  },
};

export const AIRCRAFT_ORDER: AircraftVariantId[] = [
  'raptor',
  'viper',
  'felon',
  'airliner',
  'bizjet',
  'cloudrunner',
  'skyhawk',
];

export const LIVERY_PALETTES: Record<
  LiveryId,
  { label: string; primary?: string; secondary?: string; accent?: string }
> = {
  standard: { label: 'Factory Squadron' },
  bengal: {
    label: 'Bangladesh Green & Crimson',
    primary: '#5d8a6d',
    secondary: '#2c4a38',
    accent: '#e11d48',
  },
  stealth: {
    label: 'Midnight Ghost RAM',
    primary: '#46536a',
    secondary: '#273244',
    accent: '#38bdf8',
  },
  arctic: {
    label: 'Nordic Splinter White',
    primary: '#e2e8f0',
    secondary: '#64748b',
    accent: '#0ea5e9',
  },
};

interface ParticleNode {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
}

export class AircraftModel {
  public readonly root = new THREE.Group();
  public readonly cockpitAnchor = new THREE.Object3D();
  public readonly wingCamAnchor = new THREE.Object3D();

  private modelGroup = new THREE.Group();
  private pilotHeadGroup = new THREE.Group();
  private cockpitStickPivot = new THREE.Group();
  private cockpitThrottlePivot = new THREE.Group();

  // Live 3D Cockpit Avionics Canvas
  private pfdCanvas: HTMLCanvasElement;
  private pfdCtx: CanvasRenderingContext2D;
  private pfdTexture: THREE.CanvasTexture;
  private pfdTimer = 0;

  private propHub = new THREE.Group();
  private turbofanRotors: THREE.Object3D[] = [];
  private propBlurMat: THREE.MeshBasicMaterial | null = null;

  private leftAileronPivot = new THREE.Group();
  private rightAileronPivot = new THREE.Group();
  private leftFlapPivot = new THREE.Group();
  private rightFlapPivot = new THREE.Group();
  private elevatorPivot = new THREE.Group();
  private rudderPivots: THREE.Group[] = [];
  private airbrakePivots: THREE.Group[] = [];

  private noseGearPivot = new THREE.Group();
  private leftGearPivot = new THREE.Group();
  private rightGearPivot = new THREE.Group();

  private pylonMissiles: THREE.Object3D[] = [];
  private afterburnerGroup = new THREE.Group();
  private abCoreMat!: THREE.MeshBasicMaterial;
  private abOuterMat!: THREE.MeshBasicMaterial;
  private abDiamondMat!: THREE.MeshBasicMaterial;
  private abLight!: THREE.PointLight;

  private machConeMesh!: THREE.Mesh;
  private machConeMat!: THREE.MeshBasicMaterial;
  private lexVaporMesh!: THREE.Mesh;
  private lexVaporMat!: THREE.MeshBasicMaterial;

  private strobeMat!: THREE.MeshBasicMaterial;
  private landingSpot!: THREE.SpotLight;

  // Wingtip vortex ribbon trails
  private trailLength = 42;
  private leftTrailPoints: THREE.Vector3[] = [];
  private rightTrailPoints: THREE.Vector3[] = [];
  private leftTrailGeo!: THREE.BufferGeometry;
  private rightTrailGeo!: THREE.BufferGeometry;
  private trailMat!: THREE.LineBasicMaterial;
  private leftTipWorld = new THREE.Vector3();
  private rightTipWorld = new THREE.Vector3();
  private leftTipLocal = new THREE.Vector3(-6.5, 0, 0.5);
  private rightTipLocal = new THREE.Vector3(6.5, 0, 0.5);

  // Pooled 3D particle instanced mesh (water spray, tire touchdown smoke, damage smoke)
  private fxMesh!: THREE.InstancedMesh;
  private fxParticles: ParticleNode[] = [];
  private fxCursor = 0;
  private readonly fxDummy = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();

  private panelBumpTex: THREE.CanvasTexture;
  private cabinWindowTex: THREE.CanvasTexture;
  private currentVariant: AircraftVariantId = 'raptor';
  private currentLivery: LiveryId = 'standard';
  private cockpitFirstPersonActive = false;

  constructor(scene: THREE.Scene) {
    this.panelBumpTex = this.createAirframePanelTexture();
    this.cabinWindowTex = this.createCabinWindowsTexture();

    this.pfdCanvas = document.createElement('canvas');
    this.pfdCanvas.width = 256;
    this.pfdCanvas.height = 128;
    this.pfdCtx = this.pfdCanvas.getContext('2d')!;
    this.pfdTexture = new THREE.CanvasTexture(this.pfdCanvas);

    this.root.add(this.modelGroup);
    this.root.add(this.cockpitAnchor);
    this.root.add(this.wingCamAnchor);
    scene.add(this.root);

    this.initTrails(scene);
    this.initPooledFX(scene);
    this.buildVariant('raptor');
  }

  private createAirframePanelTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#5a5a5a';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 0; y <= 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#9c9c9c';
    for (let x = 8; x < 512; x += 64) {
      for (let y = 8; y < 512; y += 16) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    return tex;
  }

  private createCabinWindowsTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#ffe4a3';
    for (let x = 24; x < 488; x += 14) {
      ctx.beginPath();
      ctx.roundRect(x, 54, 7, 11, 3);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  }

  private createSweptWingGeometry(
    rootChord: number,
    tipChord: number,
    halfSpan: number,
    sweepBack: number,
    thickness = 0.14
  ): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.moveTo(0, -rootChord * 0.45);
    shape.lineTo(halfSpan, -tipChord * 0.45 + sweepBack);
    shape.lineTo(halfSpan, tipChord * 0.55 + sweepBack);
    shape.lineTo(0, rootChord * 0.55);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: thickness * 0.58,
      bevelThickness: thickness * 0.52,
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, thickness * 0.5, 0);
    geo.computeVertexNormals();
    return geo;
  }

  private createFinGeometry(
    rootChord: number,
    tipChord: number,
    height: number,
    sweepBack: number
  ): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(rootChord, 0);
    shape.lineTo(sweepBack + tipChord, height);
    shape.lineTo(sweepBack, height);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.035,
      bevelThickness: 0.035,
    });
    geo.rotateY(Math.PI / 2);
    geo.translate(-0.04, 0, 0);
    geo.computeVertexNormals();
    return geo;
  }

  public setLivery(livery: LiveryId): void {
    this.currentLivery = livery;
    this.buildVariant(this.currentVariant);
  }

  public getLivery(): LiveryId {
    return this.currentLivery;
  }

  public setCockpitViewActive(inCockpit: boolean): void {
    this.cockpitFirstPersonActive = inCockpit;
    this.pilotHeadGroup.visible = !inCockpit;
  }

  public setVisibleMissiles(remaining: number): void {
    for (let i = 0; i < this.pylonMissiles.length; i++) {
      this.pylonMissiles[i].visible = i < remaining;
    }
  }

  public buildVariant(variant: AircraftVariantId): void {
    this.currentVariant = variant;
    const spec = AIRCRAFT_SPECS[variant];
    const pal = LIVERY_PALETTES[this.currentLivery];

    while (this.modelGroup.children.length > 0) {
      this.modelGroup.remove(this.modelGroup.children[0]);
    }

    this.propHub = new THREE.Group();
    this.turbofanRotors = [];
    this.propBlurMat = null;
    this.pilotHeadGroup = new THREE.Group();
    this.cockpitStickPivot = new THREE.Group();
    this.cockpitThrottlePivot = new THREE.Group();
    this.leftAileronPivot = new THREE.Group();
    this.rightAileronPivot = new THREE.Group();
    this.leftFlapPivot = new THREE.Group();
    this.rightFlapPivot = new THREE.Group();
    this.elevatorPivot = new THREE.Group();
    this.rudderPivots = [];
    this.airbrakePivots = [];
    this.noseGearPivot = new THREE.Group();
    this.leftGearPivot = new THREE.Group();
    this.rightGearPivot = new THREE.Group();
    this.pylonMissiles = [];
    this.afterburnerGroup = new THREE.Group();

    const primHex = pal.primary ?? spec.primaryColor;
    const secHex = pal.secondary ?? spec.secondaryColor;
    const accHex = pal.accent ?? spec.accentColor;

    const primaryMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(primHex),
      roughness: spec.isFighter ? 0.23 : 0.15,
      metalness: spec.isFighter ? 0.2 : 0.1,
      clearcoat: spec.isFighter ? 0.78 : 0.95,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.3,
      bumpMap: this.panelBumpTex,
      bumpScale: 0.007,
    });

    const secondaryMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(secHex),
      roughness: 0.29,
      metalness: 0.24,
      clearcoat: 0.68,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.12,
      bumpMap: this.panelBumpTex,
      bumpScale: 0.005,
    });

    const accentMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(accHex),
      roughness: 0.2,
      metalness: 0.16,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.22,
    });

    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x1b222c,
      roughness: 0.38,
      metalness: 0.78,
    });

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ef,
      roughness: 0.14,
      metalness: 0.94,
    });

    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.88,
      metalness: 0.05,
    });

    const canopyGlassMat = new THREE.MeshPhysicalMaterial({
      color: variant === 'raptor' ? 0xd4af37 : 0x7dd3fc,
      roughness: 0.02,
      metalness: variant === 'raptor' ? 0.2 : 0.05,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1.0,
      envMapIntensity: 1.7,
      side: THREE.DoubleSide,
    });

    if (spec.isFighter) {
      this.buildFighterGeometry(
        variant,
        spec,
        primaryMat,
        secondaryMat,
        accentMat,
        darkMetalMat,
        chromeMat,
        canopyGlassMat
      );
    } else if (variant === 'airliner' || variant === 'bizjet') {
      this.buildCommercialJetGeometry(
        variant,
        spec,
        primaryMat,
        secondaryMat,
        accentMat,
        darkMetalMat,
        chromeMat,
        canopyGlassMat
      );
    } else {
      this.buildPropGeometry(
        variant,
        spec,
        primaryMat,
        secondaryMat,
        accentMat,
        darkMetalMat,
        chromeMat,
        canopyGlassMat
      );
    }

    this.addBeautyDetailPass(
      variant,
      spec,
      primaryMat,
      secondaryMat,
      accentMat,
      darkMetalMat,
      chromeMat
    );

    // Retractable Tricycle Landing Gear
    const gearSpan = variant === 'airliner' ? 2.6 : spec.isFighter ? 1.48 : 1.18;
    const gearNoseZ = variant === 'airliner' ? -6.8 : spec.isFighter ? -4.2 : -2.6;
    const gearMainZ = variant === 'airliner' ? 0.4 : spec.isFighter ? 0.85 : -0.3;

    const buildGearLeg = (xOff: number, zOff: number, isNose: boolean): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, -0.38, zOff);
      const strutLen = isNose ? 0.86 : 0.92;
      const strut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.045, strutLen, 10),
        chromeMat
      );
      strut.position.y = -strutLen * 0.5;
      pivot.add(strut);

      const wheelR = isNose ? 0.22 : 0.29;
      const dual = !isNose && (spec.isFighter || variant === 'airliner');
      if (dual) {
        for (const wx of [-0.11, 0.11]) {
          const w = new THREE.Mesh(
            new THREE.CylinderGeometry(wheelR, wheelR, 0.12, 16),
            tireMat
          );
          w.rotation.z = Math.PI / 2;
          w.position.set(wx, -strutLen, 0);
          pivot.add(w);
        }
      } else {
        const w = new THREE.Mesh(
          new THREE.CylinderGeometry(wheelR, wheelR, 0.14, 16),
          tireMat
        );
        w.rotation.z = Math.PI / 2;
        w.position.set(0, -strutLen, 0);
        pivot.add(w);
      }
      return pivot;
    };

    this.noseGearPivot = buildGearLeg(0, gearNoseZ, true);
    this.leftGearPivot = buildGearLeg(-gearSpan, gearMainZ, false);
    this.rightGearPivot = buildGearLeg(gearSpan, gearMainZ, false);
    this.modelGroup.add(this.noseGearPivot, this.leftGearPivot, this.rightGearPivot);

    // Transonic Mach Prandtl-Glauert Vapor Cone & High-G LEX Condensation Cloud
    const coneGeo = new THREE.ConeGeometry(4.6, 5.8, 28, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    this.machConeMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.machConeMesh = new THREE.Mesh(coneGeo, this.machConeMat);
    this.machConeMesh.position.set(0, 0.1, 1.4);
    this.modelGroup.add(this.machConeMesh);

    this.lexVaporMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.lexVaporMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 16, 10).scale(1.45, 0.14, 1.65),
      this.lexVaporMat
    );
    this.lexVaporMesh.position.set(0, 0.34, 0.35);
    this.modelGroup.add(this.lexVaporMesh);

    // Anti-collision Strobe & High-Intensity Landing Spotlight
    this.strobeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
    });
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), this.strobeMat);
    strobe.position.set(0, variant === 'airliner' ? 3.4 : 1.95, variant === 'airliner' ? 8.2 : 4.5);
    this.modelGroup.add(strobe);

    this.landingSpot = new THREE.SpotLight(0xfff6dd, 4.0, 280, Math.PI / 5.5, 0.5, 1.1);
    this.landingSpot.position.set(0, -0.35, gearNoseZ - 0.3);
    this.landingSpot.target.position.set(0, -2.0, gearNoseZ - 45);
    this.modelGroup.add(this.landingSpot, this.landingSpot.target);

    this.pilotHeadGroup.visible = !this.cockpitFirstPersonActive;
  }


  /**
   * Beauty/detail pass (v4.1): smooth fairings, canopy framing, formation
   * lights, antennae, probes and polished trim so the aircraft reads as a
   * detailed model in the close chase camera instead of bare primitives.
   * All geometry is procedural and shared-material; no per-frame cost.
   */
  private addBeautyDetailPass(
    variant: AircraftVariantId,
    spec: AircraftSpec,
    primaryMat: THREE.Material,
    secondaryMat: THREE.Material,
    accentMat: THREE.Material,
    darkMetalMat: THREE.Material,
    chromeMat: THREE.Material
  ): void {
    const halfSpan = spec.wingSpan * 0.5;
    const isAirliner = variant === 'airliner';
    const isBizjet = variant === 'bizjet';
    const isProp = !spec.isJet;
    const bodyHalfWidth = spec.isFighter
      ? variant === 'felon'
        ? 1.12
        : spec.engineCount === 1
          ? 0.72
          : 0.98
      : isAirliner
        ? 1.15
        : isBizjet
          ? 0.72
          : 0.68;
    const noseZ = spec.isFighter ? -5.4 : isAirliner ? -8.2 : isBizjet ? -5.2 : -3.7;
    const tailZ = spec.isFighter ? 4.4 : isAirliner ? 9.4 : isBizjet ? 5.6 : 3.9;
    const spineY = spec.isFighter ? 0.48 : isAirliner ? 1.02 : isBizjet ? 0.66 : 0.58;

    const addMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1,
      rx = 0,
      ry = 0,
      rz = 0
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.modelGroup.add(mesh);
      return mesh;
    };

    // Smooth dorsal spine fairing hides boxy fuselage joins and catches a
    // long specular highlight from nose to tail.
    addMesh(
      new THREE.SphereGeometry(1, 28, 18),
      primaryMat,
      0,
      spineY,
      (noseZ + tailZ) * 0.28,
      bodyHalfWidth * 0.92,
      spec.isFighter ? 0.34 : 0.42,
      Math.max(2.2, (tailZ - noseZ) * 0.34)
    );

    // Wing-root fairings: blended fillets where wings meet the fuselage.
    for (const side of [-1, 1]) {
      addMesh(
        new THREE.SphereGeometry(1, 22, 14),
        primaryMat,
        side * bodyHalfWidth * 0.92,
        spec.isFighter ? 0.02 : isAirliner ? -0.42 : -0.12,
        spec.isFighter ? 0.35 : -0.1,
        Math.min(1.7, halfSpan * 0.24),
        0.2,
        spec.isFighter ? 1.65 : 1.35,
        0,
        side * 0.16,
        side * 0.05
      );

      // Glowing formation-light strips along the forward fuselage.
      const stripMat = new THREE.MeshBasicMaterial({
        color: 0xbff3ff,
        transparent: true,
        opacity: 0.82,
      });
      addMesh(
        new THREE.BoxGeometry(0.025, 0.07, spec.isFighter ? 1.7 : 2.3),
        stripMat,
        side * (bodyHalfWidth + 0.035),
        spec.isFighter ? 0.18 : 0.28,
        spec.isFighter ? -1.55 : noseZ + 2.2
      );

      // Angle-of-attack probes and static ports near the nose.
      addMesh(
        new THREE.CylinderGeometry(0.014, 0.02, 0.42, 8),
        chromeMat,
        side * (bodyHalfWidth * 0.82),
        0.08,
        noseZ + 1.05,
        1,
        1,
        1,
        Math.PI / 2,
        0,
        side * 0.35
      );
    }

    // Canopy / flight-deck framing rails.
    const canopyZ = spec.isFighter ? -2.38 : isProp ? -0.38 : noseZ + 0.75;
    const canopyY = spec.isFighter ? 0.72 : isProp ? 0.68 : spineY + 0.18;
    const canopyW = spec.isFighter ? 0.56 : isAirliner ? 0.92 : 0.58;
    for (const side of [-1, 1]) {
      addMesh(
        new THREE.BoxGeometry(0.035, 0.045, spec.isFighter || isProp ? 2.15 : 1.05),
        darkMetalMat,
        side * canopyW,
        canopyY,
        canopyZ,
        1,
        1,
        1,
        spec.isFighter || isProp ? -0.08 : 0,
        0,
        side * 0.1
      );
    }
    addMesh(
      new THREE.TorusGeometry(canopyW * 0.92, 0.022, 8, 24, Math.PI),
      chromeMat,
      0,
      canopyY - 0.08,
      canopyZ - (spec.isFighter || isProp ? 0.72 : 0.3),
      1,
      0.78,
      1,
      -0.18
    );

    // Blade antennae, GPS dome and tail bumper: small silhouettes that make
    // the model feel finished from behind.
    addMesh(
      new THREE.ConeGeometry(0.09, 0.42, 10),
      secondaryMat,
      0,
      spineY + 0.34,
      spec.isFighter ? 0.9 : 0.4,
      0.45,
      1,
      1.7,
      -0.22
    );
    addMesh(
      new THREE.SphereGeometry(0.22, 18, 12),
      accentMat,
      0,
      spineY + 0.2,
      spec.isFighter ? 2.15 : 1.55,
      1,
      0.48,
      1.45
    );
    addMesh(
      new THREE.ConeGeometry(0.07, 0.34, 10),
      darkMetalMat,
      0,
      spineY - 0.72,
      tailZ - 0.55,
      0.5,
      1,
      1.5,
      0.5
    );

    // Polished intake lips / exhaust rings.
    if (spec.isFighter) {
      const intakeXs = spec.engineCount === 1 ? [0] : [-0.95, 0.95];
      for (const ix of intakeXs) {
        addMesh(
          new THREE.TorusGeometry(spec.engineCount === 1 ? 0.46 : 0.36, 0.045, 10, 24),
          chromeMat,
          ix,
          spec.engineCount === 1 ? -0.44 : -0.1,
          spec.engineCount === 1 ? -3.68 : -3.38,
          spec.engineCount === 1 ? 1.28 : 0.92,
          spec.engineCount === 1 ? 0.72 : 0.82,
          1
        );
      }
      const nozzleXs = spec.engineCount === 1 ? [0] : [-0.62, 0.62];
      for (const nx of nozzleXs) {
        addMesh(
          new THREE.TorusGeometry(0.43, 0.05, 10, 24),
          chromeMat,
          nx,
          0.02,
          4.62
        );
      }
    } else if (spec.isJet) {
      // Bright cheatline pinstripe above the cabin windows.
      for (const side of [-1, 1]) {
        addMesh(
          new THREE.BoxGeometry(0.025, 0.055, isAirliner ? 10.5 : 6.2),
          accentMat,
          side * (bodyHalfWidth + 0.02),
          isAirliner ? 0.42 : 0.3,
          -0.4
        );
      }
    } else {
      // Prop aircraft: polished spinner backplate and wheel fairing hints.
      addMesh(
        new THREE.TorusGeometry(0.31, 0.045, 10, 24),
        accentMat,
        0,
        0,
        -3.72
      );
      for (const side of [-1, 1]) {
        addMesh(
          new THREE.SphereGeometry(1, 18, 12),
          secondaryMat,
          side * 1.18,
          -0.92,
          -0.3,
          0.24,
          0.34,
          0.72
        );
      }
    }

    // Tail accent cap and white tail light.
    addMesh(
      new THREE.SphereGeometry(0.11, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      0,
      spec.isFighter ? 0.18 : 0.32,
      tailZ + 0.18
    );
  }

  private addFunctionalCockpit(
    zPos: number,
    yPos: number,
    isFighter: boolean,
    darkMetalMat: THREE.Material
  ): void {
    const ck = new THREE.Group();
    ck.position.set(0, yPos, zPos);

    // Cockpit tub & wrap-around instrument glare-shield
    const tub = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.52, 1.95), darkMetalMat);
    tub.position.set(0, -0.18, 0.1);
    ck.add(tub);

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.52), darkMetalMat);
    shroud.position.set(0, 0.15, -0.82);
    ck.add(shroud);

    // Live Dynamic CanvasTexture Primary Flight Display + Tactical Radar MFD!
    const pfdMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.31),
      new THREE.MeshBasicMaterial({ map: this.pfdTexture })
    );
    pfdMesh.position.set(0, 0.16, -0.55);
    pfdMesh.rotation.x = -0.14;
    ck.add(pfdMesh);

    if (isFighter) {
      // Green Collimated Fighter HUD Glass Combiner
      const hudFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.22), darkMetalMat);
      hudFrame.position.set(0, 0.35, -0.74);
      ck.add(hudFrame);

      const hudGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.24, 0.21),
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
        })
      );
      hudGlass.position.set(0, 0.46, -0.72);
      hudGlass.rotation.x = -0.45;
      ck.add(hudGlass);
    }

    // Animated 3D Control Stick & Side Throttle Quadrant
    this.cockpitStickPivot.position.set(0, -0.08, -0.32);
    const stickShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 0.28, 8),
      darkMetalMat
    );
    stickShaft.position.y = 0.14;
    this.cockpitStickPivot.add(stickShaft);
    ck.add(this.cockpitStickPivot);

    this.cockpitThrottlePivot.position.set(-0.38, 0.02, -0.25);
    const thrHandle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.05), darkMetalMat);
    thrHandle.position.y = 0.08;
    this.cockpitThrottlePivot.add(thrHandle);
    ck.add(this.cockpitThrottlePivot);

    // Ejection Seat + Pilot Body & Helmet (Head hides in 1st-person cockpit view!)
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.78, 0.16), darkMetalMat);
    seat.position.set(0, 0.22, 0.34);
    ck.add(seat);

    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.23, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: 0x2b362c, roughness: 0.8 })
    );
    torso.position.set(0, 0.12, 0.12);
    ck.add(torso);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.4 })
    );
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.148, 12, 10, 0, Math.PI, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.9 })
    );
    visor.rotation.x = -Math.PI * 0.65;
    this.pilotHeadGroup.position.set(0, 0.42, 0.11);
    this.pilotHeadGroup.add(helmet, visor);
    ck.add(this.pilotHeadGroup);

    this.modelGroup.add(ck);
    this.cockpitAnchor.position.set(0, yPos + 0.44, zPos + 0.06);
  }

  private buildFighterGeometry(
    variant: AircraftVariantId,
    spec: AircraftSpec,
    primaryMat: THREE.Material,
    secondaryMat: THREE.Material,
    accentMat: THREE.Material,
    darkMetalMat: THREE.Material,
    chromeMat: THREE.Material,
    canopyGlassMat: THREE.Material
  ): void {
    const isSingle = spec.engineCount === 1;
    const halfSpan = spec.wingSpan * 0.5;

    // 1. Sculpted Chined Stealth Fighter Fuselage + Sharp Radome Nose Cone
    const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.58, 3.2, 16), secondaryMat);
    noseCone.rotation.x = -Math.PI / 2;
    noseCone.scale.set(1.15, 0.76, 1.0);
    noseCone.position.set(0, -0.02, -5.35);
    noseCone.castShadow = true;
    this.modelGroup.add(noseCone);

    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.65, 6), chromeMat);
    pitot.rotation.x = -Math.PI / 2;
    pitot.position.set(0, -0.02, -7.1);
    this.modelGroup.add(pitot);

    // Blended Central Lifting Body Spine
    const bodyWidth = variant === 'felon' ? 2.25 : isSingle ? 1.42 : 1.95;
    const spine = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth, 0.74, 7.6),
      primaryMat
    );
    spine.position.set(0, 0.02, 0.05);
    spine.castShadow = true;
    spine.receiveShadow = true;
    this.modelGroup.add(spine);

    const upperDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.62, 6.4, 12),
      primaryMat
    );
    upperDeck.rotation.x = Math.PI / 2;
    upperDeck.scale.set(1.25, 0.72, 1.0);
    upperDeck.position.set(0, 0.34, -0.2);
    this.modelGroup.add(upperDeck);

    // Air Intakes (Chin oval intake on Viper, twin angled caret intakes on Raptor/Felon)
    if (isSingle) {
      const chinIntake = new THREE.Mesh(
        new THREE.CylinderGeometry(0.44, 0.48, 2.6, 14),
        secondaryMat
      );
      chinIntake.rotation.x = Math.PI / 2;
      chinIntake.scale.set(1.28, 0.72, 1.0);
      chinIntake.position.set(0, -0.44, -2.35);
      this.modelGroup.add(chinIntake);

      const ductMouth = new THREE.Mesh(new THREE.CircleGeometry(0.4, 14), darkMetalMat);
      ductMouth.rotation.y = Math.PI;
      ductMouth.scale.set(1.25, 0.68, 1);
      ductMouth.position.set(0, -0.44, -3.66);
      this.modelGroup.add(ductMouth);
    } else {
      for (const sx of [-0.95, 0.95]) {
        const caret = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.58, 3.6), secondaryMat);
        caret.position.set(sx, -0.1, -1.55);
        caret.rotation.z = sx > 0 ? -0.16 : 0.16;
        this.modelGroup.add(caret);

        const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.52), darkMetalMat);
        mouth.rotation.y = Math.PI;
        mouth.position.set(sx, -0.1, -3.36);
        this.modelGroup.add(mouth);
      }
    }

    // 2. Cockpit & Teardrop Stealth Bubble Canopy
    this.addFunctionalCockpit(-2.45, 0.38, true, darkMetalMat);

    const canopyGeo = new THREE.SphereGeometry(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52);
    canopyGeo.scale(0.88, 0.86, 2.45);
    const canopy = new THREE.Mesh(canopyGeo, canopyGlassMat);
    canopy.position.set(0, 0.46, -2.38);
    this.modelGroup.add(canopy);

    const canopyBow = new THREE.Mesh(
      new THREE.TorusGeometry(0.54, 0.025, 8, 20, Math.PI),
      darkMetalMat
    );
    canopyBow.position.set(0, 0.46, -2.85);
    canopyBow.rotation.x = -0.25;
    this.modelGroup.add(canopyBow);

    // 3. Swept Delta / Trapezoidal Main Wings + LERX Strakes + Wingtip Rails
    const wingRoot = variant === 'viper' ? 3.4 : 4.3;
    const wingTip = variant === 'viper' ? 0.95 : 1.25;
    const wingSweep = variant === 'felon' ? 2.15 : 1.75;
    const wingSpanSide = halfSpan - bodyWidth * 0.42;

    const rWingGeo = this.createSweptWingGeometry(
      wingRoot,
      wingTip,
      wingSpanSide,
      wingSweep,
      0.11
    );
    const rWing = new THREE.Mesh(rWingGeo, primaryMat);
    rWing.position.set(bodyWidth * 0.42, 0.02, -0.15);
    rWing.castShadow = true;
    rWing.receiveShadow = true;
    this.modelGroup.add(rWing);

    const lWing = rWing.clone();
    lWing.scale.x = -1;
    lWing.position.x = -bodyWidth * 0.42;
    this.modelGroup.add(lWing);

    // Accent leading-edge & squadron roundel stripes
    for (const side of [-1, 1]) {
      const roundel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.14, 20),
        accentMat
      );
      roundel.position.set(side * (halfSpan * 0.58), 0.07, 0.65);
      this.modelGroup.add(roundel);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 1.85), secondaryMat);
      rail.position.set(side * halfSpan, 0.05, wingSweep * 0.65);
      this.modelGroup.add(rail);

      const navLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 8, 8),
        new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2e2e : 0x22ff66 })
      );
      navLight.position.set(side * (halfSpan + 0.06), 0.06, wingSweep * 0.4);
      this.modelGroup.add(navLight);
    }

    this.leftTipLocal.set(-halfSpan, 0.05, wingSweep * 0.95);
    this.rightTipLocal.set(halfSpan, 0.05, wingSweep * 0.95);
    this.wingCamAnchor.position.set(halfSpan * 0.78, 0.68, 0.85);

    // Animated Ailerons & Flaps
    const ailGeo = new THREE.BoxGeometry(wingSpanSide * 0.38, 0.06, 0.42);
    ailGeo.translate(0, 0, 0.21);
    this.rightAileronPivot.position.set(halfSpan * 0.72, 0.02, 1.55);
    this.rightAileronPivot.add(new THREE.Mesh(ailGeo, secondaryMat));
    this.leftAileronPivot.position.set(-halfSpan * 0.72, 0.02, 1.55);
    this.leftAileronPivot.add(new THREE.Mesh(ailGeo, secondaryMat));

    const flapGeo = new THREE.BoxGeometry(wingSpanSide * 0.36, 0.065, 0.46);
    flapGeo.translate(0, 0, 0.23);
    this.rightFlapPivot.position.set(halfSpan * 0.36, 0.01, 1.45);
    this.rightFlapPivot.add(new THREE.Mesh(flapGeo, secondaryMat));
    this.leftFlapPivot.position.set(-halfSpan * 0.36, 0.01, 1.45);
    this.leftFlapPivot.add(new THREE.Mesh(flapGeo, secondaryMat));
    this.modelGroup.add(
      this.rightAileronPivot,
      this.leftAileronPivot,
      this.rightFlapPivot,
      this.leftFlapPivot
    );

    // Dorsal Fighter Speedbrake (deploys upward behind canopy!)
    const sbPivot = new THREE.Group();
    sbPivot.position.set(0, 0.46, 0.95);
    const sbPlate = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 1.35), secondaryMat);
    sbPlate.position.z = 0.65;
    sbPivot.add(sbPlate);
    this.modelGroup.add(sbPivot);
    this.airbrakePivots.push(sbPivot);

    // 4. All-Moving Horizontal Stabilators & Canted Twin / Single Vertical Tails
    const stabGeo = this.createSweptWingGeometry(1.65, 0.58, 2.05, 1.05, 0.08);
    const rStab = new THREE.Mesh(stabGeo, secondaryMat);
    rStab.position.set(bodyWidth * 0.38, 0.02, 3.15);
    const lStab = rStab.clone();
    lStab.scale.x = -1;
    lStab.position.x = -bodyWidth * 0.38;
    this.elevatorPivot.add(rStab, lStab);
    this.modelGroup.add(this.elevatorPivot);

    const finGeo = this.createFinGeometry(2.15, 0.72, isSingle ? 2.15 : 1.78, 1.15);
    if (isSingle) {
      const fin = new THREE.Mesh(finGeo, primaryMat);
      fin.position.set(0, 0.35, 2.35);
      fin.castShadow = true;
      this.modelGroup.add(fin);

      const rud = new THREE.Group();
      rud.position.set(0, 0.45, 4.15);
      rud.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.65, 0.36), accentMat));
      this.modelGroup.add(rud);
      this.rudderPivots.push(rud);
    } else {
      for (const sx of [-0.88, 0.88]) {
        const finHolder = new THREE.Group();
        finHolder.position.set(sx, 0.32, 2.35);
        finHolder.rotation.z = sx > 0 ? -0.42 : 0.42; // Iconic 24° outward stealth cant!
        const fin = new THREE.Mesh(finGeo, primaryMat);
        fin.castShadow = true;
        finHolder.add(fin);

        const rud = new THREE.Group();
        rud.position.set(0, 0.85, 1.85);
        rud.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 0.32), accentMat));
        finHolder.add(rud);
        this.rudderPivots.push(rud);

        this.modelGroup.add(finHolder);
      }
    }

    // 5. Under-Wing & Wingtip SK-9 Seeker Missiles (fictional arcade ordnance)!
    const missileBodyGeo = new THREE.CylinderGeometry(0.075, 0.075, 2.25, 10);
    missileBodyGeo.rotateX(Math.PI / 2);
    const missileNoseGeo = new THREE.ConeGeometry(0.075, 0.36, 10);
    missileNoseGeo.rotateX(-Math.PI / 2);
    const mWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3 });

    const stations: Array<[number, number, number]> = [
      [-halfSpan, 0.04, wingSweep * 0.55],
      [halfSpan, 0.04, wingSweep * 0.55],
      [-halfSpan * 0.65, -0.22, 0.45],
      [halfSpan * 0.65, -0.22, 0.45],
      [-halfSpan * 0.42, -0.24, 0.2],
      [halfSpan * 0.42, -0.24, 0.2],
      [-0.55, -0.44, 0.1],
      [0.55, -0.44, 0.1],
    ];
    const count = Math.min(spec.missileCapacity, stations.length);
    for (let m = 0; m < count; m++) {
      const mGrp = new THREE.Group();
      mGrp.position.set(stations[m][0], stations[m][1], stations[m][2]);
      const body = new THREE.Mesh(missileBodyGeo, mWhiteMat);
      const tip = new THREE.Mesh(missileNoseGeo, darkMetalMat);
      tip.position.z = -1.28;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.25), darkMetalMat);
      fin.position.z = 0.85;
      mGrp.add(body, tip, fin);
      this.modelGroup.add(mGrp);
      this.pylonMissiles.push(mGrp);
    }

    // 6. Turbofan Exhaust Nozzles + Volumetric Concentric Afterburner Plasma & Shock Diamonds!
    const nozzleXs = isSingle ? [0] : [-0.62, 0.62];
    this.abCoreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.abOuterMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.abDiamondMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (const nx of nozzleXs) {
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.46, 0.95, variant === 'raptor' ? 4 : 18, 1, true),
        darkMetalMat
      );
      nozzle.rotation.x = Math.PI / 2;
      if (variant === 'raptor') nozzle.rotation.z = Math.PI / 4;
      nozzle.position.set(nx, 0.02, 4.18);
      this.modelGroup.add(nozzle);

      // Turbine glow ring inside exhaust
      const innerGlow = new THREE.Mesh(
        new THREE.CircleGeometry(0.35, 16),
        new THREE.MeshBasicMaterial({ color: 0xfb923c })
      );
      innerGlow.position.set(nx, 0.02, 3.85);
      this.modelGroup.add(innerGlow);

      // Afterburner Plume Assembly
      const plumeUnit = new THREE.Group();
      plumeUnit.position.set(nx, 0.02, 4.65);

      const outerConeGeo = new THREE.ConeGeometry(0.42, 4.4, 16, 1, true);
      outerConeGeo.rotateX(Math.PI / 2);
      outerConeGeo.translate(0, 0, 2.2);
      const outerCone = new THREE.Mesh(outerConeGeo, this.abOuterMat);

      const coreConeGeo = new THREE.ConeGeometry(0.24, 3.1, 14, 1, true);
      coreConeGeo.rotateX(Math.PI / 2);
      coreConeGeo.translate(0, 0, 1.55);
      const coreCone = new THREE.Mesh(coreConeGeo, this.abCoreMat);

      plumeUnit.add(outerCone, coreCone);

      // 4 Glowing Mach Shock Diamonds inside the supersonic exhaust jet!
      const diamondGeo = new THREE.OctahedronGeometry(0.18, 0);
      diamondGeo.scale(1.0, 1.0, 1.75);
      for (let d = 0; d < 4; d++) {
        const dm = new THREE.Mesh(diamondGeo, this.abDiamondMat);
        dm.position.z = 0.55 + d * 0.72;
        dm.scale.multiplyScalar(1 - d * 0.16);
        plumeUnit.add(dm);
      }

      this.afterburnerGroup.add(plumeUnit);
    }

    this.abLight = new THREE.PointLight(0xff8c38, 0, 34);
    this.abLight.position.set(0, 0.05, 5.4);
    this.afterburnerGroup.add(this.abLight);
    this.modelGroup.add(this.afterburnerGroup);
  }

  private buildCommercialJetGeometry(
    variant: AircraftVariantId,
    spec: AircraftSpec,
    primaryMat: THREE.Material,
    secondaryMat: THREE.Material,
    accentMat: THREE.Material,
    darkMetalMat: THREE.Material,
    chromeMat: THREE.Material,
    canopyGlassMat: THREE.Material
  ): void {
    const isAirliner = variant === 'airliner';
    const fuseRadius = isAirliner ? 1.15 : 0.72;
    const bodyLen = isAirliner ? 14.5 : 8.6;
    const halfSpan = isAirliner ? 10.6 : 6.8;

    // 1. Cylindrical Pressurized Airliner / BizJet Cabin + Nose & Tail Cones
    const cabinMat = new THREE.MeshPhysicalMaterial({
      color: (primaryMat as THREE.MeshPhysicalMaterial).color,
      roughness: 0.15,
      metalness: 0.12,
      clearcoat: 0.95,
      emissive: new THREE.Color(0xffe099),
      emissiveMap: this.cabinWindowTex,
      emissiveIntensity: 0.45,
    });

    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(fuseRadius, fuseRadius, bodyLen, 28),
      cabinMat
    );
    cyl.rotation.x = Math.PI / 2;
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    this.modelGroup.add(cyl);

    // Cheatline livery belly & stripe
    const belly = new THREE.Mesh(
      new THREE.CylinderGeometry(
        fuseRadius * 1.004,
        fuseRadius * 1.004,
        bodyLen * 0.96,
        24,
        1,
        false,
        Math.PI * 0.58,
        Math.PI * 0.84
      ),
      secondaryMat
    );
    belly.rotation.x = Math.PI / 2;
    this.modelGroup.add(belly);

    // Aerodynamic Radome Nose + Flight Deck Windshield
    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(fuseRadius, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      primaryMat
    );
    nose.rotation.x = -Math.PI / 2;
    nose.scale.set(1, 1.95, 1);
    nose.position.z = -bodyLen * 0.5;
    this.modelGroup.add(nose);

    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(fuseRadius * 1.38, 0.34, 0.92),
      canopyGlassMat
    );
    windshield.position.set(0, fuseRadius * 0.42, -bodyLen * 0.5 - 0.55);
    this.modelGroup.add(windshield);

    const tailCone = new THREE.Mesh(
      new THREE.ConeGeometry(fuseRadius, isAirliner ? 4.4 : 2.8, 24),
      primaryMat
    );
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.set(0, fuseRadius * 0.18, bodyLen * 0.5 + (isAirliner ? 2.1 : 1.35));
    this.modelGroup.add(tailCone);

    this.addFunctionalCockpit(-bodyLen * 0.5 - 0.35, fuseRadius * 0.25, false, darkMetalMat);

    // 2. Swept Supercritical Main Wings + Blended Scimitar Winglets
    const wingRoot = isAirliner ? 3.4 : 2.2;
    const wingTip = isAirliner ? 0.95 : 0.68;
    const sweep = isAirliner ? 3.2 : 1.65;
    const wingY = isAirliner ? -0.45 : -0.28;

    const rWing = new THREE.Mesh(
      this.createSweptWingGeometry(wingRoot, wingTip, halfSpan, sweep, 0.14),
      primaryMat
    );
    rWing.position.set(fuseRadius * 0.72, wingY, -0.4);
    rWing.rotation.z = 0.06;
    rWing.castShadow = true;
    const lWing = rWing.clone();
    lWing.scale.x = -1;
    lWing.position.x = -fuseRadius * 0.72;
    lWing.rotation.z = -0.06;
    this.modelGroup.add(rWing, lWing);

    // Tall Airline Winglets with Livery Color
    for (const side of [-1, 1]) {
      const tipX = side * (fuseRadius * 0.72 + halfSpan);
      const tipY = wingY + halfSpan * 0.06;
      const winglet = new THREE.Mesh(
        this.createFinGeometry(0.95, 0.38, isAirliner ? 1.45 : 0.95, 0.48),
        accentMat
      );
      winglet.position.set(tipX, tipY, -0.4 + sweep - 0.35);
      winglet.rotation.z = side > 0 ? -0.15 : 0.15;
      this.modelGroup.add(winglet);

      const nav = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 8, 8),
        new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2e2e : 0x22ff66 })
      );
      nav.position.set(tipX, tipY + 0.1, -0.4 + sweep);
      this.modelGroup.add(nav);
    }

    this.leftTipLocal.set(-(fuseRadius * 0.72 + halfSpan), wingY + 0.6, sweep);
    this.rightTipLocal.set(fuseRadius * 0.72 + halfSpan, wingY + 0.6, sweep);
    // Over-wing passenger window camera anchor (just like Panel 5 of screenshot!)
    this.wingCamAnchor.position.set(fuseRadius + 0.35, 0.55, -2.4);

    // Flaps & Spoilers
    const flapGeo = new THREE.BoxGeometry(halfSpan * 0.48, 0.07, 0.55);
    this.rightFlapPivot.position.set(halfSpan * 0.46, wingY + 0.1, 1.35);
    this.rightFlapPivot.add(new THREE.Mesh(flapGeo, secondaryMat));
    this.leftFlapPivot.position.set(-halfSpan * 0.46, wingY + 0.1, 1.35);
    this.leftFlapPivot.add(new THREE.Mesh(flapGeo, secondaryMat));
    this.modelGroup.add(this.rightFlapPivot, this.leftFlapPivot);

    // 3. Twin High-Bypass Turbofan Engine Nacelles + Spinning N1 Fan Blades!
    const nacR = isAirliner ? 0.64 : 0.38;
    const nacL = isAirliner ? 2.45 : 1.75;
    for (const side of [-1, 1]) {
      const pod = new THREE.Group();
      if (isAirliner) {
        pod.position.set(side * 3.65, wingY - 0.68, -0.75);
      } else {
        // Rear fuselage mounted twin turbofans on Citation BizJet!
        pod.position.set(side * (fuseRadius + 0.48), 0.28, bodyLen * 0.34);
      }

      const cowl = new THREE.Mesh(
        new THREE.CylinderGeometry(nacR, nacR * 0.92, nacL, 22, 1, true),
        secondaryMat
      );
      cowl.rotation.x = Math.PI / 2;
      cowl.castShadow = true;

      const lip = new THREE.Mesh(
        new THREE.TorusGeometry(nacR * 0.98, 0.065, 10, 22),
        chromeMat
      );
      lip.position.z = -nacL * 0.5;

      const fanGroup = new THREE.Group();
      fanGroup.position.z = -nacL * 0.42;
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(nacR * 0.26, 0.35, 12), chromeMat);
      spinner.rotation.x = -Math.PI / 2;
      fanGroup.add(spinner);
      const bladeGeo = new THREE.BoxGeometry(0.08, nacR * 0.88, 0.02);
      bladeGeo.translate(0, nacR * 0.45, 0);
      for (let b = 0; b < 12; b++) {
        const bl = new THREE.Mesh(bladeGeo, darkMetalMat);
        bl.rotation.z = (b * Math.PI * 2) / 12;
        bl.rotation.y = 0.35;
        fanGroup.add(bl);
      }
      this.turbofanRotors.push(fanGroup);

      const coreExhaust = new THREE.Mesh(
        new THREE.ConeGeometry(nacR * 0.52, 0.85, 16),
        darkMetalMat
      );
      coreExhaust.rotation.x = Math.PI / 2;
      coreExhaust.position.z = nacL * 0.55;

      pod.add(cowl, lip, fanGroup, coreExhaust);
      this.modelGroup.add(pod);
    }

    // 4. Tail Fin & Horizontal Stabilizers (T-Tail on BizJet, Low Tail on Airliner)
    const tailZ = bodyLen * 0.5 + (isAirliner ? 0.65 : 0.35);
    const finH = isAirliner ? 3.35 : 2.15;
    const vFin = new THREE.Mesh(
      this.createFinGeometry(isAirliner ? 3.2 : 2.0, 1.05, finH, 1.65),
      secondaryMat
    );
    vFin.position.set(0, fuseRadius * 0.55, tailZ);
    vFin.castShadow = true;
    this.modelGroup.add(vFin);

    const rud = new THREE.Group();
    rud.position.set(0, fuseRadius * 0.65 + finH * 0.45, tailZ + 2.45);
    rud.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, finH * 0.85, 0.48), accentMat));
    this.modelGroup.add(rud);
    this.rudderPivots.push(rud);

    const hStabY = isAirliner ? fuseRadius * 0.35 : fuseRadius * 0.55 + finH - 0.1;
    const hStabSpan = isAirliner ? 3.8 : 2.4;
    const rStab = new THREE.Mesh(
      this.createSweptWingGeometry(1.75, 0.65, hStabSpan, 1.15, 0.09),
      primaryMat
    );
    rStab.position.set(0.15, hStabY, tailZ + (isAirliner ? 0.85 : 1.55));
    const lStab = rStab.clone();
    lStab.scale.x = -1;
    lStab.position.x = -0.15;
    this.elevatorPivot.add(rStab, lStab);
    this.modelGroup.add(this.elevatorPivot);
  }

  private buildPropGeometry(
    variant: AircraftVariantId,
    spec: AircraftSpec,
    primaryMat: THREE.Material,
    secondaryMat: THREE.Material,
    accentMat: THREE.Material,
    darkMetalMat: THREE.Material,
    chromeMat: THREE.Material,
    canopyGlassMat: THREE.Material
  ): void {
    const isHighWing = variant === 'skyhawk';
    const halfSpan = spec.wingSpan * 0.5;

    const fuseProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.02, -3.85),
      new THREE.Vector2(0.35, -3.4),
      new THREE.Vector2(0.58, -2.5),
      new THREE.Vector2(0.68, -1.2),
      new THREE.Vector2(0.68, 0.1),
      new THREE.Vector2(0.54, 1.4),
      new THREE.Vector2(0.32, 2.8),
      new THREE.Vector2(0.12, 4.05),
    ];
    const fuseGeo = new THREE.LatheGeometry(fuseProfile, 26);
    fuseGeo.rotateX(Math.PI / 2);
    const fuse = new THREE.Mesh(fuseGeo, primaryMat);
    fuse.castShadow = true;
    this.modelGroup.add(fuse);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 5.4), accentMat);
    stripe.position.set(0, 0.02, 0.25);
    this.modelGroup.add(stripe);

    this.addFunctionalCockpit(-0.45, 0.35, false, darkMetalMat);

    const canopyGeo = new THREE.SphereGeometry(0.62, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    canopyGeo.scale(0.92, 0.85, 1.98);
    const canopy = new THREE.Mesh(canopyGeo, canopyGlassMat);
    canopy.position.set(0, 0.44, -0.38);
    this.modelGroup.add(canopy);

    const wingY = isHighWing ? 0.88 : -0.22;
    const rWing = new THREE.Mesh(
      this.createSweptWingGeometry(1.62, 1.05, halfSpan - 0.4, 0.35, 0.13),
      primaryMat
    );
    rWing.position.set(0.4, wingY, -0.35);
    rWing.rotation.z = isHighWing ? 0.02 : 0.07;
    rWing.castShadow = true;
    const lWing = rWing.clone();
    lWing.scale.x = -1;
    lWing.position.x = -0.4;
    lWing.rotation.z = -rWing.rotation.z;
    this.modelGroup.add(rWing, lWing);

    if (isHighWing) {
      // Struts + Amphibious Sea Pontoons for Skyhawk Amphibian!
      for (const sx of [-1.5, 1.5]) {
        const strut = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 2.5, 8),
          secondaryMat
        );
        strut.position.set(sx, 0.26, -0.35);
        strut.rotation.z = sx > 0 ? -1.08 : 1.08;
        this.modelGroup.add(strut);
      }
    }

    this.leftTipLocal.set(-halfSpan, wingY + 0.2, 0.1);
    this.rightTipLocal.set(halfSpan, wingY + 0.2, 0.1);
    this.wingCamAnchor.position.set(halfSpan * 0.72, wingY + 0.55, 0.4);

    // Tail
    const vFin = new THREE.Mesh(this.createFinGeometry(1.3, 0.55, 1.58, 0.55), secondaryMat);
    vFin.position.set(0, 0.22, 2.8);
    this.modelGroup.add(vFin);

    const rud = new THREE.Group();
    rud.position.set(0, 0.92, 3.88);
    rud.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.35, 0.34), accentMat));
    this.modelGroup.add(rud);
    this.rudderPivots.push(rud);

    const rStab = new THREE.Mesh(
      this.createSweptWingGeometry(0.95, 0.55, 1.85, 0.32, 0.08),
      primaryMat
    );
    rStab.position.set(0.12, 0.22, 3.35);
    const lStab = rStab.clone();
    lStab.scale.x = -1;
    lStab.position.x = -0.12;
    this.elevatorPivot.add(rStab, lStab);
    this.modelGroup.add(this.elevatorPivot);

    // 4-Blade Scimitar Propeller + Motion-Blur Disc
    this.propHub.position.set(0, 0, -3.86);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.62, 18), chromeMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.24;
    this.propHub.add(spinner);

    const bladeGeo = new THREE.BoxGeometry(0.13, 1.08, 0.025);
    bladeGeo.translate(0, 0.56, 0);
    for (let b = 0; b < 4; b++) {
      const bw = new THREE.Group();
      bw.rotation.z = (b * Math.PI) / 2;
      const bl = new THREE.Mesh(bladeGeo, darkMetalMat);
      bl.rotation.y = 0.28;
      bw.add(bl);
      this.propHub.add(bw);
    }

    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = 128;
    blurCanvas.height = 128;
    const bctx = blurCanvas.getContext('2d')!;
    const rg = bctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    rg.addColorStop(0, 'rgba(40,45,52,0)');
    rg.addColorStop(0.25, 'rgba(55,60,70,0.35)');
    rg.addColorStop(0.9, 'rgba(230,240,255,0.28)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    bctx.fillStyle = rg;
    bctx.fillRect(0, 0, 128, 128);

    this.propBlurMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(blurCanvas),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), this.propBlurMat);
    this.propHub.add(disc);
    this.modelGroup.add(this.propHub);
  }

  private initTrails(scene: THREE.Scene): void {
    for (let i = 0; i < this.trailLength; i++) {
      this.leftTrailPoints.push(new THREE.Vector3());
      this.rightTrailPoints.push(new THREE.Vector3());
    }
    this.leftTrailGeo = new THREE.BufferGeometry().setFromPoints(this.leftTrailPoints);
    this.rightTrailGeo = new THREE.BufferGeometry().setFromPoints(this.rightTrailPoints);
    this.trailMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const lLine = new THREE.Line(this.leftTrailGeo, this.trailMat);
    const rLine = new THREE.Line(this.rightTrailGeo, this.trailMat);
    lLine.frustumCulled = false;
    rLine.frustumCulled = false;
    scene.add(lLine, rLine);
  }

  private initPooledFX(scene: THREE.Scene): void {
    const count = 110;
    const geo = new THREE.IcosahedronGeometry(0.55, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.fxMesh = new THREE.InstancedMesh(geo, mat, count);
    this.fxMesh.frustumCulled = false;

    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < count; i++) {
      this.fxParticles.push({
        pos: new THREE.Vector3(0, -900, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.8,
        size: 1,
      });
      this.fxDummy.position.set(0, -900, 0);
      this.fxDummy.scale.setScalar(0.001);
      this.fxDummy.updateMatrix();
      this.fxMesh.setMatrixAt(i, this.fxDummy.matrix);
      this.fxMesh.setColorAt(i, white);
    }
    this.fxMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.fxMesh);
  }

  private spawnFxParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    size: number,
    maxLife: number,
    hexColor: number
  ): void {
    const idx = this.fxCursor;
    this.fxCursor = (this.fxCursor + 1) % this.fxParticles.length;
    const p = this.fxParticles[idx];
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    this.fxMesh.setColorAt(idx, this.tmpColor.setHex(hexColor));
    if (this.fxMesh.instanceColor) this.fxMesh.instanceColor.needsUpdate = true;
  }
  private readonly tmpColor = new THREE.Color();

  private drawLive3DCockpitDisplays(telemetry: FlightTelemetry): void {
    const ctx = this.pfdCtx;
    ctx.fillStyle = '#07111e';
    ctx.fillRect(0, 0, 256, 128);

    // Left screen: Primary Flight Display (Artificial Horizon + IAS/ALT)
    ctx.save();
    ctx.beginPath();
    ctx.rect(6, 6, 124, 116);
    ctx.clip();

    ctx.translate(68, 64);
    ctx.rotate(THREE.MathUtils.degToRad(-telemetry.rollDeg));
    const pitchPx = clamp(telemetry.pitchDeg * 1.6, -55, 55);
    ctx.fillStyle = '#1b5e9e';
    ctx.fillRect(-90, -110 + pitchPx, 180, 110);
    ctx.fillStyle = '#5c4028';
    ctx.fillRect(-90, pitchPx, 180, 110);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-90, pitchPx - 1, 180, 2);
    ctx.restore();

    // Aircraft reference symbol & digital tapes
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, 124, 116);
    ctx.beginPath();
    ctx.moveTo(52, 64);
    ctx.lineTo(63, 64);
    ctx.moveTo(73, 64);
    ctx.lineTo(84, 64);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`${Math.round(telemetry.airspeedKts)}KT`, 10, 20);
    ctx.fillText(`${Math.round(telemetry.altitudeFt)}FT`, 72, 20);
    ctx.fillStyle = '#facc15';
    ctx.fillText(`M${telemetry.mach.toFixed(2)}`, 10, 116);
    ctx.fillStyle = '#34d399';
    ctx.fillText(`HDG ${String(Math.round(telemetry.headingDeg)).padStart(3, '0')}`, 68, 116);

    // Right screen: Tactical Navigation & Systems MFD
    ctx.strokeStyle = '#1e3a5f';
    ctx.strokeRect(136, 6, 114, 116);
    ctx.beginPath();
    ctx.arc(193, 62, 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#34d399';
    ctx.fillText(telemetry.nearestAirbaseIcao, 142, 20);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${(telemetry.nearestAirbaseDistM / 1000).toFixed(1)}KM`, 192, 20);
    ctx.fillStyle = telemetry.afterburnerActive ? '#fb923c' : '#38bdf8';
    ctx.fillText(
      telemetry.afterburnerActive
        ? 'THR: MAX AB'
        : `THR: ${Math.round(telemetry.throttle * 100)}%`,
      142,
      116
    );

    this.pfdTexture.needsUpdate = true;
  }

  public resetTrails(pos: THREE.Vector3): void {
    for (let i = 0; i < this.trailLength; i++) {
      this.leftTrailPoints[i].copy(pos);
      this.rightTrailPoints[i].copy(pos);
    }
  }

  public getVariant(): AircraftVariantId {
    return this.currentVariant;
  }

  public update(
    dt: number,
    elapsed: number,
    telemetry: FlightTelemetry,
    nightLights: number
  ): void {
    this.root.position.copy(telemetry.position);
    this.root.quaternion.copy(telemetry.quaternion);
    this.root.updateMatrixWorld();

    // Update 3D Cockpit Stick, Throttle & Live Avionics Screen (at ~15 Hz to save GPU uploads!)
    this.cockpitStickPivot.rotation.x = telemetry.elevatorInput * 0.35;
    this.cockpitStickPivot.rotation.z = -telemetry.aileronInput * 0.35;
    this.cockpitThrottlePivot.rotation.x = -telemetry.throttle * 0.55;

    this.pfdTimer -= dt;
    if (this.pfdTimer <= 0) {
      this.pfdTimer = 0.07;
      this.drawLive3DCockpitDisplays(telemetry);
    }

    // Propeller / High-Bypass Turbofan spin
    const spinSpeed = 16 + telemetry.rpmNormalized * 56;
    this.propHub.rotation.z += spinSpeed * dt;
    if (this.propBlurMat) {
      this.propBlurMat.opacity = clamp(telemetry.rpmNormalized * 0.78, 0.08, 0.75);
    }
    for (let i = 0; i < this.turbofanRotors.length; i++) {
      this.turbofanRotors[i].rotation.z += spinSpeed * 1.3 * dt;
    }

    // Animated Control Surfaces (Ailerons, Flaps, Elevators, Rudders, Airbrakes, Gear)
    const maxAil = 0.42;
    this.leftAileronPivot.rotation.x = telemetry.aileronInput * maxAil;
    this.rightAileronPivot.rotation.x = -telemetry.aileronInput * maxAil;
    this.leftFlapPivot.rotation.x = telemetry.flapAnim * 0.58;
    this.rightFlapPivot.rotation.x = telemetry.flapAnim * 0.58;
    this.elevatorPivot.rotation.x = -telemetry.elevatorInput * 0.34;
    for (let i = 0; i < this.rudderPivots.length; i++) {
      this.rudderPivots[i].rotation.y = -telemetry.rudderInput * 0.4;
    }
    for (let i = 0; i < this.airbrakePivots.length; i++) {
      this.airbrakePivots[i].rotation.x = telemetry.airbrakeAnim * 0.92;
    }

    const retract = 1.0 - telemetry.gearDeployAnim;
    this.noseGearPivot.rotation.x = retract * 1.48;
    this.leftGearPivot.rotation.z = -retract * 1.44;
    this.rightGearPivot.rotation.z = retract * 1.44;
    const gearVis = telemetry.gearDeployAnim > 0.03;
    this.noseGearPivot.visible = gearVis;
    this.leftGearPivot.visible = gearVis;
    this.rightGearPivot.visible = gearVis;

    // Afterburner Thruster Plasma & Shock Diamonds!
    if (this.abOuterMat) {
      const ab = telemetry.afterburnerAmount;
      const flicker = 0.92 + Math.sin(elapsed * 62) * 0.08;
      this.afterburnerGroup.visible = ab > 0.02;
      this.abOuterMat.opacity = clamp(ab * 0.85 * flicker, 0, 0.92);
      this.abCoreMat.opacity = clamp(ab * 0.96, 0, 1);
      this.abDiamondMat.opacity = clamp((ab - 0.15) * 1.15 * flicker, 0, 0.95);
      this.afterburnerGroup.scale.set(1, 1, (0.55 + ab * 0.72) * flicker);
      this.abLight.intensity = ab * 14.0 * flicker;
    }

    // Transonic Mach Prandtl-Glauert Vapor Cone (Mach 0.95 .. 1.07)
    const machBand = 1.0 - Math.min(1, Math.abs(telemetry.mach - 1.0) / 0.075);
    this.machConeMat.opacity = machBand * 0.42;
    this.machConeMesh.visible = machBand > 0.02;
    if (this.machConeMesh.visible) {
      const jitter = 0.95 + Math.sin(elapsed * 48) * 0.07;
      this.machConeMesh.scale.set(jitter, jitter, 1);
    }

    // High-G Over-Wing Aerodynamic Condensation Vapor (> 4.2G)
    const gVapor = clamp((telemetry.gForce - 4.2) / 3.8, 0, 1);
    this.lexVaporMat.opacity = gVapor * 0.38;
    this.lexVaporMesh.visible = gVapor > 0.02;

    // Strobe & Landing Lights
    const strobeFlash = Math.sin(elapsed * 7.5) > 0.86 ? 1.0 : 0.12;
    this.strobeMat.opacity = strobeFlash;
    this.landingSpot.intensity = telemetry.gearDown ? 2.2 + nightLights * 5.0 : 0;

    // Wingtip Condensation Ribbons (brighten during high-G fighter turns or fast flight!)
    this.leftTipWorld.copy(this.leftTipLocal).applyMatrix4(this.root.matrixWorld);
    this.rightTipWorld.copy(this.rightTipLocal).applyMatrix4(this.root.matrixWorld);

    for (let i = this.trailLength - 1; i > 0; i--) {
      this.leftTrailPoints[i].copy(this.leftTrailPoints[i - 1]);
      this.rightTrailPoints[i].copy(this.rightTrailPoints[i - 1]);
    }
    this.leftTrailPoints[0].copy(this.leftTipWorld);
    this.rightTrailPoints[0].copy(this.rightTipWorld);
    this.leftTrailGeo.setFromPoints(this.leftTrailPoints);
    this.rightTrailGeo.setFromPoints(this.rightTrailPoints);

    const speedVortex = clamp((telemetry.airspeedKts - 90) / 280, 0, 0.34);
    const gVortex = clamp((Math.abs(telemetry.gForce) - 2.2) / 4.5, 0, 0.55);
    this.trailMat.opacity = telemetry.onGround ? 0 : clamp(speedVortex + gVortex, 0, 0.78);

    // Pooled FX Spawners: Water Spray, Runway Touchdown Tire Smoke & Hull Damage Smoke!
    if (telemetry.waterSkimIntensity > 0.05) {
      this.tmpVec
        .copy(telemetry.position)
        .add(new THREE.Vector3((Math.random() - 0.5) * 3, -0.8, (Math.random() - 0.5) * 3));
      this.spawnFxParticle(
        this.tmpVec,
        new THREE.Vector3((Math.random() - 0.5) * 8, 4 + Math.random() * 6, (Math.random() - 0.5) * 8),
        0.7 + telemetry.waterSkimIntensity,
        0.65,
        0xf0f9ff
      );
    }
    if (telemetry.tireSmokeIntensity > 0.1 && telemetry.onGround) {
      this.tmpVec
        .copy(telemetry.position)
        .addScaledVector(telemetry.forward, -1.2)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.4, -0.95, 0));
      this.spawnFxParticle(
        this.tmpVec,
        new THREE.Vector3((Math.random() - 0.5) * 4, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 4),
        1.1,
        0.9,
        0xe2e8f0
      );
    }
    if (telemetry.hullIntegrity < 55 && Math.random() < 0.55) {
      this.tmpVec.copy(telemetry.position).addScaledVector(telemetry.forward, -3.6);
      this.spawnFxParticle(
        this.tmpVec,
        new THREE.Vector3((Math.random() - 0.5) * 3, 2.2, (Math.random() - 0.5) * 3),
        1.25,
        1.2,
        telemetry.hullIntegrity < 25 ? 0x1e293b : 0x64748b
      );
    }

    for (let i = 0; i < this.fxParticles.length; i++) {
      const p = this.fxParticles[i];
      if (p.life > 0) {
        p.life -= dt;
        p.pos.addScaledVector(p.vel, dt);
        const frac = Math.max(0, p.life / p.maxLife);
        this.fxDummy.position.copy(p.pos);
        this.fxDummy.scale.setScalar(p.size * (1.8 - frac * 0.9) * Math.min(1, frac * 3));
      } else {
        this.fxDummy.position.set(0, -900, 0);
        this.fxDummy.scale.setScalar(0.001);
      }
      this.fxDummy.updateMatrix();
      this.fxMesh.setMatrixAt(i, this.fxDummy.matrix);
    }
    this.fxMesh.instanceMatrix.needsUpdate = true;
  }
}
