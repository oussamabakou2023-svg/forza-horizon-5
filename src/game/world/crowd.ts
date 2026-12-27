import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mulberry32 } from "../math";

export const crowdTime = { value: 0 };

/** region: 0 skin, 1 upper clothing, 2 lower clothing, 3 hair/dark accent */
function part(g: BufferGeometry, partId: number, region: number) {
  const n = g.getAttribute("position").count;
  g.setAttribute("part", new BufferAttribute(new Float32Array(n).fill(partId), 1));
  g.setAttribute("region", new BufferAttribute(new Float32Array(n).fill(region), 1));
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute("uv");
  return out;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
  const g = new BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
};
const sphere = (r: number, x: number, y: number, z: number, thetaLen = Math.PI, ws = 10, hs = 7) => {
  const g = new SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, thetaLen);
  g.translate(x, y, z);
  return g;
};
const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, seg = 9, flat = 1) => {
  const g = new CylinderGeometry(rt, rb, h, seg);
  if (flat !== 1) g.scale(1, 1, flat);
  g.translate(x, y, z);
  return g;
};

function arms(parts: BufferGeometry[], sleeve: number) {
  for (const [side, id] of [
    [1, 1],
    [-1, 2],
  ]) {
    parts.push(part(cyl(sleeve * 0.62, sleeve * 0.45, 0.56, 0.27 * side, 1.15, 0, 6), id, 1));
    parts.push(part(sphere(sleeve * 0.56, 0.27 * side, 1.42, 0, Math.PI, 6, 4), id, 1));
    parts.push(part(sphere(0.055, 0.27 * side, 0.83, 0, Math.PI, 6, 4), id, 0));
  }
}

function casualPerson() {
  const p: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    p.push(part(cyl(0.095, 0.065, 0.86, 0.1 * s, 0.45, 0, 7), 0, 2));
    p.push(part(box(0.12, 0.08, 0.24, 0.1 * s, 0.04, 0.04), 0, 3));
  }
  p.push(part(cyl(0.2, 0.17, 0.22, 0, 0.92, 0, 9, 0.62), 0, 2));
  p.push(part(cyl(0.23, 0.17, 0.46, 0, 1.24, 0, 9, 0.6), 0, 1));
  p.push(part(sphere(0.23, 0, 1.45, 0, Math.PI * 0.5, 9, 4).scale(1, 0.45, 0.6).translate(0, 0.8, 0), 0, 1));
  p.push(part(cyl(0.05, 0.055, 0.1, 0, 1.55, 0, 7), 0, 0));
  p.push(part(sphere(0.125, 0, 1.68, 0), 0, 0));
  p.push(part(sphere(0.137, 0, 1.705, -0.014, Math.PI * 0.52), 0, 3));
  arms(p, 0.12);
  return mergeGeometries(p)!;
}

function thobePerson() {
  const p: BufferGeometry[] = [];
  p.push(part(cyl(0.2, 0.27, 1.45, 0, 0.74, 0, 10, 0.68), 0, 1));
  p.push(part(sphere(0.13, 0, 1.65, 0.01), 0, 0));
  // headcloth and band
  p.push(part(sphere(0.155, 0, 1.69, -0.015, Math.PI * 0.55), 0, 2));
  p.push(part(box(0.3, 0.34, 0.06, 0, 1.54, -0.13), 0, 2));
  const agal = new TorusGeometry(0.135, 0.022, 4, 12);
  agal.rotateX(Math.PI / 2);
  agal.translate(0, 1.75, -0.015);
  p.push(part(agal, 0, 3));
  arms(p, 0.13);
  return mergeGeometries(p)!;
}

function abayaPerson() {
  const p: BufferGeometry[] = [];
  p.push(part(cyl(0.19, 0.29, 1.4, 0, 0.72, 0, 10, 0.68), 0, 1));
  const hood = new ConeGeometry(0.22, 0.42, 9);
  hood.translate(0, 1.66, -0.03);
  p.push(part(hood, 0, 2));
  p.push(part(sphere(0.12, 0, 1.63, 0.045), 0, 0));
  arms(p, 0.12);
  return mergeGeometries(p)!;
}

