import {
  CircleGeometry,
  Color,
  DataTexture,
  DataUtils,
  Group,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from "three";
import { HALF, N, Terrain } from "./terrain";
import { POND } from "./layout";
import type { Assets } from "../assets";
import { PRESETS, type PresetName } from "../config";
import { Noise } from "../math";

function waterNormals(size = 256) {
  const no = new Noise(42);
  const height = new Float32Array(size * size);
  const TAU = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // tileable noise via 4D-like torus sampling
      const a = (x / size) * TAU;
      const b = (y / size) * TAU;
      height[y * size + x] =
        no.n(Math.cos(a) * 1.6 + Math.cos(b) * 0.7, Math.sin(a) * 1.6 + Math.sin(b) * 0.7) * 0.6 +
        no.n(Math.cos(b) * 3.5 + Math.sin(a) * 2.2 + 7, Math.sin(b) * 3.5 + Math.cos(a) * 2.2) * 0.35 +
        Math.sin(a * 3 + Math.sin(b * 2) * 1.5) * 0.12 +
        Math.sin(b * 5 + a * 2) * 0.08;
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = (i: number, j: number) => height[((j + size) % size) * size + ((i + size) % size)];
      const dx = (h(x + 1, y) - h(x - 1, y)) * 3.2;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 3.2;
      const n = new Vector3(-dx, -dy, 1).normalize();
      data.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
    }
  }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export class Water {
  group = new Group();
  material: ShaderMaterial;

  constructor(
    terrain: Terrain,
    private assets: Assets,
  ) {
    const V = N + 1;
    const hd = new Uint16Array(V * V);
    for (let i = 0; i < hd.length; i++) hd[i] = DataUtils.toHalfFloat(terrain.heights[i]);
    const heightTex = new DataTexture(hd, V, V, RedFormat, HalfFloatType);
    heightTex.magFilter = LinearFilter;
    heightTex.minFilter = LinearFilter;
    heightTex.needsUpdate = true;

    this.material = new ShaderMaterial({
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          time: { value: 0 },
          normalTex: { value: null },
          skyMap: { value: null },
          heightMap: { value: null },
          sunDir: { value: new Vector3() },
          sunColor: { value: new Color() },
          deep: { value: new Color() },
          shallow: { value: new Color() },
          skyIntensity: { value: 1 },
          light: { value: 1 },
        },
      ]),
      vertexShader: `varying vec3 vWorld;
#include <fog_pars_vertex>
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `uniform float time; uniform sampler2D normalTex; uniform sampler2D skyMap; uniform sampler2D heightMap;
uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 deep; uniform vec3 shallow; uniform float skyIntensity; uniform float light;
varying vec3 vWorld;
#include <fog_pars_fragment>
vec2 equi(vec3 d){ return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y,-1.0,1.0)) * 0.31830989 + 0.5); }
void main(){
  vec2 p = vWorld.xz;
  vec3 n1 = texture2D(normalTex, p / 31.0 + vec2(time * 0.011, time * 0.008)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(normalTex, p / 83.0 - vec2(time * 0.006, -time * 0.009)).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(normalTex, p / 9.0 + vec2(-time * 0.021, time * 0.017)).xyz * 2.0 - 1.0;
  float dist = distance(cameraPosition, vWorld);
  float detail = 1.0 / (1.0 + dist * 0.004);
  vec2 nx = n1.xy * 0.45 + n2.xy * 0.55 + n3.xy * 0.3 * detail;
  vec3 N = normalize(vec3(nx.x, 2.6, nx.y));
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.03;
  R = normalize(R);
  vec3 sky = texture2D(skyMap, equi(R)).rgb * skyIntensity;
  float size = ${(N + 1).toFixed(1)};
  vec2 huv = (p + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)} * ((size - 1.0) / size) + 0.5 / size;
  float h = texture2D(heightMap, clamp(huv, 0.0, 1.0)).r;
  if (p.x < ${(-HALF + 2).toFixed(1)}) h = -15.0;
  float depth = max(-h, 0.0);
  vec3 body = mix(shallow, deep, smoothstep(0.2, 8.0, depth)) * (0.55 + 0.45 * light);
  vec3 col = mix(body, sky, clamp(fres * 1.15, 0.0, 1.0));
  float spec = pow(max(dot(R, sunDir), 0.0), 380.0);
  col += sunColor * spec * 9.0;
  float wave = sin(depth * 7.0 - time * 2.0 + n2.x * 4.0) * 0.5 + 0.5;
  float fn = texture2D(normalTex, p / 6.0 + vec2(time * 0.03, 0.0)).x;
  float foam = smoothstep(1.3, 0.0, depth) * smoothstep(0.45, 0.8, fn + wave * 0.35) + smoothstep(0.22, 0.02, depth);
  foam = clamp(foam, 0.0, 1.0);
  col = mix(col, vec3(0.85, 0.9, 0.95) * (0.25 + light), foam * 0.85);
  float alpha = clamp(smoothstep(0.0, 2.2, depth) * 0.72 + 0.28 + foam * 0.5 + fres, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
}`,
      transparent: true,
      fog: true,
      depthWrite: false,
    });
    this.material.uniforms.normalTex.value = waterNormals();
    this.material.uniforms.heightMap.value = heightTex;

    const ocean = new Mesh(new PlaneGeometry(2400, 5200, 1, 1), this.material);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(-1760, 0, 0);
    const pond = new Mesh(new CircleGeometry(POND.r + 30, 40), this.material);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(POND.x, 0.02, POND.z);
    ocean.renderOrder = 2;
    pond.renderOrder = 2;
    this.group.add(ocean, pond);
  }

  apply(name: PresetName) {
    const p = PRESETS[name];
    const u = this.material.uniforms;
    u.skyMap.value = this.assets.sky[name];
    u.sunDir.value.copy(p.sunDir);
    u.sunColor.value.setHex(p.sunColor);
    u.deep.value.setHex(p.waterDeep);
    u.shallow.value.setHex(p.waterShallow);
    u.skyIntensity.value = p.skyIntensity;
    u.light.value = name === "night" ? 0.12 : 1;
  }

  update(t: number) {
    this.material.uniforms.time.value = t;
  }
}
