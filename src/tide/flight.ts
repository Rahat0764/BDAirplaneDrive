export const clamp = (v: number, min = -1, max = 1) => Math.min(max, Math.max(min, v));
export const ease = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
export const rad = Math.PI / 180;
export const strip = (x: number, z: number) => Math.abs(x) < 17 && Math.abs(z - 1750) < 660;
export const gates = [
  [0, 205, 480],
  [80, 215, -210],
  [395, 246, -800],
  [920, 212, -1120],
  [1460, 164, -860],
  [1650, 142, -210],
  [1480, 145, 500],
  [980, 180, 950],
  [360, 196, 1060],
  [-160, 205, 780],
];
export const bearing = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export type Mode = 'cloud' | 'tour' | 'race' | 'runway' | 'approach';
export class Flight {
  x = 0;
  y = 205;
  z = 1060;
  speed = 58;
  heading = 0;
  bank = 0;
  pitch = 0;
  path = 0;
  power = 0.66;
  rpm = 0.66;
  rollRate = 0;
  pitchRate = 0;
  yaw = 0;
  ground = false;
  stall = false;
  time = 0;
  gate = 0;
  result = '';
  sink = 0;
  load = 1;
  flap = 0;
  mode: Mode;
  constructor(mode: Mode) {
    this.mode = mode;
    if (mode === 'cloud') {
      this.y = 770;
      this.z = -1940;
    }
    if (mode === 'runway')
      Object.assign(this, { y: 5.12, z: 2310, speed: 0, power: 0, rpm: 0, ground: true });
    if (mode === 'approach')
      Object.assign(this, { y: 95, z: 3690, path: -0.061, speed: 39, power: 0.23, rpm: 0.23, flap: 1 });
  }
  step(
    dt: number,
    roll: number,
    pull: number,
    rudder: number,
    brake: boolean,
    manual: boolean,
    height: (x: number, z: number) => number,
  ) {
    if (this.result) return;
    this.time += dt;
    const v = this.speed,
      g = 9.81,
      q = (0.5 * 1.225 * Math.exp(-this.y / 9000) * v * v * 15.8) / 1010;
    const authority = clamp(v / 33, 0, 1);
    this.rpm = ease(this.rpm, this.power, 2.6, dt);
    this.yaw = ease(this.yaw, rudder, 7, dt);
    const trim = clamp((g / Math.max(q, 1) - 0.27 - 0.38 * this.flap) / 5.2, -0.06, 0.204);
    const wantedBank = roll * 1.13;
    const rollCmd = manual ? roll * 2.12 : clamp((wantedBank - this.bank) * 3.8, -1.83, 1.83);
    this.rollRate = ease(this.rollRate, this.ground ? 0 : rollCmd * authority, 9, dt);
    this.bank = clamp(this.bank + this.rollRate * dt, -1.44, 1.44);
    const target =
      trim +
      pull * 0.43 +
      (1 - Math.cos(this.bank)) * 0.11 +
      (this.mode === 'approach' && this.z > 2410 && !manual ? -0.073 : 0);
    let pitchCmd = manual ? pull * 0.75 : clamp((target - this.pitch) * 3.5 - this.path * 0.48, -0.68, 0.68);
    if (this.ground) pitchCmd = (Math.max(0, pull) * 0.205 * clamp((v - 18) / 11, 0, 1) - this.pitch) * 5;
    if (this.stall) pitchCmd -= 0.54;
    this.pitchRate = ease(this.pitchRate, pitchCmd * authority, 8, dt);
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -0.92, 0.92);
    const alpha = this.pitch - this.path;
    const excess = Math.max(0, Math.abs(alpha) - 0.242);
    this.stall = !this.ground && excess > 0.005;
    const cl = clamp(0.27 + 0.38 * this.flap + alpha * 5.2, -1.18, 1.53 + 0.3 * this.flap) / (1 + excess * 5);
    const drag =
      q *
      (0.032 +
        0.056 * cl * cl +
        0.036 * this.flap +
        excess * 0.8 +
        (brake ? 0.13 : 0) +
        0.04 * this.yaw ** 2);
    const thrust = Math.min(3.8, 178 / Math.max(1, v)) * this.rpm;
    const lift = q * cl + thrust * Math.sin(alpha);
    this.load = lift / g;
    const accel = thrust * Math.cos(alpha) - drag - g * Math.sin(this.path);
    this.speed = clamp(v + dt * (accel - (this.ground ? (brake ? 5.2 : 0.21) : 0)), 0, 112);
    if (this.ground) {
      this.heading += clamp(roll + this.yaw) * Math.min(v * 0.095, 6 / Math.max(v, 1), 0.61) * dt;
      if (lift > g && v > 23) this.ground = false;
    }
    if (!this.ground) {
      this.path = clamp(
        this.path + ((lift * Math.cos(this.bank) - g * Math.cos(this.path)) * dt) / Math.max(v, 12),
        -1.34,
        1.24,
      );
      this.heading +=
        dt *
        ((lift * Math.sin(this.bank)) / Math.max(16, v * Math.cos(this.path)) + this.yaw * 0.23 * authority);
    }
    const dx = this.x,
      dz = this.z,
      dy = this.y;
    this.x += Math.sin(this.heading) * this.speed * Math.cos(this.path) * dt;
    this.z -= Math.cos(this.heading) * this.speed * Math.cos(this.path) * dt;
    this.y += Math.sin(this.path) * this.speed * dt;
    const floor = height(this.x, this.z) + 1.12;
    if (this.ground || this.y <= floor) {
      if (!strip(this.x, this.z)) this.result = floor < 1.2 ? 'Water contact' : 'Off the runway';
      else if (!this.ground) {
        this.sink = Math.abs(this.speed * Math.sin(this.path));
        if (this.sink > 4.5 || Math.abs(this.bank) > 0.2 || Math.abs(Math.sin(this.heading)) > 0.28)
          this.result = 'Hard landing';
        else if (this.mode === 'approach') this.result = this.sink < 1.2 ? 'Silky touchdown' : 'Safe landing';
      }
      this.ground = true;
      this.y = floor;
      this.path = 0;
      this.bank = 0;
    }
    if (this.mode === 'race') {
      const [x, y, z] = gates[this.gate],
        prev = gates[this.gate - 1] || [0, 205, 1060];
      const a = x - prev[0],
        b = z - prev[2];
      const start = (dx - x) * a + (dz - z) * b,
        end = (this.x - x) * a + (this.z - z) * b;
      if (start < 0 && end >= 0) {
        const t = -start / (end - start);
        if (
          Math.hypot(dx + (this.x - dx) * t - x, dy + (this.y - dy) * t - y, dz + (this.z - dz) * t - z) < 55
        ) {
          if (++this.gate === gates.length) this.result = 'Circuit complete';
        }
      }
    }
  }
}