export interface CrowdSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export function buildCrowd(spots: CrowdSpot[], seed = 5) {
  const rnd = mulberry32(seed);
  const group = new Group();
  const kinds = [casualPerson(), thobePerson(), abayaPerson()];
  const lists: CrowdSpot[][] = [[], [], []];
  for (const s of spots) {
    const r = rnd();
    lists[r < 0.68 ? 0 : r < 0.86 ? 1 : 2].push(s);
  }
  const shirts = [0xe63946, 0x1d7874, 0xf4a261, 0x264653, 0xffffff, 0x3a86ff, 0x8338ec, 0xffbe0b, 0x111111, 0x2a9d8f, 0xd90429, 0xf1faee];
  const pants = [0x1b263b, 0x333333, 0x5c677d, 0x8d7b68, 0x0d1b2a, 0x6b4f3a];
  const skins = [0xf1c27d, 0xe0ac69, 0xc68642, 0xa0673f, 0xffdbac, 0x8d5524];
  const robes = [0xf5f3ee, 0xf0ece0, 0xffffff, 0xd9ccb0, 0x9fb1bc];
  const abayas = [0x101014, 0x1b1b2a, 0x2b1f33, 0x14302e];
  const c = new Color();

  kinds.forEach((geo, k) => {
    const list = lists[k];
    if (!list.length) return;
    const n = list.length;
    const iShirt = new Float32Array(n * 3);
    const iPants = new Float32Array(n * 3);
    const iSkin = new Float32Array(n * 3);
    const iHair = new Float32Array(n * 3);
    const phase = new Float32Array(n);
    const style = new Float32Array(n);
    const mat = new MeshLambertMaterial();
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = crowdTime;
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uTime;
attribute float part; attribute float region;
attribute vec3 iShirt; attribute vec3 iPants; attribute vec3 iSkin; attribute vec3 iHair;
attribute float phase; attribute float style;
varying vec3 vPerson;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vPerson = region < 0.5 ? iSkin : (region < 1.5 ? iShirt : (region < 2.5 ? iPants : iHair));
if (part > 0.5) {
  float side = part > 1.5 ? -1.0 : 1.0;
  vec3 pivot = vec3(0.29 * side, 1.42, 0.0);
  vec3 q = transformed - pivot;
  if (style < 0.5) {
    float za = side * (2.55 + sin(uTime * 8.0 + phase + side) * 0.4);
    q = mat3(cos(za), sin(za), 0.0, -sin(za), cos(za), 0.0, 0.0, 0.0, 1.0) * q;
  } else if (style < 1.5) {
    float xa = -(1.15 + abs(sin(uTime * 5.0 + phase)) * 0.25);
    q = mat3(1.0, 0.0, 0.0, 0.0, cos(xa), sin(xa), 0.0, -sin(xa), cos(xa)) * q;
    q.x -= side * abs(sin(uTime * 5.0 + phase)) * 0.12;
  } else {
    float xa = sin(uTime * 0.8 + phase) * 0.1;
    q = mat3(1.0, 0.0, 0.0, 0.0, cos(xa), sin(xa), 0.0, -sin(xa), cos(xa)) * q;
  }
  transformed = pivot + q;
}
transformed.y += style < 0.5 ? max(0.0, sin(uTime * 6.0 + phase)) * 0.14 : abs(sin(uTime * 1.6 + phase)) * 0.02;
transformed.x += sin(uTime * 1.2 + phase) * 0.03 * transformed.y;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPerson;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vPerson;");
    };
    const mesh = new InstancedMesh(geo, mat, n);
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    list.forEach((sp, i) => {
      q.setFromAxisAngle(up, sp.yaw + (rnd() - 0.5) * 0.4);
      const scale = 0.9 + rnd() * 0.18;
      mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(sp.x, sp.y, sp.z), q, new Vector3(scale, scale, scale)));
      const pick = (a: number[]) => a[Math.floor(rnd() * a.length)];
      const shirt = k === 0 ? pick(shirts) : k === 1 ? pick(robes) : pick(abayas);
      const low = k === 0 ? pick(pants) : k === 1 ? (rnd() < 0.5 ? 0xf4f4f4 : 0xb3242b) : shirt;
      c.setHex(shirt).toArray(iShirt, i * 3);
      c.setHex(low).toArray(iPants, i * 3);
      c.setHex(pick(skins)).toArray(iSkin, i * 3);
      c.setHex(k === 1 ? 0x141414 : rnd() < 0.8 ? 0x1a120c : 0x5a3a1a).toArray(iHair, i * 3);
      phase[i] = rnd() * 6.28;
      const r = rnd();
      style[i] = r < 0.45 ? 0 : r < 0.72 ? 1 : 2;
    });
    geo.setAttribute("iShirt", new InstancedBufferAttribute(iShirt, 3));
    geo.setAttribute("iPants", new InstancedBufferAttribute(iPants, 3));
    geo.setAttribute("iSkin", new InstancedBufferAttribute(iSkin, 3));
    geo.setAttribute("iHair", new InstancedBufferAttribute(iHair, 3));
    geo.setAttribute("phase", new InstancedBufferAttribute(phase, 1));
    geo.setAttribute("style", new InstancedBufferAttribute(style, 1));
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}
