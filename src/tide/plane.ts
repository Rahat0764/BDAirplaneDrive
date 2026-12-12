import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Flight } from './flight';

export const paint = (color: number) =>
  new T.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.14 });
export function part(parent: T.Object3D, geo: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export function batch(parent: T.Group) {
  const sets = new Map<T.Material, T.BufferGeometry[]>();
  for (const m of [...parent.children]) {
    if (!(m instanceof T.Mesh)) continue;
    m.updateMatrix();
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(m.matrix);
    if (!sets.has(m.material)) sets.set(m.material, []);
    sets.get(m.material)!.push(g);
    parent.remove(m);
  }
  sets.forEach((gs, mat) => part(parent, mergeGeometries(gs), mat));
}
// Cross sections go from the spinner to the tail. The same loft builds the canopy.
function loft(p: number[][], lo = 0, hi = 2 * Math.PI, extra = 0) {
  const vertices: number[] = [],
    indices: number[] = [];
  const N = 32;
  p.forEach(([z, w, h, c], i) => {
    for (let k = 0; k <= N; k++) {
      const a = lo + ((hi - lo) * k) / N,
        j = i * (N + 1) + k;
      vertices.push((w + extra) * Math.cos(a), c + (h + extra) * Math.sin(a), z);
      if (i && k) indices.push(j - N - 2, j - N - 1, j, j - N - 2, j, j - 1);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
export function plane() {
  const root = new T.Group(),
    hull = new T.Group(),
    prop = new T.Group();
  root.add(hull, prop);
  const red = paint(0xef4423),
    ivory = paint(0xfff7e2),
    ink = paint(0x122239),
    brass = paint(0xf5ae38),
    rubber = paint(0x202430);
  const glass = paint(0x174463);
  glass.roughness = 0.15;
  glass.metalness = 0.46;
  const profile = [
    [-3, 0.39, 0.4, 0.02],
    [-2.72, 0.56, 0.54, 0],
    [-1.65, 0.6, 0.6, 0],
    [-0.48, 0.61, 0.66, 0.06],
    [0.53, 0.58, 0.63, 0.09],
    [1.63, 0.43, 0.48, 0.12],
    [3.68, 0.15, 0.22, 0.19],
    [4.13, 0.04, 0.08, 0.21],
  ];
  part(hull, loft(profile), ivory);
  for (const side of [0, Math.PI]) {
    part(hull, loft(profile, side - 0.29, side + 0.29, 0.006), red);
    part(hull, loft(profile, side + 0.34, side + 0.4, 0.008), ink);
  }
  part(hull, loft(profile.slice(0, 2), 0, 6.284, 0.012), red);
  part(
    hull,
    loft([
      [-1.38, 0.41, 0.02, 0.54],
      [-0.85, 0.49, 0.43, 0.59],
      [-0.42, 0.5, 0.56, 0.63],
      [0.55, 0.46, 0.51, 0.61],
      [1.34, 0.3, 0.16, 0.55],
      [1.63, 0.15, 0.02, 0.5],
    ]),
    glass,
  );
  for (const [z, r] of [
    [-0.82, 0.48],
    [0.48, 0.49],
  ]) {
    const hoop = part(hull, new T.TorusGeometry(r, 0.035, 6, 28, Math.PI), ivory, 0, 0.61, z);
    hoop.scale.y = 1.1;
  }
  const box = (w: number, h: number, d: number, m: T.Material, x: number, y: number, z: number) =>
    part(hull, new T.BoxGeometry(w, h, d), m, x, y, z);
  const surfaces: T.Mesh[] = [];
  for (const s of [-1, 1]) {
    const spans = [0.36, 3.75, 3.96, 4.15, 4.78, 5.05, 5.32];
    for (let i = 1; i < spans.length; i++) {
      const shape = new T.Shape();
      for (let k = 0; k <= 48; k++) {
        const angle = (k * Math.PI) / 24;
        const f = (1 - Math.cos(angle)) / 2;
        const h = Math.sin(angle) * (0.145 - 0.102 * f) + 0.055 * Math.sin(f * Math.PI);
        if (!k) shape.moveTo(0, h);
        else shape.lineTo(f, h);
      }
      const g = new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
      const pos = g.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const r = spans[i - 1] + (spans[i] - spans[i - 1]) * pos.getZ(j);
        const taper = 1 - 0.082 * r;
        pos.setXYZ(
          j,
          s * r,
          -0.25 + r * 0.067 + pos.getY(j) * taper,
          -1.29 + 0.154 * r + pos.getX(j) * 1.84 * taper,
        );
      }
      if (s === 1) {
        for (let j = 0; j < pos.count; j += 3) {
          const tmp = new T.Vector3().fromBufferAttribute(pos, j);
          pos.setXYZ(j, pos.getX(j + 1), pos.getY(j + 1), pos.getZ(j + 1));
          pos.setXYZ(j + 1, tmp.x, tmp.y, tmp.z);
        }
      }
      g.computeVertexNormals();
      part(hull, g, [ivory, ink, ivory, red, ivory, red][i - 1]);
    }
    const tab = part(
      root,
      new T.BoxGeometry(2.09, 0.045, 0.23).translate(0, 0, 0.115),
      red,
      s * 3.83,
      0.01,
      0.55,
    );
    tab.rotation.z = s * 0.067;
    surfaces.push(tab);
    const tip = box(0.065, 0.52, 0.58, red, s * 5.32, 0.3, 0.21);
    tip.rotation.z = -s * 0.32;
    part(
      hull,
      new T.SphereGeometry(0.067, 10, 6),
      new T.MeshBasicMaterial({ color: s > 0 ? 0x29ffae : 0xff2727 }),
      s * 5.39,
      0.54,
      0.06,
    );
    const stab = box(1.68, 0.092, 0.75, ivory, s * 0.9, 0.24, 3.26);
    stab.rotation.y = -s * 0.14;
    box(0.19, 0.1, 0.72, red, s * 1.65, 0.24, 3.37);
    box(0.065, 0.69, 0.11, ink, s * 0.88, -0.57, -0.78).rotation.z = s * 0.42;
    part(hull, new T.CylinderGeometry(0.225, 0.225, 0.16, 24), rubber, s, -0.895, -0.78).rotation.z =
      Math.PI / 2;
    part(hull, new T.CylinderGeometry(0.11, 0.11, 0.169, 16), brass, s, -0.895, -0.78).rotation.z =
      Math.PI / 2;
    for (let j = 0; j < 5; j++)
      box(0.045, 0.2, 0.065, ink, s * 0.58, 0.014, -2.31 + j * 0.114).rotation.x = -0.2;
  }
  const fin = new T.Shape();
  fin.moveTo(2.15, 0.29);
  fin.lineTo(3.3, 1.72);
  fin.lineTo(3.86, 1.69);
  fin.lineTo(4.04, 0.24);
  const tail = part(hull, new T.ExtrudeGeometry(fin, { depth: 0.1, bevelEnabled: false }), red, 0.05, 0, 0);
  tail.rotation.y = -Math.PI / 2;
  box(0.12, 0.12, 0.64, ivory, 0, 1.41, 3.55);
  box(0.13, 0.08, 0.82, ink, 0, 1.2, 3.47);
  const elevator = part(
    root,
    new T.BoxGeometry(3.22, 0.065, 0.25).translate(0, 0, 0.125),
    red,
    0,
    0.24,
    3.68,
  );
  box(0.09, 0.61, 0.11, ink, 0, -0.68, -2.36);
  part(hull, new T.CylinderGeometry(0.17, 0.17, 0.12, 16), rubber, 0, -0.95, -2.36).rotation.z = Math.PI / 2;
  prop.position.z = -3.08;
  part(prop, new T.ConeGeometry(0.35, 0.55, 32), red, 0, 0, -0.18).rotation.x = -Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const blade = part(prop, new T.BoxGeometry(0.13, 0.91, 0.045).translate(0, 0.56, 0), ink);
    blade.rotation.z = (i * 2 * Math.PI) / 3;
    part(prop, new T.BoxGeometry(0.13, 0.11, 0.049).translate(0, 0.94, 0), brass).rotation.z =
      blade.rotation.z;
  }
  batch(hull);
  batch(prop);
  const disc = part(
    prop,
    new T.CircleGeometry(1.02, 48),
    new T.MeshBasicMaterial({ color: 0x26324a, transparent: true, opacity: 0.13, side: T.DoubleSide }),
  );
  return {
    root,
    red,
    update(f: Flight, dt: number) {
      root.position.set(f.x, f.y, f.z);
      root.rotation.set(f.pitch, -f.heading, -f.bank, 'YXZ');
      prop.rotation.z += dt * (7 + 104 * f.rpm);
      disc.visible = f.rpm > 0.16;
      surfaces[0].rotation.x = f.rollRate * 0.24;
      surfaces[1].rotation.x = -f.rollRate * 0.24;
      elevator.rotation.x = -f.pitchRate * 0.57;
    },
  };
}
