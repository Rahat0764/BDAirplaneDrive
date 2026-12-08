import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../aircraft/AircraftModel';
import { FlightPhysics } from '../flight/FlightPhysics';
import {
  AircraftVariantId,
  CombatHudSnapshot,
  CombatTargetContact,
  CombatTargetKind,
  ControlInputs,
  FlightTelemetry,
} from '../types';
import { clamp } from '../utils/noise';
import { ISLAND_AIRBASES } from '../world/TerrainSystem';

interface ActiveEntity {
  id: number;
  callsign: string;
  kind: CombatTargetKind;
  isFriendly: boolean;
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  headingRad: number;
  bankRad: number;
  orbitCenter: THREE.Vector3;
  orbitRadius: number;
  cruiseAlt: number;
  speedMs: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  attackCooldown: number;
}

interface ActiveMissile {
  active: boolean;
  fromEnemy: boolean;
  mesh: THREE.Group;
  trailPoints: THREE.Vector3[];
  trailGeo: THREE.BufferGeometry;
  trailLine: THREE.Line;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  targetId: number | null;
  life: number;
  spoofedByFlare: boolean;
}

interface TracerBolt {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface FlareNode {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface ExplosionNode {
  active: boolean;
  pos: THREE.Vector3;
  age: number;
  maxAge: number;
  radius: number;
}

export interface CombatAudioCallbacks {
  onMissileLaunch: () => void;
  onCannonShot: () => void;
  onFlarePop: () => void;
  onExplosion: (distanceM: number) => void;
  onLockToneState: (state: 'NONE' | 'TRACKING' | 'LOCKED', incomingThreat: boolean) => void;
}

export class CombatSystem {
  public readonly group = new THREE.Group();

  private entities: ActiveEntity[] = [];
  private nextEntityId = 1;

  private missiles: ActiveMissile[] = [];
  private tracers: TracerBolt[] = [];
  private tracerMesh: THREE.InstancedMesh;

  private flares: FlareNode[] = [];
  private flareMesh: THREE.InstancedMesh;

  private explosions: ExplosionNode[] = [];
  private fireballMesh: THREE.InstancedMesh;
  private shockwaveMesh: THREE.InstancedMesh;

  private missilesRemaining = 6;
  private missilesMax = 6;
  private missileReloadTimer = 0;
  private missileCooldown = 0;

  private flaresRemaining = 16;
  private flareCooldown = 0;

  private cannonHeat = 0;
  private cannonCooldown = 0;
  private cannonSideToggle = 1;

  private lockTargetId: number | null = null;
  private lockProgress = 0;
  private lockState: 'NONE' | 'TRACKING' | 'LOCKED' = 'NONE';

  private killsTotal = 0;
  private missionKills = 0;
  private lastKillCallsign: string | null = null;
  private lastKillTimer = 0;

