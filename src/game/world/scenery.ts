import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mulberry32, Noise, smoothstep } from "../math";
import { Terrain, HALF } from "./terrain";
import { RoadNetwork } from "./roads";
import { Colliders } from "./colliders";
import { CAMP, FESTIVAL, OASIS, PODIUM, POND, STAGE } from "./layout";
import { frondTexture, grassTexture, leafTexture } from "./textures";
import type { Assets } from "../assets";

export const windUniform = { value: 0 };

export function addWind(mat: Material, strength: number, byUv = true) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = windUniform;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
#ifdef USE_INSTANCING
  float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
#else
  float ph = 0.0;
#endif
  float wk = ${byUv ? "uv.x" : "clamp(position.y, 0.0, 1.0)"};
  transformed.x += sin(uTime * 1.7 + ph + position.y * 0.6) * ${strength.toFixed(3)} * wk;
  transformed.z += cos(uTime * 1.3 + ph * 1.3 + position.x * 0.5) * ${(strength * 0.7).toFixed(3)} * wk;`,
    );
  };
}

interface Card {
  c: Vector3;
  r: Vector3;
  u: Vector3;
  n: Vector3;
}

function cardsGeometry(cards: Card[]) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p = new Vector3();
  cards.forEach((card, k) => {
    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [a, b] of corners) {
      p.copy(card.c).addScaledVector(card.r, a).addScaledVector(card.u, b);
      pos.push(p.x, p.y, p.z);
      nor.push(card.n.x, card.n.y, card.n.z);
      uv.push((a + 1) / 2, (b + 1) / 2);
    }
    const o = k * 4;
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

function canopyCards(seed: number, count: number, center: Vector3, rx: number, ry: number, rz: number, size: number) {
  const rnd = mulberry32(seed);
  const cards: Card[] = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const t = Math.acos(2 * rnd() - 1);
    const rad = 0.55 + rnd() * 0.5;
    const c = new Vector3(
      center.x + Math.sin(t) * Math.cos(a) * rx * rad,
      center.y + Math.cos(t) * ry * rad,
      center.z + Math.sin(t) * Math.sin(a) * rz * rad,
    );
    const n = c.clone().sub(center).divide(new Vector3(rx, ry, rz)).add(new Vector3(0, 0.55, 0)).normalize();
    const dir = new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const r = new Vector3(0, 1, 0).cross(dir).normalize().multiplyScalar(size * (0.75 + rnd() * 0.5));
    const u = dir.clone().cross(r).normalize().multiplyScalar(r.length() * 0.85);
    cards.push({ c, r, u, n });
  }
  return cardsGeometry(cards);
}

function palmTrunk() {
  const rings = 14;
  const sides = 8;
  const H = 8;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const bend = Math.sin(t * 1.6) * 0.9 * t;
    const radius = 0.34 - t * 0.12 + (i % 2 === 0 ? 0.04 : 0) + (i === 0 ? 0.14 : 0);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      pos.push(Math.cos(a) * radius + bend, t * H - 0.3, Math.sin(a) * radius);
      uv.push((k / sides) * 1.0, t * 3.2);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * (sides + 1) + k;
      const b = a + sides + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function palmTopOffset() {
  return new Vector3(Math.sin(1.6) * 0.9, 7.7, 0);
}

function palmCrown() {
  const rnd = mulberry32(91);
  const top = palmTopOffset();
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const fronds = 15;
  const SEG = 8;
  for (let f = 0; f < fronds; f++) {
    const lower = f >= 10;
    const yaw = (f / (lower ? 5 : 10)) * Math.PI * 2 + rnd() * 0.5;
    const L = (lower ? 3.6 : 4.4) * (0.85 + rnd() * 0.3);
    const lift = lower ? 0.05 + rnd() * 0.15 : 0.5 + rnd() * 0.35;
    const droop = lower ? 0.55 : 0.75 + rnd() * 0.2;
    const dir = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const side = new Vector3(-dir.z, 0, dir.x);
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const p = top
        .clone()
        .addScaledVector(dir, t * L * (1 - 0.12 * t))
        .add(new Vector3(0, L * (lift * t - droop * t * t), 0));
      const w = 0.85 * Math.sin(Math.PI * Math.min(1, t * 0.88 + 0.1)) + 0.02;
      for (let s = -1; s <= 1; s++) {
        const q = p.clone().addScaledVector(side, s * w);
        q.y -= Math.abs(s) * w * 0.35;
        pos.push(q.x, q.y, q.z);
        const n = new Vector3(dir.x * t * 0.5 + side.x * s * 0.3, 1, dir.z * t * 0.5 + side.z * s * 0.3).normalize();
        nor.push(n.x, n.y, n.z);
        uv.push(t, (s + 1) / 2);
      }
    }
    for (let i = 0; i < SEG; i++) {
      for (let s = 0; s < 2; s++) {
        const a = base + i * 3 + s;
        const b = a + 3;
        idx.push(a, b, a + 1, a + 1, b, b + 1, a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

function dates() {
  const top = palmTopOffset();
  const parts: BufferGeometry[] = [];
  const rnd = mulberry32(3);
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2;
    const s = new SphereGeometry(0.22, 6, 5);
    s.scale(1, 1.6, 1);
    s.translate(top.x + Math.cos(a) * 0.35, top.y - 0.55 - rnd() * 0.2, top.z + Math.sin(a) * 0.35);
    parts.push(s);
  }
  return mergeGeometries(parts)!;
}

function ghafTrunk() {
  const parts: BufferGeometry[] = [];
  const main = new CylinderGeometry(0.22, 0.38, 3, 7);
  main.translate(0, 1.3, 0);
  parts.push(main);
  const rnd = mulberry32(17);
  for (let i = 0; i < 4; i++) {
    const b = new CylinderGeometry(0.07, 0.17, 2.6, 5);
    b.translate(0, 1.3, 0);
    b.rotateZ(0.5 + rnd() * 0.45);
    b.rotateY((i / 4) * Math.PI * 2 + rnd());
    b.translate(0, 2.4, 0);
    parts.push(b);
  }
  return mergeGeometries(parts)!;
}

function rockGeometry(seed: number, detail: number) {
  const g = new IcosahedronGeometry(1, detail);
  const no = new Noise(seed);
  const p = g.getAttribute("position") as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + no.n(v.x * 1.3 + v.z, v.y * 1.3 - v.z) * 0.32 + no.n(v.x * 3.1, v.y * 3.1 + v.z * 3.1) * 0.12;
    v.multiplyScalar(n);
    if (v.y < -0.45) v.y = -0.45 + (v.y + 0.45) * 0.2;
    p.setXYZ(i, v.x, v.y * 0.75, v.z);
  }
  g.computeVertexNormals();
  return g;
}

interface Placement {
  m: Matrix4;
  color?: Color;
}

interface TypeDef {
  geo: BufferGeometry;
  mat: Material;
  dist: number;
  cast: boolean;
  places: Placement[];
}

const CELL_SIZE = 300;

export class Scenery {
  group = new Group();
  private meshes: { mesh: InstancedMesh; cx: number; cz: number; dist: number }[] = [];

  constructor(
    private terrain: Terrain,
    private roads: RoadNetwork,
    private colliders: Colliders,
    private assets: Assets,
  ) {}

  private free(x: number, z: number, margin: number) {
    if (Math.abs(x) > HALF - 20 || Math.abs(z) > HALF - 20) return false;
    const h = this.terrain.height(x, z);
    if (h < 0.6) return false;
    const hit = this.roads.nearest(x, z, 40);
    if (hit && hit.dist < hit.road.halfW + margin) return false;
    if (Math.hypot(x - STAGE.x, z - STAGE.z - 15) < 50) return false;
    if (Math.hypot(x - PODIUM.x, z - PODIUM.z) < 22) return false;
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < 30) return false;
    return true;
  }

  build() {
    const bark = this.assets.tex.barkD.clone();
    const barkN = this.assets.tex.barkN.clone();
    const rockMap = this.assets.tex.rockD.clone();
    const rockN = this.assets.tex.rockN.clone();

    const trunkMat = new MeshStandardMaterial({ map: bark, normalMap: barkN, roughness: 0.95 });
    const frondMat = new MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.45, roughness: 0.7, color: 0xdfe8c8 });
    addWind(frondMat, 0.28);
    const dateMat = new MeshStandardMaterial({ color: 0xc7781f, roughness: 0.55 });
    const ghafTrunkMat = new MeshStandardMaterial({ color: 0x6a5036, roughness: 1, map: bark });
    const ghafMat = new MeshStandardMaterial({ map: leafTexture(82, 32, 21), alphaTest: 0.4, roughness: 0.85 });
    addWind(ghafMat, 0.09, false);
    const bushMat = new MeshStandardMaterial({ map: leafTexture(72, 30, 5, 0.9), alphaTest: 0.4, roughness: 0.9 });
    addWind(bushMat, 0.06, false);
    const dryMat = new MeshStandardMaterial({ map: leafTexture(40, 40, 9, 0.6), alphaTest: 0.45, roughness: 0.95 });
    const cypressMat = new MeshStandardMaterial({ map: leafTexture(128, 28, 13, 0.7), alphaTest: 0.4, roughness: 0.9, color: 0xb8c4a0 });
    const grassMat = new MeshLambertMaterial({ map: grassTexture(false), alphaTest: 0.35 });
    addWind(grassMat, 0.16, false);
    const dryGrassMat = new MeshLambertMaterial({ map: grassTexture(true), alphaTest: 0.35 });
    addWind(dryGrassMat, 0.12, false);
    const rockMat = new MeshStandardMaterial({ map: rockMap, normalMap: rockN, roughness: 0.9 });

    const bushGeo = canopyCards(4, 12, new Vector3(0, 0.45, 0), 0.8, 0.5, 0.8, 0.55);
    const ghafGeo = canopyCards(8, 70, new Vector3(0, 4.7, 0), 3.4, 1.35, 3.4, 0.95);
    const cypressCards: Card[] = [];
    {
      const rnd = mulberry32(44);
      for (let i = 0; i < 46; i++) {
        const t = i / 46;
        const y = 0.6 + t * 5.6;
        const rr = (1 - t) * 1.5 + 0.15;
        const a = i * 2.39996 + rnd() * 0.4;
        const c = new Vector3(Math.cos(a) * rr * 0.6, y, Math.sin(a) * rr * 0.6);
        const out = new Vector3(Math.cos(a), 0.35, Math.sin(a)).normalize();
        const r = new Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(rr * 0.75 + 0.2);
        const u = new Vector3(0, 1, 0).multiplyScalar(0.65).addScaledVector(out, -0.35);
        cypressCards.push({ c, r, u, n: out });
      }
    }
    const cypressGeo = cardsGeometry(cypressCards);
    const grassCards: Card[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      grassCards.push({
        c: new Vector3(0, 0.36, 0),
        r: new Vector3(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55),
        u: new Vector3(0, 0.4, 0),
        n: new Vector3(0, 1, 0),
      });
    }
    const grassGeo = cardsGeometry(grassCards);

    const types: Record<string, TypeDef> = {
      palmT: { geo: palmTrunk(), mat: trunkMat, dist: 900, cast: true, places: [] },
      palmC: { geo: palmCrown(), mat: frondMat, dist: 900, cast: true, places: [] },
      palmD: { geo: dates(), mat: dateMat, dist: 220, cast: false, places: [] },
      ghafT: { geo: ghafTrunk(), mat: ghafTrunkMat, dist: 800, cast: true, places: [] },
      ghafC: { geo: ghafGeo, mat: ghafMat, dist: 800, cast: true, places: [] },
      cypress: { geo: cypressGeo, mat: cypressMat, dist: 800, cast: true, places: [] },
      bush: { geo: bushGeo, mat: bushMat, dist: 380, cast: false, places: [] },
      dry: { geo: bushGeo, mat: dryMat, dist: 380, cast: false, places: [] },
      grass: { geo: grassGeo, mat: grassMat, dist: 150, cast: false, places: [] },
      dryGrass: { geo: grassGeo, mat: dryGrassMat, dist: 150, cast: false, places: [] },
      rock: { geo: rockGeometry(2, 1), mat: rockMat, dist: 420, cast: false, places: [] },
      boulder: { geo: rockGeometry(6, 2), mat: rockMat, dist: 900, cast: true, places: [] },
    };

    const rnd = mulberry32(2024);
    const no = new Noise(99);
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const mk = (x: number, y: number, z: number, s: number, sy = s, yaw = rnd() * Math.PI * 2) => {
      q.setFromAxisAngle(up, yaw);
      return new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(s, sy, s));
    };
    const tint = (base: number, v: number) => new Color(base).offsetHSL((rnd() - 0.5) * v, 0, (rnd() - 0.5) * v * 1.5);

    const addPalm = (x: number, z: number) => {
      const y = this.terrain.height(x, z);
      const s = 0.8 + rnd() * 0.45;
      const m = mk(x, y, z, s, s * (0.85 + rnd() * 0.35));
      types.palmT.places.push({ m });
      types.palmC.places.push({ m, color: tint(0xffffff, 0.08) });
      types.palmD.places.push({ m });
      this.colliders.add({ x, z, r: 0.45 * s });
    };
    const scatter = (count: number, gen: () => [number, number], fn: (x: number, z: number) => void, margin: number, accept?: (x: number, z: number) => boolean) => {
      let placed = 0;
      for (let tries = 0; tries < count * 12 && placed < count; tries++) {
        const [x, z] = gen();
        if (!this.free(x, z, margin)) continue;
        if (accept && !accept(x, z)) continue;
        fn(x, z);
        placed++;
      }
    };
    const disc = (cx: number, cz: number, r0: number, r1: number) => (): [number, number] => {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(r0 * r0 + rnd() * (r1 * r1 - r0 * r0));
      return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
    };
    const anywhere = (): [number, number] => [-HALF + rnd() * HALF * 2, -HALF + rnd() * HALF * 2];

    // palms: oasis, pond edge, coast strip, festival ring, camp
    scatter(120, disc(POND.x, POND.z, POND.r - 4, POND.r + 45), addPalm, 4);
    scatter(220, disc(OASIS.x, OASIS.z, 60, 240), addPalm, 5, (x, z) => no.n(x * 0.02, z * 0.02) > -0.1);
    scatter(170, () => {
      const z = -700 + rnd() * 1400;
      return [this.terrain.coastX(z) + 40 + rnd() * 90, z];
    }, addPalm, 5);
    scatter(70, disc(FESTIVAL.x, FESTIVAL.z, 150, 225), addPalm, 6);
    scatter(40, disc(CAMP.x, CAMP.z, 32, 90), addPalm, 4);
    for (const road of this.roads.roads) {
      if (road.def.id !== "oasis" && road.def.id !== "access") continue;
      for (let i = 6; i < road.samples.length; i += 9) {
        const p = road.samples[i];
        for (const side of [-1, 1]) {
          const off = road.halfW + 5;
          const x = p.x - p.tz * off * side;
          const z = p.z + p.tx * off * side;
          if (x > 250) continue;
          if (this.free(x, z, 4)) addPalm(x, z);
        }
      }
    }

    // ghaf trees
    scatter(560, anywhere, (x, z) => {
      const y = this.terrain.height(x, z);
      const s = 0.65 + rnd() * 0.55;
      const m = mk(x, y - 0.15, z, s);
      types.ghafT.places.push({ m });
      types.ghafC.places.push({ m, color: tint(0xf0f4e0, 0.12) });
      this.colliders.add({ x, z, r: 0.42 * s });
    }, 6, (x, z) => z > -600 && this.terrain.mesaValue(x, z) < 1 && no.fbm(x * 0.006, z * 0.006, 2) > 0.05 - (x < -100 ? 0.15 : 0));

    // cypress on mountain foothills
    scatter(620, () => [-900 + rnd() * 1900, -1080 + rnd() * 500], (x, z) => {
      const y = this.terrain.height(x, z);
      const s = 0.8 + rnd() * 0.9;
      types.cypress.places.push({ m: mk(x, y - 0.3, z, s, s * (0.9 + rnd() * 0.4)), color: tint(0xffffff, 0.1) });
      this.colliders.add({ x, z, r: 0.5 * s });
    }, 6, (x, z) => {
      const y = this.terrain.height(x, z);
      return y < 100 && no.fbm(x * 0.008 + 9, z * 0.008, 2) > -0.05;
    });

    // bushes
    scatter(3000, anywhere, (x, z) => {
      const y = this.terrain.height(x, z);
      const w = this.terrain.surfaceWeights(x, z);
      const s = 0.5 + rnd() * 0.9;
      const t = w.grass > 0.4 ? types.bush : types.dry;
      t.places.push({ m: mk(x, y - 0.05, z, s), color: tint(0xffffff, 0.14) });
    }, 2.5, (x, z) => this.terrain.height(x, z) < 90);

    // grass tufts
    scatter(9000, () => {
      const r = rnd();
      if (r < 0.45) return disc(OASIS.x, OASIS.z, 10, 260)();
      if (r < 0.65) return disc(FESTIVAL.x, FESTIVAL.z, 60, 180)();
      return [-750 + rnd() * 650, -550 + rnd() * 1250];
    }, (x, z) => {
      const w = this.terrain.surfaceWeights(x, z);
      const y = this.terrain.height(x, z);
      const s = 0.6 + rnd() * 0.8;
      const t = w.grass > 0.55 ? types.grass : types.dryGrass;
      t.places.push({ m: mk(x, y - 0.05, z, s, s * (0.7 + rnd() * 0.5)), color: tint(0xffffff, 0.12) });
    }, 1.2, (x, z) => this.terrain.surfaceWeights(x, z).grass > 0.45 || rnd() < 0.15);
    scatter(2500, () => [150 + rnd() * 1000, -350 + rnd() * 1400], (x, z) => {
      const y = this.terrain.height(x, z);
      const s = 0.5 + rnd() * 0.6;
      types.dryGrass.places.push({ m: mk(x, y - 0.05, z, s), color: tint(0xffeccc, 0.1) });
    }, 1.2);

    // rocks
    scatter(1400, anywhere, (x, z) => {
      const y = this.terrain.height(x, z);
      const s = 0.2 + rnd() * rnd() * 1.0;
      types.rock.places.push({ m: mk(x, y + s * 0.1, z, s, s * (0.6 + rnd() * 0.6)), color: tint(this.terrain.mesaValue(x, z) > 1 ? 0xe29a72 : 0xd8c4a8, 0.1) });
      if (s > 0.75) this.colliders.add({ x, z, r: s * 0.75 });
    }, 3.5);
    const boulder = (x: number, z: number) => {
      const y = this.terrain.height(x, z);
      const s = 1.2 + rnd() * rnd() * 5;
      const red = this.terrain.mesaValue(x, z) > 0.3 || (x > 200 && z < -150);
      types.boulder.places.push({ m: mk(x, y + s * 0.15, z, s, s * (0.7 + rnd() * 0.9)), color: tint(red ? 0xe0906a : 0xbfae98, 0.1) });
      this.colliders.add({ x, z, r: s * 0.85 });
    };
    scatter(220, () => [220 + rnd() * 800, -760 + rnd() * 560], boulder, 8);
    scatter(260, () => [-800 + rnd() * 1900, -1150 + rnd() * 500], boulder, 9);
    scatter(60, () => [200 + rnd() * 900, -100 + rnd() * 1100], boulder, 10, (x, z) => smoothstep(0, 0.6, no.n(x * 0.01, z * 0.01)) > 0.4);

    // instanced meshes per cell
    for (const def of Object.values(types)) {
      const buckets = new Map<string, Placement[]>();
      for (const p of def.places) {
        const x = p.m.elements[12];
        const z = p.m.elements[14];
        const k = `${Math.floor(x / CELL_SIZE)},${Math.floor(z / CELL_SIZE)}`;
        let b = buckets.get(k);
        if (!b) buckets.set(k, (b = []));
        b.push(p);
      }
      for (const [k, list] of buckets) {
        const [ix, iz] = k.split(",").map(Number);
        const mesh = new InstancedMesh(def.geo, def.mat, list.length);
        list.forEach((p, i) => {
          mesh.setMatrixAt(i, p.m);
          if (p.color) mesh.setColorAt(i, p.color);
        });
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.castShadow = def.cast;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        this.group.add(mesh);
        this.meshes.push({ mesh, cx: (ix + 0.5) * CELL_SIZE, cz: (iz + 0.5) * CELL_SIZE, dist: def.dist });
      }
    }
    return this.group;
  }

  updateVisibility(x: number, z: number, scale: number) {
    for (const m of this.meshes) {
      const dx = Math.max(Math.abs(m.cx - x) - CELL_SIZE / 2, 0);
      const dz = Math.max(Math.abs(m.cz - z) - CELL_SIZE / 2, 0);
      m.mesh.visible = Math.hypot(dx, dz) < m.dist * scale;
    }
  }
}
