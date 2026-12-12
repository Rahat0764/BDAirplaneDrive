/// <reference types="@webgpu/types" />
// Bake once. Keep the flight loop free of GPU readbacks and cross-API synchronization.
const shader = `
@group(0) @binding(0) var<storage, read_write> heights: array<f32>;
@group(0) @binding(1) var<storage, read_write> pixels: array<u32>;
fn hash(p: vec2f) -> f32 {
  var v = fract(p.xyx * 0.1031);
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = smoothstep(vec2f(0), vec2f(1), fract(p));
  return mix(mix(hash(i), hash(i+vec2f(1,0)), f.x),
             mix(hash(i+vec2f(0,1)), hash(i+vec2f(1)), f.x), f.y);
}
fn point(id: vec3u) -> vec2f { return vec2f(id.xy) / 255.5 - 1.; }
@compute @workgroup_size(8,8)
fn sculpt(@builtin(global_invocation_id) id: vec3u) {
  let p = point(id);
  var lobes = array<vec4f,7>(
    vec4f(0,.06,.56,1), vec4f(-.34,-.06,.42,.88), vec4f(.36,-.04,.44,.9),
    vec4f(-.18,.3,.36,.84),vec4f(.2,.28,.34,.82),
    vec4f(-.22,-.28,.36,.72),vec4f(.22,-.28,.36,.72));
  var peak = 0.;
  var sum = 0.;
  for(var i=0; i<7; i++) {
    let l = lobes[i];
    let d = (p-l.xy)/l.z;
    let h2 = max(0.,1.-dot(d,d))*l.w*l.w;
    sum += h2;
    peak = max(peak,h2);
  }
  let detail = noise(p*3.)*.51 + noise(p*7.)*.28 + noise(p*15.)*.14 + noise(p*32.)*.07;
  let body = min(1.,sqrt(peak)*.72 + sqrt(sum)*.32);
  heights[id.y*512u+id.x] = clamp(body+(detail-.48)*.24,0.,1.) *
    smoothstep(-.72,-.25,p.y)*(1.-smoothstep(.74,.98,length(p)));
}
@compute @workgroup_size(8,8)
fn shade(@builtin(global_invocation_id) id: vec3u) {
  let k = id.y*512u+id.x;
  if (any(id.xy<vec2u(4)) || any(id.xy>=vec2u(508))) {
    pixels[k]=pack4x8unorm(vec4f(.5,.5,0,0));
    return;
  }
  let slope = vec2f(heights[k+4u]-heights[k-4u],heights[k+2048u]-heights[k-2048u]);
  let n = normalize(vec3f(point(id)*.52-slope*3.4,1.));
  pixels[k]=pack4x8unorm(vec4f(n.xy*.5+.5, heights[k], smoothstep(.08,.42,heights[k])));
}`;

async function bake(): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' });
  if (!adapter) return;
  const device = await adapter.requestDevice();
  try {
    const size = 512 * 512 * 4;
    const heights = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE });
    const pixels = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const read = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const module = device.createShaderModule({ code: shader });
    const encoder = device.createCommandEncoder();
    for (const entryPoint of ['sculpt', 'shade']) {
      const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } });
      const buffers = entryPoint === 'sculpt' ? [heights] : [heights, pixels];
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
      }));
      pass.dispatchWorkgroups(64, 64);
      pass.end();
    }
    encoder.copyBufferToBuffer(pixels, 0, read, 0, size);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const data = new Uint8Array(read.getMappedRange()).slice();
    read.unmap();
    return data;
  } finally {
    device.destroy();
  }
}

export function prepareCloudTexture(): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (new URLSearchParams(location.search).get('webgpu') === 'off') return Promise.resolve(undefined);
  return Promise.race([
    bake().catch(() => undefined),
    new Promise<undefined>(resolve => window.setTimeout(() => resolve(undefined), 1200)),
  ]);
}