  private combatEnabledInFreeFlight = true;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    scene: THREE.Scene,
    private audioHooks: CombatAudioCallbacks
  ) {
    // 1. Pooled Pulse Cannon Glowing Tracers (48 slots)
    const tracerGeo = new THREE.CylinderGeometry(0.08, 0.08, 7.5, 5);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      blending: THREE.AdditiveBlending,
    });
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, 48);
    this.tracerMesh.frustumCulled = false;
    for (let i = 0; i < 48; i++) {
      this.tracers.push({
        active: false,
        pos: new THREE.Vector3(0, -900, 0),
        vel: new THREE.Vector3(),
        life: 0,
      });
      this.hideInstance(this.tracerMesh, i);
    }
    this.group.add(this.tracerMesh);

    // 2. Pooled Countermeasure Flares (24 slots)
    const flareGeo = new THREE.SphereGeometry(0.65, 8, 8);
    const flareMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      blending: THREE.AdditiveBlending,
    });
    this.flareMesh = new THREE.InstancedMesh(flareGeo, flareMat, 24);
    this.flareMesh.frustumCulled = false;
    for (let i = 0; i < 24; i++) {
      this.flares.push({
        active: false,
        pos: new THREE.Vector3(0, -900, 0),
        vel: new THREE.Vector3(),
        life: 0,
      });
      this.hideInstance(this.flareMesh, i);
    }
    this.group.add(this.flareMesh);

    // 3. Pooled 3D Fireballs & Expanding Shockwave Rings (12 slots)
    this.fireballMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 2),
      new THREE.MeshBasicMaterial({
        color: 0xff7b29,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      12
    );
    this.fireballMesh.frustumCulled = false;

    const ringGeo = new THREE.RingGeometry(0.82, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.shockwaveMesh = new THREE.InstancedMesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffe8cc,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      12
    );
    this.shockwaveMesh.frustumCulled = false;

    for (let i = 0; i < 12; i++) {
      this.explosions.push({
        active: false,
        pos: new THREE.Vector3(0, -900, 0),
        age: 0,
        maxAge: 1.4,
        radius: 28,
      });
      this.hideInstance(this.fireballMesh, i);
      this.hideInstance(this.shockwaveMesh, i);
    }
    this.group.add(this.fireballMesh, this.shockwaveMesh);

    // 4. Pooled Guided Missiles + Persistent Smoke Ribbon Trails (14 slots)
    const mBody = new THREE.CylinderGeometry(0.11, 0.11, 2.8, 8);
    mBody.rotateX(Math.PI / 2);
    const mMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff9f1c,
      blending: THREE.AdditiveBlending,
    });
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });

    for (let i = 0; i < 14; i++) {
      const mGrp = new THREE.Group();
      mGrp.add(new THREE.Mesh(mBody, mMat));
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), flameMat);
      flame.position.z = 1.6;
      mGrp.add(flame);
      mGrp.visible = false;
      this.group.add(mGrp);

      const pts: THREE.Vector3[] = [];
      for (let p = 0; p < 26; p++) pts.push(new THREE.Vector3(0, -900, 0));
      const tGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const tLine = new THREE.Line(tGeo, trailMat);
      tLine.frustumCulled = false;
      tLine.visible = false;
      this.group.add(tLine);

      this.missiles.push({
        active: false,
        fromEnemy: false,
        mesh: mGrp,
        trailPoints: pts,
        trailGeo: tGeo,
        trailLine: tLine,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        targetId: null,
        life: 0,
        spoofedByFlare: false,
      });
    }

    this.spawnDefaultWorldTrafficAndPatrols();
    scene.add(this.group);
  }

  private hideInstance(mesh: THREE.InstancedMesh, index: number): void {
    this.dummy.position.set(0, -900, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  public syncAircraftLoadout(variant: AircraftVariantId): void {
    const spec = AIRCRAFT_SPECS[variant];
    this.missilesMax = spec.missileCapacity;
    this.missilesRemaining = spec.missileCapacity;
    this.flaresRemaining = spec.isFighter ? 18 : 6;
    this.cannonHeat = 0;
    this.lockTargetId = null;
    this.lockProgress = 0;
    this.lockState = 'NONE';
  }

  public resetMissionKills(): void {
    this.missionKills = 0;
  }

  private buildAiMesh(kind: CombatTargetKind, isFriendly: boolean): THREE.Group {
    const g = new THREE.Group();
    if (kind === 'fighter' || kind === 'drone') {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: isFriendly ? 0xe2e8f0 : kind === 'fighter' ? 0x3b4252 : 0x475569,
        roughness: 0.35,
        metalness: 0.45,
      });
      const accent = new THREE.MeshStandardMaterial({
        color: isFriendly ? 0x0ea5e9 : 0xef4444,
        roughness: 0.3,
      });

      const scale = isFriendly ? 1.55 : kind === 'drone' ? 0.85 : 1.15;
      const fuse = new THREE.Mesh(new THREE.ConeGeometry(0.75 * scale, 9.5 * scale, 10), bodyMat);
      fuse.rotation.x = -Math.PI / 2;
      g.add(fuse);

      const wings = new THREE.Mesh(
        new THREE.BoxGeometry(10.5 * scale, 0.14 * scale, 2.8 * scale),
        bodyMat
      );
      wings.position.z = 0.6 * scale;
      g.add(wings);

      const tail = new THREE.Mesh(
        new THREE.BoxGeometry(0.14 * scale, 1.9 * scale, 1.6 * scale),
        accent
      );
      tail.position.set(0, 1.0 * scale, 3.6 * scale);
      g.add(tail);

      if (!isFriendly) {
        const engineGlow = new THREE.Mesh(
          new THREE.SphereGeometry(0.38 * scale, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xff7b00 })
        );
        engineGlow.position.z = 4.8 * scale;
        g.add(engineGlow);
      }
    } else if (kind === 'radar' || kind === 'sam') {
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.7 });
      const domeMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.4 });
      const ped = new THREE.Mesh(new THREE.BoxGeometry(9, 7, 9), baseMat);
      ped.position.y = 3.5;
      g.add(ped);
      if (kind === 'radar') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(5.5, 14, 12), domeMat);
        dome.position.y = 9.5;
        g.add(dome);
      } else {
        const launcher = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.2, 7.5), domeMat);
        launcher.position.y = 8.2;
        launcher.rotation.x = -0.48;
        g.add(launcher);
      }
    } else {
      // Hostile Warship Corvette
      const hullMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.55 });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(14, 8, 86), hullMat);
      hull.position.y = 3.8;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 24), hullMat);
      bridge.position.set(0, 11, -6);
      g.add(hull, bridge);
    }
    return g;
  }

  public clearEntities(): void {
    for (const e of this.entities) {
      this.group.remove(e.mesh);
    }
    this.entities = [];
  }

  public spawnDefaultWorldTrafficAndPatrols(): void {
    this.clearEntities();

    // 4 Friendly Civil Inter-Island Airliners so airspace feels alive!
    for (let i = 0; i < 4; i++) {
      const ab = ISLAND_AIRBASES[i];
      this.spawnEntity({
        callsign: `BENGAL-${101 + i} [CIVIL]`,
        kind: 'fighter',
        isFriendly: true,
        center: new THREE.Vector3(ab.centerX, 1150 + i * 280, ab.centerZ),
        orbitRadius: 4200 + i * 600,
        speedMs: 145,
        hp: 200,
      });
    }

    // Optional Hostile Training Drones & Outer-Sector Patrol Bandits
    this.spawnEntity({
      callsign: 'DRONE-ALPHA',
      kind: 'drone',
      isFriendly: false,
      center: new THREE.Vector3(-2200, 680, -2800),
      orbitRadius: 1450,
      speedMs: 118,
      hp: 60,
    });
    this.spawnEntity({
      callsign: 'DRONE-BRAVO',
      kind: 'drone',
      isFriendly: false,
      center: new THREE.Vector3(2400, 820, -3400),
      orbitRadius: 1650,
      speedMs: 124,
      hp: 60,
    });
    this.spawnEntity({
      callsign: 'TALON-01',
      kind: 'fighter',
      isFriendly: false,
      center: new THREE.Vector3(-9500, 1250, -10800),
      orbitRadius: 2400,
      speedMs: 185,
      hp: 100,
    });
    this.spawnEntity({
      callsign: 'SABLE-02',
      kind: 'fighter',
      isFriendly: false,
      center: new THREE.Vector3(11500, 1350, -8800),
      orbitRadius: 2500,
      speedMs: 192,
      hp: 100,
    });
  }

  public spawnMissionScenario(
    scenario: 'air_intercept' | 'canyon_sead' | 'ace_furball',
    getTerrainHeight: (x: number, z: number) => number
  ): void {
    this.clearEntities();
    this.resetMissionKills();

    if (scenario === 'air_intercept') {
      // 3 Hostile Bandits & Recon Drones approaching Cox's Bazar Coast!
      const defs = [
        { cs: 'RECON-01', kind: 'drone' as const, x: -1200, y: 650, z: -3200, r: 1200, spd: 125 },
        { cs: 'VANGUARD', kind: 'fighter' as const, x: 950, y: 880, z: -4200, r: 1600, spd: 175 },
        { cs: 'COBRA', kind: 'fighter' as const, x: -450, y: 1050, z: -5100, r: 1750, spd: 182 },
      ];
      for (const d of defs) {
        this.spawnEntity({
          callsign: d.cs,
          kind: d.kind,
          isFriendly: false,
          center: new THREE.Vector3(d.x, d.y, d.z),
          orbitRadius: d.r,
          speedMs: d.spd,
          hp: d.kind === 'drone' ? 60 : 100,
        });
      }
    } else if (scenario === 'canyon_sead') {
      // 4 Hostile Radar & SAM Sites on Ember Mesa Island (OYSQ)!
      const oysq = ISLAND_AIRBASES[4];
      const offsets: Array<[number, number, CombatTargetKind, string]> = [
        [-1150, -950, 'radar', 'RADAR-NORTH'],
        [1050, -1200, 'sam', 'SAM-BATTERY-1'],
        [-1400, 850, 'sam', 'SAM-BATTERY-2'],
        [1250, 920, 'radar', 'COMMAND-RADAR'],
      ];
      for (const [ox, oz, kind, cs] of offsets) {
        const wx = oysq.centerX + ox;
        const wz = oysq.centerZ + oz;
        const wy = Math.max(4, getTerrainHeight(wx, wz));
        this.spawnEntity({
          callsign: cs,
          kind,
          isFriendly: false,
          center: new THREE.Vector3(wx, wy, wz),
          orbitRadius: 0,
          speedMs: 0,
          hp: 100,
        });
      }
    } else if (scenario === 'ace_furball') {
      // 4 Elite Ace Fighters over Central Bay near Sky Carrier DFC-01!
      for (let i = 0; i < 4; i++) {
        this.spawnEntity({
          callsign: `CRIMSON-ACE-${i + 1}`,
          kind: 'fighter',
          isFriendly: false,
          center: new THREE.Vector3(3600 + (i - 1.5) * 1200, 1100 + i * 240, -5200 - i * 650),
          orbitRadius: 1950,
          speedMs: 205,
          hp: 100,
        });
      }
    }
  }

  /**
   * Endless Survival: clear the arena and spawn one escalating wave of
   * hostile fighters over the central bay. Does NOT reset missionKills (the
   * wave counter lives in GameplayManager) — callers start a run with
   * resetMissionKills() first.
   */
  public spawnSurvivalWave(wave: number): void {
    this.clearEntities();
    const count = Math.min(2 + wave, 8);
    const speed = Math.min(185 + wave * 8, 262);
    for (let i = 0; i < count; i++) {
      this.spawnEntity({
        callsign: `BANDIT-${i + 1}`,
        kind: 'fighter',
        isFriendly: false,
        center: new THREE.Vector3(
          3600 + (i - count / 2) * 1300,
          1150 + (i % 3) * 260,
          -5200 - (i % 4) * 700
        ),
        orbitRadius: 1900 + (i % 3) * 350,
        speedMs: speed,
        hp: 100,
      });
    }
  }

  private spawnEntity(opts: {
    callsign: string;
    kind: CombatTargetKind;
    isFriendly: boolean;
    center: THREE.Vector3;
    orbitRadius: number;
    speedMs: number;
    hp: number;
  }): void {
    const mesh = this.buildAiMesh(opts.kind, opts.isFriendly);
    const angle = Math.random() * Math.PI * 2;
    const pos = opts.center.clone();
    if (opts.orbitRadius > 10) {
      pos.x += Math.cos(angle) * opts.orbitRadius;
      pos.z += Math.sin(angle) * opts.orbitRadius;
    }
    mesh.position.copy(pos);
    this.group.add(mesh);

    this.entities.push({
      id: this.nextEntityId++,
      callsign: opts.callsign,
      kind: opts.kind,
      isFriendly: opts.isFriendly,
      mesh,
      position: pos,
      velocity: new THREE.Vector3(),
      headingRad: angle + Math.PI * 0.5,
      bankRad: 0,
      orbitCenter: opts.center.clone(),
      orbitRadius: opts.orbitRadius,
      cruiseAlt: opts.center.y,
      speedMs: opts.speedMs,
      hp: opts.hp,
      maxHp: opts.hp,
      alive: true,
      respawnTimer: 0,
      attackCooldown: 9 + Math.random() * 8,
    });
  }

  private triggerExplosion(pos: THREE.Vector3, playerPos: THREE.Vector3, radius = 32): void {
    for (let i = 0; i < this.explosions.length; i++) {
      const ex = this.explosions[i];
      if (!ex.active) {
        ex.active = true;
        ex.pos.copy(pos);
        ex.age = 0;
        ex.maxAge = 1.35;
        ex.radius = radius;
        break;
      }
    }
    this.audioHooks.onExplosion(pos.distanceTo(playerPos));
  }

  private launchMissile(
    fromEnemy: boolean,
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    baseVel: THREE.Vector3,
    targetId: number | null
  ): void {
    for (let i = 0; i < this.missiles.length; i++) {
      const m = this.missiles[i];
      if (!m.active) {
        m.active = true;
        m.fromEnemy = fromEnemy;
        m.position.copy(origin).addScaledVector(forward, 3.5).add(new THREE.Vector3(0, -0.7, 0));
        m.velocity
          .copy(baseVel)
          .addScaledVector(forward, fromEnemy ? 340 : 480);
        m.targetId = targetId;
        m.life = fromEnemy ? 7.5 : 9.5;
        m.spoofedByFlare = false;
        m.mesh.position.copy(m.position);
        m.mesh.visible = true;
        for (let p = 0; p < m.trailPoints.length; p++) {
          m.trailPoints[p].copy(m.position);
        }
        m.trailLine.visible = true;
        break;
      }
    }
  }

  public update(
    dt: number,
    inputs: ControlInputs,
    telemetry: FlightTelemetry,
    physics: FlightPhysics,
    gameplayMode: string,
    getTerrainHeight: (x: number, z: number) => number
  ): CombatHudSnapshot {
    const spec = AIRCRAFT_SPECS[physics.getVariant()];
    telemetry.haptics.weaponFirePulse = 0;
    telemetry.haptics.explosionPulse = 0;

    if (this.lastKillTimer > 0) {
      this.lastKillTimer -= dt;
      if (this.lastKillTimer <= 0) this.lastKillCallsign = null;
    }

    // Regenerate / Reload Tactical Missiles smoothly over 9s per missile (or instant on runway!)
    if (this.missilesRemaining < this.missilesMax) {
      const reloadSpeed =
        telemetry.onGround &&
        (telemetry.surfaceType === 'runway' || telemetry.surfaceType === 'carrier')
          ? 2.5
          : 1 / 9.0;
      this.missileReloadTimer += dt * reloadSpeed;
      if (this.missileReloadTimer >= 1.0) {
        this.missileReloadTimer = 0;
        this.missilesRemaining++;
      }
    } else {
      this.missileReloadTimer = 0;
    }

    if (this.missileCooldown > 0) this.missileCooldown -= dt;
    if (this.flareCooldown > 0) this.flareCooldown -= dt;
    if (this.cannonCooldown > 0) this.cannonCooldown -= dt;

    // 1. Update AI Entities (Believable 3D banked turns & patrols)
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.alive) {
        if (gameplayMode !== 'missions') {
          e.respawnTimer -= dt;
          if (e.respawnTimer <= 0) {
            e.alive = true;
            e.hp = e.maxHp;
            e.mesh.visible = true;
          }
        }
        continue;
      }

      if (e.speedMs > 1) {
        // Smooth circular/dogfight orbit steering without sudden teleports!
        const toCenter = this.tmpVec.subVectors(e.orbitCenter, e.position);
        const distCenter = Math.hypot(toCenter.x, toCenter.z);
        let desiredHeading = Math.atan2(toCenter.x, toCenter.z) + Math.PI * 0.52;
        if (distCenter > e.orbitRadius * 1.18) {
          desiredHeading = Math.atan2(toCenter.x, toCenter.z) + 0.35;
        }

        // Engage player dynamically if hostile fighter within 4.8 km in combat modes
        const distToPlayer = e.position.distanceTo(telemetry.position);
        if (
          !e.isFriendly &&
          e.kind === 'fighter' &&
          distToPlayer < 4800 &&
          (gameplayMode === 'missions' || gameplayMode === 'combat_patrol')
        ) {
          const dx = telemetry.position.x - e.position.x;
          const dz = telemetry.position.z - e.position.z;
          desiredHeading = Math.atan2(dx, dz);

          // Occasional enemy missile launch if behind/facing player!
          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0 && distToPlayer > 750 && distToPlayer < 3800) {
            e.attackCooldown = 12 + Math.random() * 8;
            const fwd = new THREE.Vector3(
              Math.sin(e.headingRad),
              0,
              Math.cos(e.headingRad)
            );
            const dirToP = this.tmpVec2
              .subVectors(telemetry.position, e.position)
              .normalize();
            if (fwd.dot(dirToP) > 0.72) {
              this.launchMissile(true, e.position, fwd, e.velocity, -1);
            }
          }
        }

        let diff = ((desiredHeading - e.headingRad + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const maxTurnRate = 0.68;
        const turnRate = clamp(diff * 1.2, -maxTurnRate, maxTurnRate);
        e.headingRad += turnRate * dt;
        const targetBank = clamp(-turnRate * 1.15, -0.95, 0.95);
        e.bankRad += (targetBank - e.bankRad) * Math.min(1, dt * 3.5);

        const vx = Math.sin(e.headingRad) * e.speedMs;
        const vz = Math.cos(e.headingRad) * e.speedMs;
        const altErr = e.cruiseAlt - e.position.y;
        const vy = clamp(altErr * 0.35, -18, 18);

        e.velocity.set(vx, vy, vz);
        e.position.addScaledVector(e.velocity, dt);

        // Terrain safety floor for AI aircraft
        const minAiAlt = Math.max(80, getTerrainHeight(e.position.x, e.position.z) + 120);
        if (e.position.y < minAiAlt) e.position.y = minAiAlt;

        e.mesh.position.copy(e.position);
        e.mesh.rotation.set(0, e.headingRad + Math.PI, e.bankRad, 'YXZ');
      }
    }

    // 2. Seeker Target Acquisition & Lock-On Evaluation
    const contacts: CombatTargetContact[] = [];
    let bestCandidate: ActiveEntity | null = null;
    let bestConeScore = -1;

    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.alive) continue;

      const toTarget = this.tmpVec.subVectors(e.position, telemetry.position);
      const dist = toTarget.length();
      const dir = toTarget.divideScalar(Math.max(dist, 0.1));
      const cosAngle = telemetry.forward.dot(dir);
      const inCone = !e.isFriendly && dist < 7400 && cosAngle > 0.85; // ~31° forward radar cone

      if (inCone && spec.missileCapacity > 0) {
        const score = cosAngle - dist / 24000;
        if (score > bestConeScore) {
          bestConeScore = score;
          bestCandidate = e;
        }
      }

      contacts.push({
        id: e.id,
        callsign: e.callsign,
        kind: e.kind,
        isFriendly: e.isFriendly,
        position: e.position,
        velocity: e.velocity,
        hp: e.hp,
        maxHp: e.maxHp,
        alive: e.alive,
        distanceM: dist,
        inForwardCone: inCone,
        isLocked: false,
        isTracking: false,
      });
    }

    if (bestCandidate && this.missilesRemaining > 0) {
      if (this.lockTargetId !== bestCandidate.id) {
        this.lockTargetId = bestCandidate.id;
        this.lockProgress = 0.12;
      } else {
        this.lockProgress = Math.min(1, this.lockProgress + dt * 1.65);
      }
      this.lockState = this.lockProgress >= 1.0 ? 'LOCKED' : 'TRACKING';
    } else {
      this.lockProgress = Math.max(0, this.lockProgress - dt * 2.5);
      if (this.lockProgress <= 0.01) {
        this.lockTargetId = null;
        this.lockState = 'NONE';
      }
    }

    let lockedCallsign = '';
    let lockedDistanceM = 0;
    for (let i = 0; i < contacts.length; i++) {
      if (contacts[i].id === this.lockTargetId) {
        contacts[i].isTracking = this.lockState === 'TRACKING';
        contacts[i].isLocked = this.lockState === 'LOCKED';
        lockedCallsign = contacts[i].callsign;
        lockedDistanceM = contacts[i].distanceM;
      }
    }

    // 3. Fire Guided Missile!
    if (
      inputs.fireMissile &&
      spec.missileCapacity > 0 &&
      this.missilesRemaining > 0 &&
      this.missileCooldown <= 0
    ) {
      this.missilesRemaining--;
      this.missileCooldown = 0.35;
      const targetForShot = this.lockState === 'LOCKED' ? this.lockTargetId : bestCandidate?.id ?? null;
      this.launchMissile(
        false,
        telemetry.position,
        telemetry.forward,
        telemetry.velocity,
        targetForShot
      );
      telemetry.haptics.weaponFirePulse = 0.72;
      this.audioHooks.onMissileLaunch();
    }

    // 4. Fire Pulse Cannon!
    let cannonFiring = false;
    if (inputs.fireCannon && spec.hasCannon && this.cannonHeat < 0.98) {
      cannonFiring = true;
      this.cannonHeat = Math.min(1, this.cannonHeat + dt * 0.24);
      if (this.cannonCooldown <= 0) {
        this.cannonCooldown = 0.055; // ~1,100 rounds/min rapid fire!
        this.cannonSideToggle *= -1;
        for (let i = 0; i < this.tracers.length; i++) {
          const tr = this.tracers[i];
          if (!tr.active) {
            tr.active = true;
            tr.pos
              .copy(telemetry.position)
              .addScaledVector(telemetry.forward, 4.5)
              .addScaledVector(telemetry.right, this.cannonSideToggle * 0.65);
            tr.vel.copy(telemetry.velocity).addScaledVector(telemetry.forward, 1080);
            tr.life = 1.65;
            break;
          }
        }
        telemetry.haptics.weaponFirePulse = 0.28;
        this.audioHooks.onCannonShot();
      }
    } else {
      this.cannonHeat = Math.max(0, this.cannonHeat - dt * 0.36);
    }

    // 5. Countermeasure Flares!
    if (inputs.deployFlare && this.flaresRemaining > 0 && this.flareCooldown <= 0) {
      this.flaresRemaining--;
      this.flareCooldown = 0.4;
      this.audioHooks.onFlarePop();

      for (const side of [-1, 1]) {
        for (let i = 0; i < this.flares.length; i++) {
          const fl = this.flares[i];
          if (!fl.active) {
            fl.active = true;
            fl.pos.copy(telemetry.position).addScaledVector(telemetry.forward, -3.5);
            fl.vel
              .copy(telemetry.velocity)
              .addScaledVector(telemetry.right, side * 18)
              .add(new THREE.Vector3(0, -14, 0));
            fl.life = 3.2;
            break;
          }
        }
      }

      // Spoof any incoming enemy missile!
      for (const m of this.missiles) {
        if (m.active && m.fromEnemy) {
          m.spoofedByFlare = true;
        }
      }
    }

    // 6. Update Active Missiles (Proportional Navigation Guidance & Impact Detonation!)
    let incomingWarning = false;
    let incomingMinDist = 99999;

    for (let i = 0; i < this.missiles.length; i++) {
      const m = this.missiles[i];
      if (!m.active) continue;

      m.life -= dt;
      if (m.life <= 0) {
        m.active = false;
        m.mesh.visible = false;
        m.trailLine.visible = false;
        continue;
      }

      const speed = m.velocity.length();
      if (m.fromEnemy) {
        if (!m.spoofedByFlare) {
          incomingWarning = true;
          const dPlayer = m.position.distanceTo(telemetry.position);
          if (dPlayer < incomingMinDist) incomingMinDist = dPlayer;

          const desiredDir = this.tmpVec
            .subVectors(telemetry.position, m.position)
            .normalize();
          const curDir = this.tmpVec2.copy(m.velocity).divideScalar(Math.max(speed, 1));
          curDir.lerp(desiredDir, Math.min(1, dt * 2.2)).normalize();
          m.velocity.copy(curDir).multiplyScalar(Math.max(speed, 380));

          if (dPlayer < 22) {
            this.triggerExplosion(m.position, telemetry.position, 28);
            physics.applyCombatDamage(34);
            m.active = false;
            m.mesh.visible = false;
            m.trailLine.visible = false;
            continue;
          }
        }
      } else if (m.targetId !== null) {
        const target = this.entities.find((e) => e.id === m.targetId && e.alive);
        if (target) {
          // Lead intercept point + high-G proportional navigation turn
          const dist = m.position.distanceTo(target.position);
          const tIntercept = clamp(dist / Math.max(speed, 450), 0, 1.8);
          const leadPos = this.tmpVec
            .copy(target.position)
            .addScaledVector(target.velocity, tIntercept * 0.78);
          const desiredDir = leadPos.sub(m.position).normalize();
          const curDir = this.tmpVec2.copy(m.velocity).divideScalar(Math.max(speed, 1));
          curDir.lerp(desiredDir, Math.min(1, dt * 6.5)).normalize();
          m.velocity.copy(curDir).multiplyScalar(Math.min(720, speed + 180 * dt));

          if (dist < 38) {
            this.damageEntity(target, 120, telemetry);
            m.active = false;
            m.mesh.visible = false;
            m.trailLine.visible = false;
            continue;
          }
        }
      }

      m.position.addScaledVector(m.velocity, dt);

      // Terrain / sea impact check
      const gY = Math.max(0, getTerrainHeight(m.position.x, m.position.z));
      if (m.position.y <= gY) {
        this.triggerExplosion(m.position, telemetry.position, 26);
        // Check splash damage against ground radar/SAM sites
        if (!m.fromEnemy) {
          for (const e of this.entities) {
            if (e.alive && !e.isFriendly && e.position.distanceTo(m.position) < 65) {
              this.damageEntity(e, 120, telemetry);
            }
          }
        }
        m.active = false;
        m.mesh.visible = false;
        m.trailLine.visible = false;
        continue;
      }

      m.mesh.position.copy(m.position);
      this.tmpVec.copy(m.position).add(m.velocity);
      m.mesh.lookAt(this.tmpVec);

      for (let p = m.trailPoints.length - 1; p > 0; p--) {
        m.trailPoints[p].copy(m.trailPoints[p - 1]);
      }
      m.trailPoints[0].copy(m.position);
      m.trailGeo.setFromPoints(m.trailPoints);
    }

    // 7. Update Cannon Tracers & Hit Detection
    for (let i = 0; i < this.tracers.length; i++) {
      const tr = this.tracers[i];
      if (!tr.active) {
        this.dummy.position.set(0, -900, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      tr.life -= dt;
      tr.pos.addScaledVector(tr.vel, dt);
      if (tr.life <= 0 || tr.pos.y < 0) {
        tr.active = false;
        continue;
      }

      for (let eIdx = 0; eIdx < this.entities.length; eIdx++) {
        const e = this.entities[eIdx];
        if (!e.alive || e.isFriendly) continue;
        if (e.position.distanceToSquared(tr.pos) < 36 * 36) {
          this.damageEntity(e, 26, telemetry);
          tr.active = false;
          break;
        }
      }

      this.dummy.position.copy(tr.pos);
      this.tmpVec.copy(tr.vel).normalize();
      this.tmpQuat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.tmpVec);
      this.dummy.quaternion.copy(this.tmpQuat);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;

    // 8. Update Countermeasure Flares
    for (let i = 0; i < this.flares.length; i++) {
      const fl = this.flares[i];
      if (!fl.active) {
        this.dummy.position.set(0, -900, 0);
        this.dummy.scale.setScalar(0.0001);
      } else {
        fl.life -= dt;
        fl.vel.y -= 9.8 * dt;
        fl.vel.multiplyScalar(Math.max(0, 1 - 0.65 * dt));
        fl.pos.addScaledVector(fl.vel, dt);
        if (fl.life <= 0) fl.active = false;
        this.dummy.position.copy(fl.pos);
        this.dummy.scale.setScalar(clamp(fl.life * 0.6, 0.2, 1.3));
      }
      this.dummy.updateMatrix();
      this.flareMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.flareMesh.instanceMatrix.needsUpdate = true;

    // 9. Update 3D Fireball & Shockwave Explosions
    for (let i = 0; i < this.explosions.length; i++) {
      const ex = this.explosions[i];
      if (!ex.active) {
        this.dummy.position.set(0, -900, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.fireballMesh.setMatrixAt(i, this.dummy.matrix);
        this.shockwaveMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      ex.age += dt;
      if (ex.age >= ex.maxAge) {
        ex.active = false;
        continue;
      }
      const prog = ex.age / ex.maxAge;
      const fireScale = ex.radius * Math.sin(Math.min(1, prog * 1.35) * Math.PI) * 1.15;
      this.dummy.position.copy(ex.pos);
      this.dummy.rotation.set(0, ex.age * 2, 0);
      this.dummy.scale.setScalar(Math.max(0.1, fireScale));
      this.dummy.updateMatrix();
      this.fireballMesh.setMatrixAt(i, this.dummy.matrix);

      const shockScale = ex.radius * (0.4 + prog * 3.2);
      this.dummy.scale.setScalar(shockScale);
      this.dummy.updateMatrix();
      this.shockwaveMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.fireballMesh.instanceMatrix.needsUpdate = true;
    this.shockwaveMesh.instanceMatrix.needsUpdate = true;

    this.audioHooks.onLockToneState(
      spec.missileCapacity > 0 ? this.lockState : 'NONE',
      incomingWarning
    );

    return {
      missilesRemaining: this.missilesRemaining,
      missilesMax: this.missilesMax,
      missileReloadProgress: this.missileReloadTimer,
      flaresRemaining: this.flaresRemaining,
      cannonHeat: this.cannonHeat,
      cannonFiring,
      lockState: this.lockState,
      lockProgress: this.lockProgress,
      lockedTargetId: this.lockTargetId,
      lockedCallsign,
      lockedDistanceM,
      incomingMissileWarning: incomingWarning,
      incomingMissileDistM: incomingWarning ? incomingMinDist : 0,
      killsTotal: this.killsTotal,
      missionKills: this.missionKills,
      lastKillCallsign: this.lastKillCallsign,
      lastKillTimer: this.lastKillTimer,
      contacts,
    };
  }

  private damageEntity(
    target: ActiveEntity,
    dmg: number,
    telemetry: FlightTelemetry
  ): void {
    target.hp -= dmg;
    if (target.hp <= 0 && target.alive) {
      target.alive = false;
      target.mesh.visible = false;
      target.respawnTimer = 28;
      this.killsTotal++;
      this.missionKills++;
      this.lastKillCallsign = target.callsign;
      this.lastKillTimer = 3.6;
      telemetry.haptics.explosionPulse = 0.85;
      this.triggerExplosion(target.position, telemetry.position, 38);
      if (this.lockTargetId === target.id) {
        this.lockTargetId = null;
        this.lockProgress = 0;
        this.lockState = 'NONE';
      }
    } else {
      this.triggerExplosion(target.position, telemetry.position, 12);
    }
  }
}
