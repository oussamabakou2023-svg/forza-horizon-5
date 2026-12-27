import { HalfFloatType, PerspectiveCamera, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import type { SkyPreset } from "../config";

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlur: { value: 0 },
    uTime: { value: 0 },
    uTint: { value: new Vector3(1, 1, 1) },
    uSat: { value: 1.1 },
    uCon: { value: 1.05 },
    uVignette: { value: 1 },
    uFlash: { value: 0 },
    uWater: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uBlur; uniform float uTime; uniform vec3 uTint; uniform float uSat; uniform float uCon; uniform float uVignette; uniform float uFlash;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec2 c = vec2(0.5, 0.47);
  vec2 d = vUv - c;
  float r = length(d * vec2(1.0, 0.9));
  float mask = smoothstep(0.16, 0.62, r);
  vec3 col;
  float blur = uBlur * mask;
  float ca = 0.0012 * (0.35 + uBlur * 2.5) * mask;
  if (blur > 0.002) {
    col = vec3(0.0);
    float j = hash(vUv + uTime);
    for (int i = 0; i < 10; i++) {
      float t = (float(i) + j) / 10.0;
      vec2 uv = vUv - d * blur * 0.09 * t;
      col.r += texture2D(tDiffuse, uv + d * ca).r;
      col.g += texture2D(tDiffuse, uv).g;
      col.b += texture2D(tDiffuse, uv - d * ca).b;
    }
    col /= 10.0;
  } else {
    col.r = texture2D(tDiffuse, vUv + d * ca).r;
    col.g = texture2D(tDiffuse, vUv).g;
    col.b = texture2D(tDiffuse, vUv - d * ca).b;
  }
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  col = (col - 0.5) * uCon + 0.5;
  col *= uTint;
  float vig = smoothstep(1.02, 0.28, length(d));
  col *= mix(1.0, mix(0.66, 1.0, vig), uVignette);
  col += (hash(vUv * 1000.0 + uTime) - 0.5) * 0.018;
  col = mix(col, vec3(1.0), uFlash);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
};

export type Quality = "low" | "medium" | "high" | "ultra";

export class PostFX {
  composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  final!: ShaderPass;
  private target: WebGLRenderTarget | null = null;
  quality: Quality = "high";
  private w = 1;
  private h = 1;
  private pr = 1;

  constructor(
    private renderer: WebGLRenderer,
    private scene: Scene,
    private camera: PerspectiveCamera,
  ) {
    this.build("high");
  }

  build(q: Quality) {
    this.quality = q;
    this.composer?.dispose();
    this.target?.dispose();
    const samples = q === "high" || q === "ultra" ? 4 : q === "medium" ? 2 : 0;
    this.target = new WebGLRenderTarget(this.w * this.pr, this.h * this.pr, { type: HalfFloatType, samples });
    this.composer = new EffectComposer(this.renderer, this.target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(this.w, this.h), 0.3, 0.5, 1.2);
    if (q !== "low") this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.composer.setPixelRatio(this.pr);
    this.composer.setSize(this.w, this.h);
  }

  setSize(w: number, h: number, pr: number) {
    this.w = w;
    this.h = h;
    this.pr = pr;
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
  }

  apply(p: SkyPreset) {
    this.bloom.strength = p.bloom.strength;
    this.bloom.radius = p.bloom.radius;
    this.bloom.threshold = p.bloom.threshold;
    const u = this.final.uniforms;
    u.uTint.value.set(...p.grade.tint);
    u.uSat.value = p.grade.saturation;
    u.uCon.value = p.grade.contrast;
  }

  render(dt: number) {
    this.final.uniforms.uTime.value = (this.final.uniforms.uTime.value + dt) % 100;
    this.composer.render(dt);
  }
}
