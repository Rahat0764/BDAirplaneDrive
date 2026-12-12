import puff0 from './puff0';
import puff1 from './puff1';
import puff2 from './puff2';
import moon from './moon';
import * as T from 'three';
import { noise2D, hash2 } from '../utils/noise';
import { clamp, gates } from './flight';
import { batch, paint, part } from './plane';
const islands = [
  [-1230, -740, 943, 1580, 920],
  [3020, -250, 1030, 1850, 810],
  [860, 50, 415, 492, 355],
  [-1330, 2000, 848, 980, 365],
  [2440, 2430, 1000, 650, 508],
  [-1480, -3440, 1400, 1940, 1340],
  [1550, -3700, 1200, 1760, 1100],
  [-560, -6470, 2550, 1330, 1630],
  [2830, -3330, 1650, 1330, 947],
  [-4240, 470, 1600, 3300, 1380],
  [540, 5200, 3450, 980, 1240],
];
export function land(x: number, z: number) {
  const airport = Math.hypot(x / 232, (z - 1750) / 965);
  let y = Math.min(4, (1 - airport) * 22);
  if (z < -1010 && z > -7490 && Math.abs(x) < 2400) {
    const valley = 1 - (x / 2400) ** 2 - ((z + 4250) / 3240) ** 2;
    y = Math.max(
      y,
      valley * (140 + noise2D(x * 0.002, z * 0.002) * 76 + noise2D(x * 0.007, z * 0.007) * 23) - 7,
    );
  }
  for (const [a, b, w, d, h] of islands) {
    const r = ((x - a) / w) ** 2 + ((z - b) / d) ** 2;
    if (r > 1.45) continue;
    const v =
      noise2D(x * 0.003, z * 0.003) +
      0.41 * noise2D(x * 0.009, z * 0.009) +
      0.135 * noise2D(x * 0.027, z * 0.027);
    const slope = 1 - Math.sqrt(r) + 0.13 * v;
    y = Math.max(y, h * Math.max(0, slope) ** 1.45 * (0.81 + v * 0.23) + slope * 22 - 4);
  }
  return y;
}
export function world(scene: T.Scene) {
  const sun = new T.DirectionalLight(0xffeccb, 2.38);
  sun.position.set(-0.65, 0.59, -0.45);
  sun.castShadow = true;
  const cam = sun.shadow.camera;
  Object.assign(cam, { left: -56, right: 56, top: 56, bottom: -56, near: 2, far: 680 });
  cam.updateProjectionMatrix();
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.00016;
  scene.add(sun.target, sun, new T.HemisphereLight(0xd6eeff, 0xffd6b0, 1.53));
  const haze = 0xc5e4ef;
  scene.fog = new T.FogExp2(haze, 0.000193);
  scene.background = new T.Color(haze);
  const sky = part(
    scene,
    new T.SphereGeometry(12500, 40, 26),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 dir;void main(){
 vec3 d=normalize(dir); float s=max(0.,dot(d,normalize(vec3(-.65,.59,-.45))));
 vec3 c=mix(vec3(.6,.82,.92),vec3(.009,.065,.19),pow(max(d.y,0.),.17));
 c+=vec3(1.,.77,.45)*(.45*pow(s,12.)+1.8*pow(s,350.)+4.*smoothstep(.9995,.9998,s));
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 }`,
    }),
  );
  const water = part(
    scene,
    new T.PlaneGeometry(23000, 23000).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 p;uniform float time;
 void main(){
 vec3 eye=cameraPosition-p;float dist=length(eye);eye=normalize(eye);
 vec2 u=p.xz;float t=time;
 u+=vec2(2.6*sin(u.y*.04),3.9*cos(u.x*.052));float a=sin(u.x*.11+u.y*.23+t)+.56*sin(u.x*.36-u.y*.18+t*1.7);
 float b=sin(u.x*.45+u.y*.58-t*1.4+a)+.42*sin(u.y*1.3+t+a);
 vec3 n=normalize(vec3(.07*a,1.+dist*.002,.085*b));
 float fres=pow(1.-clamp(dot(n,eye),0.,1.),3.);
 float sun=max(0.,dot(reflect(-eye,n),normalize(vec3(-.65,.59,-.45))));
 float shelf=(1.-smoothstep(250.,960.,length((u-vec2(0.,1750.))*vec2(1.5,.57))));
 a*=1.-smoothstep(300.,1400.,dist);b*=1.-smoothstep(300.,1400.,dist);vec3 c=mix(vec3(.008,.174,.277),vec3(.024,.53,.47),shelf);
 c=mix(c,vec3(.35,.65,.87),fres*.79)+.009*(a+b)+vec3(1.,.88,.64)*pow(sun,190.)*2.;
 gl_FragColor=vec4(mix(c,vec3(.56,.78,.86),1.-exp(-dist*dist*.00000006)),1.);
 #include <colorspace_fragment>
 }`,
    }),
  );
  const grain = document.createElement('canvas');
  grain.width = grain.height = 512;
  const ctx = grain.getContext('2d')!;
  const pixels = ctx.createImageData(512, 512);
  for (let i = 0; i < 512 ** 2; i++) {
    const x = i % 512,
      y = i >> 9;
    const k =
      198 + hash2(i, 331) * 48 + noise2D(x * 0.034, y * 0.034) * 36 + noise2D(x * 0.12, y * 0.12) * 23;
    pixels.data.set([k, k, k, 255], 4 * i);
  }
  ctx.putImageData(pixels, 0, 0);
  const groundMap = new T.CanvasTexture(grain);
  groundMap.wrapS = groundMap.wrapT = T.RepeatWrapping;
  groundMap.repeat.set(12, 12);
  const quilt = document.createElement('canvas');
  quilt.width = quilt.height = 1024;
  const farm = quilt.getContext('2d')!;
  farm.fillStyle = '#53612f';
  farm.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 22; i++) {
    let start = 0;
    for (let j = 0; start < 1024; j++) {
      const h = 18 + hash2(i + 53, j) * 68;
      farm.fillStyle = ['#8e9c58', '#cebc74', '#667b40', '#b3a770', '#acb467', '#61773a', '#d7c18a'][
        Math.floor(hash2(i, j) * 6.999)
      ];
      farm.fillRect(i * 46.55, start, 45.4, h - 1.5);
      for (let k = 0; k < 14; k++) {
        farm.fillStyle = '#3c401827';
        farm.fillRect(i * 46.55 + k * 3.2, start, 0.8, h);
      }
      start += h;
    }
  }
  const fieldMap = new T.CanvasTexture(quilt);
  fieldMap.colorSpace = T.SRGBColorSpace;
  fieldMap.anisotropy = 4;
  fieldMap.wrapS = fieldMap.wrapT = T.RepeatWrapping;
  const farmland = new T.MeshStandardMaterial({ map: fieldMap, vertexColors: true });
  const rock = new T.MeshStandardMaterial({
    vertexColors: true,
    flatShading: false,
    roughness: 0.98,
    map: groundMap,
  });
  // Shared tile edges avoid overlapping mountain meshes in the inland valley.
  for (let tx = -6; tx < 5; tx++)
    for (let tz = -8; tz < 7; tz++) {
      const a = tx * 1000 + 500,
        b = tz * 1000 + 500;
      const inland = tz < -1 && Math.abs(a) < 1000;
      const segments = Math.abs(a) < 2100 && b < 2600 ? 64 : 24;
      const g = new T.PlaneGeometry(1000, 1000, segments, segments).rotateX(-Math.PI / 2);
      let above = false;
      const pos = g.attributes.position,
        colors = [];
      for (let i = 0; i < pos.count; i++) {
        const x = a + pos.getX(i),
          z = b + pos.getZ(i),
          y = land(x, z);
        pos.setY(i, Math.max(-18, y));
        if (y >= 0) above = true;
        if (inland)
          g.attributes.uv.setXY(
            i,
            (x + 0.19 * z + 26 * Math.sin(z * 0.004)) / 1800,
            (z - 0.19 * x + 12 * Math.sin(x * 0.008)) / 1800,
          );
        const c = new T.Color(
          y < 3
            ? 0xe9ce94
            : y > 805
              ? 0xf1f4f6
              : y > 428
                ? 0x728084
                : y > 220
                  ? 0x356554
                  : y > 76
                    ? 0x418354
                    : 0x7aaa52,
        );
        if (inland) c.set(y > 220 ? 0x779888 : 0xf5ffe1);
        const shadow = clamp(0.72 + noise2D(x * 0.0016, z * 0.0016) * 0.92, 0.39, 1);
        c.multiplyScalar(shadow * (0.91 + noise2D(x * 0.014, z * 0.014) * 0.26 + hash2(i, a) * 0.14));
        colors.push(c.r, c.g, c.b);
      }
      if (!above) {
        g.dispose();
        continue;
      }
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      g.computeVertexNormals();
      part(scene, g, inland ? farmland : rock, a, 0, b).receiveShadow = true;
    }
  const airport = new T.Group();
  scene.add(airport);
  const white = paint(0xfff9df),
    navy = paint(0x293e51),
    rust = paint(0xc35131);
  const box = (w: number, h: number, d: number, m: T.Material, x: number, y: number, z: number) =>
    part(airport, new T.BoxGeometry(w, h, d), m, x, y, z);
  box(34, 0.12, 1320, paint(0x434b52), 0, 4, 1750);
  for (const s of [-1, 1]) {
    box(0.33, 0.024, 1316, white, s * 15, 4.08, 1750);
    for (let j = 0; j < 6; j++)
      for (const z of [1120, 2380]) box(1, 0.03, 29, white, s * (2 + j * 2), 4.08, z);
    for (const z of [1340, 2160]) box(4, 0.026, 42, white, s * 9, 4.08, z);
  }
  for (let i = -19; i <= 19; i++) box(0.48, 0.03, 15, white, 0, 4.08, 1750 + i * 32);
  box(82, 0.1, 460, navy, 58, 4, 1730);
  for (let i = 0; i < 5; i++) {
    box(39, 12, 34, white, 86, 10, 1600 + i * 48);
    box(40, 1, 35, rust, 86, 16, 1600 + i * 48);
    box(0.5, 10, 30, navy, 66.5, 9, 1600 + i * 48);
  }
  box(9, 28, 9, white, 63, 18, 1900);
  box(16, 6, 16, navy, 63, 34, 1900);
  box(18, 1, 18, rust, 63, 37, 1900);
  for (let i = 0; i < 7; i++)
    part(
      airport,
      new T.CylinderGeometry(5 - i * 0.36, 5.36 - i * 0.36, 5, 16),
      i % 2 ? white : rust,
      -60,
      6.5 + 5 * i,
      1240,
    );
  box(6, 5, 6, brassLight(), -60, 41, 1240);
  batch(airport);
  airport.children.forEach((m) => {
    m.castShadow = m.receiveShadow = true;
  });
  function brassLight() {
    return new T.MeshBasicMaterial({ color: 0xffcf6d });
  }
  const pine = new T.Group(),
    leaves = paint(0xffffff);
  for (let i = 0; i < 3; i++)
    part(pine, new T.ConeGeometry(0.84 - 0.18 * i, 0.64, 5), leaves, 0, -0.18 + 0.22 * i, 0);
  batch(pine);
  const pineMesh = (pine.children[0] as T.Mesh).geometry;
  const woods = new Map<string, Array<number[]>>();
  const treeMat = new T.MeshStandardMaterial({ flatShading: true });
  const o = new T.Object3D();
  let count = 0;
  for (let i = 0; i < 72000 && count < 25700; i++) {
    const x = hash2(i, 32) * 6100 - 3000,
      z = hash2(i, 52) * 8900 - 6100,
      y = land(x, z);
    if (y < 9 || y > 735 || (z < -1000 && Math.abs(x) < 1000 && noise2D(x * 0.005, z * 0.005) < 0.135))
      continue;
    const r = 5 + hash2(i, 75) * 9;
    const key = Math.floor(x / 500) + ',' + Math.floor(z / 500);
    if (!woods.has(key)) woods.set(key, []);
    woods.get(key)!.push([x, y, r, z, hash2(i, 21), hash2(i, 55)]);
    count++;
  }
  const farPine = new T.ConeGeometry(0.8, 1.27, 4, 1, true);
  // Fill the shoulders of the valley, leaving field centers open.
  for (let i = 0; i < 24600; i++) {
    const z = -1300 - hash2(i, 101) * 4600;
    const x = (i % 2 === 0 ? -1 : 1) * (410 + hash2(i, 102) * 920);
    const y = land(x, z);
    if (y < 15 || y > 612 || noise2D(x * 0.004, z * 0.004) < 0.065) continue;
    const key = Math.floor(x / 500) + ',' + Math.floor(z / 500);
    if (!woods.has(key)) woods.set(key, []);
    woods.get(key)!.push([x, y, 7 + hash2(i, 103) * 8, z, hash2(i, 125), hash2(i, 92)]);
  }
  const groves: T.InstancedMesh[] = [];
  for (const trees of woods.values()) {
    const tree = new T.InstancedMesh(pineMesh, treeMat, trees.length);
    trees.forEach(([x, y, r, z, h, l], i) => {
      o.position.set(x, y + r * 0.57, z);
      o.scale.set(r * 0.86, r * 2.42, r * 0.86);
      o.updateMatrix();
      tree.setMatrixAt(i, o.matrix);
      tree.setColorAt(i, new T.Color().setHSL(0.36 + h * 0.062, 0.41, 0.105 + l * 0.108));
    });
    tree.computeBoundingSphere();
    groves.push(tree);
    scene.add(tree);
  }
  const fields = new T.Group();
  const crops = [0x8d9844, 0xb6b15b, 0x567738, 0x899339, 0x677d41].map(paint);
  for (let i = -4; i <= 4; i++)
    for (let j = -10; j <= 10; j++) {
      if (Math.abs(i) < 1 || (i > 0 && Math.abs(j) < 4)) continue;
      const x = i * 29,
        z = 1750 + j * 54;
      if (Math.hypot((Math.abs(x) + 15) / 232, (Math.abs(z - 1750) + 28) / 965) > 0.78) continue;
      part(
        fields,
        new T.PlaneGeometry(28, 52).rotateX(-Math.PI / 2),
        crops[Math.floor(hash2(i, j) * 4.99)],
        x,
        4.08,
        z,
      );
    }
  batch(fields);
  scene.add(fields);
  const loader = new T.TextureLoader();
  const mats = [puff0, puff1, puff2, moon].map((url) => {
    const map = loader.load(url);
    map.colorSpace = T.SRGBColorSpace;
    return new T.SpriteMaterial({ map, transparent: true, depthWrite: false, alphaTest: 0.015 });
  });
  const lunar = new T.Sprite(mats[3]);
  lunar.scale.setScalar(902);
  lunar.material.fog = false;
  lunar.renderOrder = -2;
  scene.add(lunar);
  const clouds = new T.Group();
  scene.add(clouds);
  for (let i = 0; i < 132; i++) {
    const near = i < 34 || i >= 106,
      angle = i * 2.4;
    const c = new T.Sprite(mats[i % 3].clone()),
      r = near ? 460 + hash2(i, 8) * 720 : 850 + hash2(i, 9) * 1320;
    c.position.set(
      near ? (i % 2 ? -1 : 1) * (580 + hash2(i, 4) * 820) : 4300 * Math.cos(angle),
      near ? 360 + hash2(i, 14) * 420 : 630 + hash2(i, 41) * 520,
      i >= 106 ? -2490 - (i - 106) * 167 : near ? 1800 - i * 175 : 4200 * Math.sin(angle),
    );
    if (c.position.z < 0 && Math.abs(c.position.x + c.position.z * 0.17) < r * 0.62)
      c.position.x += Math.sign(c.position.x) * r * 0.66;
    if (i >= 106) {
      c.position.y = 540 + hash2(i, 9) * 310;
      c.position.x = (i % 2 ? -1 : 1) * (480 + hash2(i, 25) * 610);
    }
    c.scale.set(r * (i % 3 ? 1 : 1.55), r, 1);
    clouds.add(c);
  }
  let lastDetail = '';
  const mist = new T.FogExp2(0xc5e4ef, 0.000193);
  scene.fog = mist;
  const rings = gates.map(([x, y, z], i) => {
    const prev = gates[i - 1] || [0, 205, 1060];
    const ring = part(
      scene,
      new T.TorusGeometry(55, 2.2, 6, 64),
      new T.MeshBasicMaterial({ color: 0xffbe47 }),
      x,
      y,
      z,
    );
    ring.rotation.y = Math.atan2(x - prev[0], z - prev[2]);
    return ring;
  });
  return (t: number, camera: T.Camera, gate: number, focus: T.Vector3, detail: string, shadow: number) => {
    if (lastDetail !== detail) {
      lastDetail = detail;
      clouds.children.forEach((c, i) => (c.visible = detail === 'High' || i < 22 || i % 2 === 0));
    }
    for (const grove of groves) {
      const dist = grove.boundingSphere!.center.distanceTo(focus);
      const near = detail === 'High' ? 1450 : 800;
      grove.visible = dist < near * 2.45;
      grove.geometry = dist < near ? pineMesh : farPine;
      grove.count = Math.ceil(grove.instanceMatrix.count * (dist < near ? 1 : 0.46));
      grove.castShadow = dist < 420 && shadow >= 2048;
    }
    if (shadow && sun.shadow.mapSize.width !== shadow) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.setScalar(shadow);
    }
    sun.castShadow = shadow > 0;
    sun.target.position.copy(focus);
    sun.position.set(-195, 177, -135).add(focus);
    lunar.position.set(790, 1480, -8900).add(camera.position);

    sky.position.copy(camera.position);
    water.material instanceof T.ShaderMaterial && (water.material.uniforms.time.value = t);
    let fog = 0;
    clouds.position.x = Math.sin(t * 0.012) * 380;
    for (const sprite of clouds.children as T.Sprite[]) {
      if (!sprite.visible) continue;
      const distance = Math.hypot(
        camera.position.x - sprite.position.x - clouds.position.x,
        camera.position.y - sprite.position.y,
        camera.position.z - sprite.position.z,
      );
      fog = Math.max(fog, clamp(1 - distance / (sprite.scale.y * 0.32), 0, 1));
      sprite.material.opacity = clamp((distance / sprite.scale.y - 0.13) * 2, 0, 1);
    }
    mist.density = 0.000193 + 0.013 * fog;

    rings.forEach((r, i) => {
      r.visible = gate >= 0 && i >= gate && i < gate + 3;
      (r.material as T.MeshBasicMaterial).color.set(i === gate ? 0xffb22e : 0xcafdfb);
    });
    return fog;
  };
}
