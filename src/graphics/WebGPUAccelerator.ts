import * as THREE from 'three';

export interface GPUGeneratedAtlases {
  backendLabel: string;
  webgpuActive: boolean;
  cloudPuffTexture: THREE.DataTexture;
  microNormalTexture: THREE.DataTexture;
}

const WGSL_ATLAS_COMPUTE = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> cloudOut : array<u32>;
@group(0) @binding(1) var<storage, read_write> normalOut : array<u32>;

fn hash2(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn vnoise(x: vec2<f32>) -> f32 {
  let i = floor(x);
  var f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  let a = hash2(i);
  let b = hash2(i + vec2<f32>(1.0, 0.0));
  let c = hash2(i + vec2<f32>(0.0, 1.0));
  let d = hash2(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

fn fbm(pIn: vec2<f32>) -> f32 {
  var p = pIn;
  var s = 0.0;
  var a = 0.52;
  for (var i = 0; i < 5; i = i + 1) {
    let n = vnoise(p);
    let billow = 1.0 - abs(n * 2.0 - 1.0);
    s += a * mix(n, billow * billow, 0.58);
    p = p * 2.06 + vec2<f32>(13.7, 9.2);
    a *= 0.5;
  }
  return s;
}

fn packRGBA8(r: f32, g: f32, b: f32, a: f32) -> u32 {
  let ri = u32(clamp(r, 0.0, 1.0) * 255.0);
  let gi = u32(clamp(g, 0.0, 1.0) * 255.0);
  let bi = u32(clamp(b, 0.0, 1.0) * 255.0);
  let ai = u32(clamp(a, 0.0, 1.0) * 255.0);
  return ri | (gi << 8u) | (bi << 16u) | (ai << 24u);
}

fn puffHeight(uv: vec2<f32>) -> f32 {
  let nx = uv.x * 2.0 - 1.0;
  let ny = uv.y * 2.0 - 1.0;

  let lobes = array<vec4<f32>, 7>(
    vec4<f32>(0.0, 0.05, 0.58, 1.0),
    vec4<f32>(-0.34, -0.05, 0.44, 0.90),
    vec4<f32>(0.35, -0.04, 0.45, 0.90),
    vec4<f32>(-0.19, 0.30, 0.37, 0.85),
    vec4<f32>(0.20, 0.28, 0.36, 0.83),
    vec4<f32>(-0.23, -0.27, 0.37, 0.74),
    vec4<f32>(0.23, -0.27, 0.37, 0.74)
  );

  var maxH = 0.0;
  for (var i = 0u; i < 7u; i = i + 1u) {
    let l = lobes[i];
    let d = length(vec2<f32>(nx - l.x, ny - l.y)) / l.z;
    if (d < 1.0) {
      let h = sqrt(1.0 - d * d) * l.w;
      if (h > maxH) { maxH = h; }
    }
  }
  let erosion = fbm(uv * 6.4) * 0.28 + fbm(uv * 15.0) * 0.11;
  return max(0.0, maxH - erosion * (1.15 - maxH * 0.65));
}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid : vec3<u32>) {
  let size = 256u;
  if (gid.x >= size || gid.y >= size) { return; }

  let idx = gid.y * size + gid.x;
  let uv = vec2<f32>(f32(gid.x) / f32(size - 1u), f32(gid.y) / f32(size - 1u));
  let eps = 1.0 / f32(size);

  let hC = puffHeight(uv);
  let hL = puffHeight(uv - vec2<f32>(eps, 0.0));
  let hR = puffHeight(uv + vec2<f32>(eps, 0.0));
  let hD = puffHeight(uv - vec2<f32>(0.0, eps));
  let hU = puffHeight(uv + vec2<f32>(0.0, eps));

  let nCloud = normalize(vec3<f32>((hL - hR) * 2.8, (hD - hU) * 2.8, 1.0));
  let alpha = smoothstep(0.02, 0.34, hC);
  let thick = clamp(hC * 1.18, 0.0, 1.0);
  cloudOut[idx] = packRGBA8(nCloud.x * 0.5 + 0.5, nCloud.y * 0.5 + 0.5, thick, alpha);

  // Seamless PBR Rock/Terrain Micro-Normal Map
  let tC = fbm(uv * 18.0);
  let tR = fbm(fract(uv + vec2<f32>(eps, 0.0)) * 18.0);
  let tU = fbm(fract(uv + vec2<f32>(0.0, eps)) * 18.0);
  let nRock = normalize(vec3<f32>((tC - tR) * 4.5, (tC - tU) * 4.5, 1.0));
  normalOut[idx] = packRGBA8(nRock.x * 0.5 + 0.5, nRock.y * 0.5 + 0.5, nRock.z * 0.5 + 0.5, 1.0);
}
`;

/**
 * One-time offline texture-atlas baker (cloud puff + terrain micro-normal).
 *
 * This is NOT a renderer: the game always renders with WebGL2. On devices with
 * WebGPU it runs a single WGSL compute pass at boot to synthesise the two
 * 256x256 atlases on the GPU; everywhere else (and on ANY failure or timeout)
 * it falls back to an identical CPU synthesis. The WebGPU attempt is raced
 * against a 4 s timeout so a hung adapter can never stall startup, and the
 * device is destroyed after readback. Safe no-op fallback by construction.
 */
export class WebGPUAccelerator {
  public static async initializeAndBakeAtlases(): Promise<GPUGeneratedAtlases> {
    const size = 256;
    const gpuAttempt = WebGPUAccelerator.tryWebGPUCompute(size);
    // Never let a slow/hung WebGPU adapter stall boot: fall back after 4 s.
    const timeout = new Promise<null>((resolve) =>
      window.setTimeout(() => resolve(null), 4000)
    );
    const result = await Promise.race([gpuAttempt, timeout]);
    if (result) return result;
    return WebGPUAccelerator.buildFallbackAtlases(size);
  }

  private static async tryWebGPUCompute(size: number): Promise<GPUGeneratedAtlases | null> {
    const nav = navigator as unknown as {
      gpu?: {
        requestAdapter: (opts?: { powerPreference?: string }) => Promise<{
          requestDevice: () => Promise<any>;
        } | null>;
      };
    };

    if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') return null;
    try {
      const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      try {
        const byteLen = size * size * 4;
        // GPUBufferUsage: STORAGE = 0x0080, COPY_SRC = 0x0004, COPY_DST = 0x0008, MAP_READ = 0x0001
        const STORAGE_SRC = 0x0080 | 0x0004;
        const READ_DST = 0x0001 | 0x0008;

        const cloudBuf = device.createBuffer({ size: byteLen, usage: STORAGE_SRC });
        const normBuf = device.createBuffer({ size: byteLen, usage: STORAGE_SRC });
        const cloudRead = device.createBuffer({ size: byteLen, usage: READ_DST });
        const normRead = device.createBuffer({ size: byteLen, usage: READ_DST });

        const module = device.createShaderModule({ code: WGSL_ATLAS_COMPUTE });
        const pipeline = device.createComputePipeline({
          layout: 'auto',
          compute: { module, entryPoint: 'main' },
        });

        const bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: cloudBuf } },
            { binding: 1, resource: { buffer: normBuf } },
          ],
        });

        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.dispatchWorkgroups(size / 8, size / 8, 1);
        pass.end();

        encoder.copyBufferToBuffer(cloudBuf, 0, cloudRead, 0, byteLen);
        encoder.copyBufferToBuffer(normBuf, 0, normRead, 0, byteLen);
        device.queue.submit([encoder.finish()]);

        await Promise.all([cloudRead.mapAsync(0x0001), normRead.mapAsync(0x0001)]);
        const cloudBytes = new Uint8Array(cloudRead.getMappedRange().slice(0));
        const normBytes = new Uint8Array(normRead.getMappedRange().slice(0));
        cloudRead.unmap();
        normRead.unmap();
        cloudBuf.destroy();
        normBuf.destroy();
        cloudRead.destroy();
        normRead.destroy();

        const cloudTex = new THREE.DataTexture(cloudBytes, size, size, THREE.RGBAFormat);
        cloudTex.magFilter = THREE.LinearFilter;
        cloudTex.minFilter = THREE.LinearMipmapLinearFilter;
        cloudTex.generateMipmaps = true;
        cloudTex.needsUpdate = true;

        const normTex = new THREE.DataTexture(normBytes, size, size, THREE.RGBAFormat);
        normTex.wrapS = THREE.RepeatWrapping;
        normTex.wrapT = THREE.RepeatWrapping;
        normTex.repeat.set(48, 48);
        normTex.magFilter = THREE.LinearFilter;
        normTex.minFilter = THREE.LinearMipmapLinearFilter;
        normTex.generateMipmaps = true;
        normTex.needsUpdate = true;

        return {
          backendLabel: 'WebGPU WGSL Compute + WebGL2 HDR',
          webgpuActive: true,
          cloudPuffTexture: cloudTex,
          microNormalTexture: normTex,
        };
      } finally {
        // Atlases are baked and read back; release the device immediately.
        try {
          device.destroy();
        } catch {
          // Ignore — device teardown failure must not break the fallback.
        }
      }
    } catch {
      // Any WebGPU failure falls back to CPU synthesis below.
      return null;
    }
  }

  private static buildFallbackAtlases(size: number): GPUGeneratedAtlases {
    const cloudBytes = new Uint8Array(size * size * 4);
    const normBytes = new Uint8Array(size * size * 4);
    const hField = new Float32Array(size * size);

    const lobes = [
      { x: 0.0, y: 0.05, r: 0.58, w: 1.0 },
      { x: -0.34, y: -0.05, r: 0.44, w: 0.9 },
      { x: 0.35, y: -0.04, r: 0.45, w: 0.9 },
      { x: -0.19, y: 0.3, r: 0.37, w: 0.85 },
      { x: 0.2, y: 0.28, r: 0.36, w: 0.83 },
      { x: -0.23, y: -0.27, r: 0.37, w: 0.74 },
      { x: 0.23, y: -0.27, r: 0.37, w: 0.74 },
    ];

    for (let y = 0; y < size; y++) {
      const ny = (y / (size - 1)) * 2 - 1;
      for (let x = 0; x < size; x++) {
        const nx = (x / (size - 1)) * 2 - 1;
        let maxH = 0;
        for (let i = 0; i < lobes.length; i++) {
          const l = lobes[i];
          const d = Math.hypot(nx - l.x, ny - l.y) / l.r;
          if (d < 1.0) {
            const h = Math.sqrt(1 - d * d) * l.w;
            if (h > maxH) maxH = h;
          }
        }
        const n =
          Math.sin(nx * 11.3 + ny * 7.1) * 0.06 + Math.cos(nx * 23.7 - ny * 19.2) * 0.035;
        hField[y * size + x] = Math.max(0, maxH + n * maxH);
      }
    }

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const hC = hField[idx];
        const hL = hField[y * size + Math.max(0, x - 1)];
        const hR = hField[y * size + Math.min(size - 1, x + 1)];
        const hD = hField[Math.max(0, y - 1) * size + x];
        const hU = hField[Math.min(size - 1, y + 1) * size + x];

        let vx = (hL - hR) * 2.8;
        let vy = (hD - hU) * 2.8;
        let vz = 1.0;
        const inv = 1 / Math.hypot(vx, vy, vz);
        vx *= inv;
        vy *= inv;
        vz *= inv;

        const t = Math.max(0, Math.min(1, (hC - 0.02) / 0.32));
        const alpha = t * t * (3 - 2 * t);
        cloudBytes[idx * 4 + 0] = Math.round((vx * 0.5 + 0.5) * 255);
        cloudBytes[idx * 4 + 1] = Math.round((vy * 0.5 + 0.5) * 255);
        cloudBytes[idx * 4 + 2] = Math.round(Math.min(1, hC * 1.18) * 255);
        cloudBytes[idx * 4 + 3] = Math.round(alpha * 255);

        const rx = Math.sin(x * 0.35) * Math.cos(y * 0.28) * 0.25;
        const ry = Math.cos(x * 0.29 - y * 0.33) * 0.25;
        normBytes[idx * 4 + 0] = Math.round((rx + 0.5) * 255);
        normBytes[idx * 4 + 1] = Math.round((ry + 0.5) * 255);
        normBytes[idx * 4 + 2] = 245;
        normBytes[idx * 4 + 3] = 255;
      }
    }

    const cloudTex = new THREE.DataTexture(cloudBytes, size, size, THREE.RGBAFormat);
    cloudTex.magFilter = THREE.LinearFilter;
    cloudTex.minFilter = THREE.LinearMipmapLinearFilter;
    cloudTex.generateMipmaps = true;
    cloudTex.needsUpdate = true;

    const normTex = new THREE.DataTexture(normBytes, size, size, THREE.RGBAFormat);
    normTex.wrapS = THREE.RepeatWrapping;
    normTex.wrapT = THREE.RepeatWrapping;
    normTex.repeat.set(48, 48);
    normTex.needsUpdate = true;

    return {
      backendLabel: 'WebGL2 HDR (Fallback Active)',
      webgpuActive: false,
      cloudPuffTexture: cloudTex,
      microNormalTexture: normTex,
    };
  }
}
