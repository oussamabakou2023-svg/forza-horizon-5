import {
  BackSide,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Assets } from "../assets";
import { PRESETS, type PresetName, type SkyPreset } from "../config";

export class SkySystem {
  dome: Mesh;
  sun = new DirectionalLight(0xffffff, 3);
  hemi = new HemisphereLight(0xffffff, 0x444444, 0.5);
  preset: SkyPreset = PRESETS.sunset;
  private envs = {} as Record<PresetName, Texture>;
  private mat: ShaderMaterial;
  private shadowSize = 2048;
  private extent = 65;

  constructor(
    renderer: WebGLRenderer,
    private scene: Scene,
    private assets: Assets,
  ) {
    const pmrem = new PMREMGenerator(renderer);
    for (const n of ["day", "sunset", "night"] as PresetName[]) {
      this.envs[n] = pmrem.fromEquirectangular(assets.hdr[n]).texture;
    }
    pmrem.dispose();

    this.mat = new ShaderMaterial({
      uniforms: {
        map: { value: assets.sky.sunset },
        intensity: { value: 1 },
        tint: { value: new Vector3(1, 1, 1) },
        horizon: { value: new Color() },
        band: { value: 0.06 },
      },
      vertexShader: `varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `uniform sampler2D map; uniform float intensity; uniform vec3 tint; uniform vec3 horizon; uniform float band; varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  vec3 c = texture2D(map, uv).rgb * intensity * tint;
  float h = smoothstep(-0.015, band, d.y);
  c = mix(horizon, c, h);
  gl_FragColor = vec4(c, 1.0);
}`,
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new Mesh(new SphereGeometry(100, 48, 24), this.mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -this.extent;
    sc.right = this.extent;
    sc.top = this.extent;
    sc.bottom = -this.extent;
    sc.near = 10;
    sc.far = 520;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.mapSize.set(this.shadowSize, this.shadowSize);
    scene.add(this.sun, this.sun.target, this.hemi);
  }

  setShadowQuality(size: number) {
    if (size === 0) {
      this.sun.castShadow = false;
      return;
    }
    this.sun.castShadow = true;
    if (size !== this.shadowSize) {
      this.shadowSize = size;
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  apply(name: PresetName) {
    const p = PRESETS[name];
    this.preset = p;
    this.mat.uniforms.map.value = this.assets.sky[name];
    this.mat.uniforms.intensity.value = p.skyIntensity;
    this.mat.uniforms.tint.value.set(...p.skyTint);
    this.mat.uniforms.horizon.value.setHex(p.fogColor);
    this.mat.uniforms.band.value = name === "night" ? 0.16 : 0.05;
    this.scene.environment = this.envs[name];
    this.scene.environmentIntensity = p.envIntensity;
    this.sun.color.setHex(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.scene.fog = new FogExp2(p.fogColor, p.fogDensity);
  }

  private tmpR = new Vector3();
  private tmpU = new Vector3();
  private tmpF = new Vector3();

  update(camPos: Vector3, focus: Vector3) {
    this.dome.position.copy(camPos);
    const dir = this.preset.sunDir;
    const r = this.tmpR.set(0, 1, 0).cross(dir).normalize();
    const u = this.tmpU.copy(dir).cross(r).normalize();
    const texel = (this.extent * 2) / this.shadowSize;
    const a = Math.round(focus.dot(r) / texel) * texel;
    const b = Math.round(focus.dot(u) / texel) * texel;
    const c = focus.dot(dir);
    const f = this.tmpF.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(dir, c);
    this.sun.target.position.copy(f);
    this.sun.position.copy(f).addScaledVector(dir, 220);
  }
}
