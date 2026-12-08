import * as THREE from 'three';
import { GraphicsConfig } from '../types';

/**
 * Lightweight, High-Performance Half-Float HDR Post-Processing Pipeline:
 * - Multisampled Half-Float Scene RenderTarget (MSAA on WebGL2 High/Ultra)
 * - Quarter-res Dual-Tap HDR Threshold + Kawase Blur Bloom (for blazing afterburners,
 *   lightning bolts, sun scatter, explosions & night PAPI runway lights without muddy glow!)
 * - Subtle Mach/G-force edge vignette & crisp Filmic composite
 * - Zero overhead direct render bypass when hdrBloom is disabled (Low / Ultra Low)
 */
export class PostFXPipeline {
  private enabled = true;
  private width = 1;
  private height = 1;
  private msaaSamples = 2;

  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private bloomRT1: THREE.WebGLRenderTarget | null = null;
  private bloomRT2: THREE.WebGLRenderTarget | null = null;

  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quadMesh: THREE.Mesh;

  private extractMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, quality: GraphicsConfig) {
    this.enabled = quality.hdrBloom;
    this.msaaSamples = quality.msaaSamples;

    this.extractMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.92 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision mediump float;
        uniform sampler2D tDiffuse;
        uniform float uThreshold;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float lum = max(c.r, max(c.g, c.b));
          float soft = clamp((lum - uThreshold + 0.22) / 0.44, 0.0, 1.0);
          float contrib = max(lum - uThreshold, 0.0) + soft * soft * 0.14;
          gl_FragColor = vec4(c * (contrib / max(lum, 0.0001)), 1.0);
        }
      `,
    });

    this.blurMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uTexelOffset: { value: new THREE.Vector2(0.002, 0.002) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision mediump float;
        uniform sampler2D tDiffuse;
        uniform vec2 uTexelOffset;
        varying vec2 vUv;
        void main() {
          vec3 s = texture2D(tDiffuse, vUv).rgb * 0.28;
          s += texture2D(tDiffuse, vUv + vec2(uTexelOffset.x, uTexelOffset.y)).rgb * 0.18;
          s += texture2D(tDiffuse, vUv + vec2(-uTexelOffset.x, uTexelOffset.y)).rgb * 0.18;
          s += texture2D(tDiffuse, vUv + vec2(uTexelOffset.x, -uTexelOffset.y)).rgb * 0.18;
          s += texture2D(tDiffuse, vUv + vec2(-uTexelOffset.x, -uTexelOffset.y)).rgb * 0.18;
          gl_FragColor = vec4(s, 1.0);
        }
      `,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uBloomStrength: { value: 0.34 },
        uGForceEffect: { value: 0.0 },
        uLightningFlash: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tScene;
        uniform sampler2D tBloom;
        uniform float uBloomStrength;
        uniform float uGForceEffect;
        uniform float uLightningFlash;
        varying vec2 vUv;

        void main() {
          vec3 col = texture2D(tScene, vUv).rgb;
          vec3 bloom = texture2D(tBloom, vUv).rgb;
          col += bloom * uBloomStrength;

          // Thunderstorm sky illumination flash
          col += vec3(0.75, 0.84, 1.0) * uLightningFlash * 0.35;

          // Subtle physical G-load peripheral tunnel darkening at >6G
          vec2 centered = vUv - 0.5;
          float r2 = dot(centered, centered);
          float vig = 1.0 - r2 * (0.14 + uGForceEffect * 0.58);
          col *= clamp(vig, 0.32, 1.0);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  public applyQuality(quality: GraphicsConfig, pixelWidth: number, pixelHeight: number): void {
    const needRebuild =
      this.enabled !== quality.hdrBloom ||
      this.msaaSamples !== quality.msaaSamples ||
      this.width !== pixelWidth ||
      this.height !== pixelHeight;

    this.enabled = quality.hdrBloom;
    this.msaaSamples = quality.msaaSamples;
    if (needRebuild) {
      this.resize(pixelWidth, pixelHeight);
    }
  }

  public resize(pixelWidth: number, pixelHeight: number): void {
    this.width = Math.max(2, Math.floor(pixelWidth));
    this.height = Math.max(2, Math.floor(pixelHeight));

    this.disposeTargets();
    if (!this.enabled) return;

    this.sceneRT = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: this.msaaSamples,
      depthBuffer: true,
      stencilBuffer: false,
    });

    const bw = Math.max(2, Math.floor(this.width * 0.28));
    const bh = Math.max(2, Math.floor(this.height * 0.28));
    const bloomOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.bloomRT1 = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
    this.bloomRT2 = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
  }

  private disposeTargets(): void {
    this.sceneRT?.dispose();
    this.bloomRT1?.dispose();
    this.bloomRT2?.dispose();
    this.sceneRT = null;
    this.bloomRT1 = null;
    this.bloomRT2 = null;
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    gForce: number,
    lightningFlash = 0
  ): void {
    if (!this.enabled || !this.sceneRT || !this.bloomRT1 || !this.bloomRT2) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    // 1. Render main 3D scene into multisampled HDR target (with toneMapping active so sRGB range + HDR peaks preserve cleanly)
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.render(scene, camera);

    const prevTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    // 2. Extract HDR bright highlights -> bloomRT1
    this.extractMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.quadMesh.material = this.extractMat;
    this.renderer.setRenderTarget(this.bloomRT1);
    this.renderer.render(this.quadScene, this.quadCam);

    // 3. Dual Kawase blur pass 1 -> bloomRT2, pass 2 -> bloomRT1
    const tx = 1.6 / this.bloomRT1.width;
    const ty = 1.6 / this.bloomRT1.height;
    this.blurMat.uniforms.tDiffuse.value = this.bloomRT1.texture;
    this.blurMat.uniforms.uTexelOffset.value.set(tx, ty);
    this.quadMesh.material = this.blurMat;
    this.renderer.setRenderTarget(this.bloomRT2);
    this.renderer.render(this.quadScene, this.quadCam);

    this.blurMat.uniforms.tDiffuse.value = this.bloomRT2.texture;
    this.blurMat.uniforms.uTexelOffset.value.set(tx * 2.1, ty * 2.1);
    this.renderer.setRenderTarget(this.bloomRT1);
    this.renderer.render(this.quadScene, this.quadCam);

    // 4. Final composite to screen
    const gExcess = Math.max(0, (Math.abs(gForce) - 5.2) / 4.5);
    this.compositeMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compositeMat.uniforms.tBloom.value = this.bloomRT1.texture;
    this.compositeMat.uniforms.uGForceEffect.value = Math.min(1, gExcess);
    this.compositeMat.uniforms.uLightningFlash.value = lightningFlash;
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCam);

    this.renderer.toneMapping = prevTone;
  }
}
