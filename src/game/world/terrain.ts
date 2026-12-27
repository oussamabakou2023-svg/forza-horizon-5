import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { clamp, lerp, Noise, smoothstep } from "../math";
import type { Assets } from "../assets";
import { CAMP, FESTIVAL, OASIS, POND, ROADS } from "./layout";

export const HALF = 1200;
export const CELL = 4;
export const N = (HALF * 2) / CELL;
const V = N + 1;
const CHUNK = 50;

const passRoad = ROADS.find((r) => r.id === "mountain")!.points;

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

export class Terrain {
  heights = new Float32Array(V * V);
  private splat = new Float32Array(V * V * 3);
  private tint = new Float32Array(V * V * 3);
  group = new Group();
  private chunks: { hi: Mesh; lo: Mesh; cx: number; cz: number }[] = [];
  material!: MeshStandardMaterial;

  constructor(public noise: Noise) {
    for (let j = 0; j < V; j++) {
      const z = -HALF + j * CELL;
      for (let i = 0; i < V; i++) {
        const x = -HALF + i * CELL;
        this.heights[j * V + i] = this.baseHeight(x, z);
      }
    }
  }

  coastX(z: number) {
    return -805 + 70 * this.noise.n(z * 0.0025, 3.1) + 35 * Math.sin(z * 0.005);
  }

  mesaValue(x: number, z: number) {
    const mask = smoothstep(200, 390, x) * smoothstep(-190, -380, z) * (1 - smoothstep(930, 1080, x));
    if (mask <= 0) return 0;
    const n = this.noise.fbm(x * 0.0045 + 5, z * 0.0045 - 3, 4);
    return mask * (smoothstep(0.06, 0.12, n) * 28 + smoothstep(0.26, 0.3, n) * 16);
  }

  duneMask(x: number, z: number) {
    return smoothstep(170, 460, x) * smoothstep(-330, -120, z);
  }

  private baseHeight(x: number, z: number): number {
    const no = this.noise;
    let h = 6 + no.fbm(x * 0.0018, z * 0.0018, 4) * 12;

    const dm = this.duneMask(x, z);
    if (dm > 0) {
      const warp = no.n(x * 0.004, z * 0.004) * 55;
      const r = 1 - Math.abs(no.n((x + warp) * 0.0085 + 11, (z * 0.45 + warp) * 0.0045));
      h += dm * (Math.pow(r, 2.4) * 17 + no.n(x * 0.02, z * 0.02) * 0.8);
    }

    h += this.mesaValue(x, z);

    const mt = smoothstep(-540, -960, z);
    if (mt > 0) {
      let dRoad = 1e9;
      for (let k = 0; k < passRoad.length - 1; k++) {
        const a = passRoad[k];
        const b = passRoad[k + 1];
        dRoad = Math.min(dRoad, segDist(x, z, a[0], a[1], b[0], b[1]));
      }
      const valley = 0.25 + 0.75 * smoothstep(10, 140, dRoad);
      h += mt * valley * (no.ridged(x * 0.0028, z * 0.0028, 4) * 132 + 6);
    }

    const edge = Math.max(smoothstep(1010, 1200, x), smoothstep(960, 1200, Math.abs(z)));
    if (edge > 0) h += edge * (35 + no.ridged(x * 0.006, z * 0.006, 4) * 70);

    // inland basins stay above sea level so the ocean never floods them
    h = Math.max(h, 2.2 + no.n(x * 0.02, z * 0.02) * 0.4);
    const od = Math.hypot(x - OASIS.x, z - OASIS.z);
    const om = smoothstep(300, 130, od);
    h = lerp(h, 4.2 + no.n(x * 0.018, z * 0.018) * 0.9, om);

    const pd = Math.hypot(x - POND.x, z - POND.z) + no.n(x * 0.04, z * 0.04) * 8;
    if (pd < POND.r + 22) h = lerp(h, -2.6, smoothstep(POND.r + 10, POND.r - 20, pd));

    const cx = this.coastX(z);
    const d = x - cx;
    if (d < 140) {
      const t = smoothstep(140, 25, d);
      h = lerp(h, 1.7, t);
      if (d < 25) h = d > -10 ? lerp(-0.9, 1.7, (d + 10) / 35) : -0.9 - smoothstep(-10, -170, d) * 13;
    }

    const fd = Math.hypot(x - FESTIVAL.x, z - FESTIVAL.z);
    h = lerp(h, FESTIVAL.y, smoothstep(FESTIVAL.r + 70, FESTIVAL.r, fd));
    const cd = Math.hypot(x - CAMP.x, z - CAMP.z);
    h = lerp(h, CAMP.y, smoothstep(110, 50, cd));
    return h;
  }

  /** Softens needle-like peaks in the mountains and outer walls. */
  smoothMountains() {
    const h = this.heights;
    const src = h.slice();
    for (let pass = 0; pass < 2; pass++) {
      src.set(h);
      for (let j = 1; j < N; j++) {
        const z = -HALF + j * CELL;
        for (let i = 1; i < N; i++) {
          const x = -HALF + i * CELL;
          if (!(z < -560 || Math.abs(z) > 980 || x > 1020)) continue;
          const k = j * V + i;
          h[k] = src[k] * 0.4 + (src[k - 1] + src[k + 1] + src[k - V] + src[k + V]) * 0.15;
        }
      }
    }
  }

  height(x: number, z: number): number {
    const gx = clamp((x + HALF) / CELL, 0, N - 0.0001);
    const gz = clamp((z + HALF) / CELL, 0, N - 0.0001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const h = this.heights;
    const a = h[j * V + i];
    const b = h[j * V + i + 1];
    const c = h[(j + 1) * V + i];
    const d = h[(j + 1) * V + i + 1];
    if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  normal(x: number, z: number, out: Vector3) {
    const e = 2;
    const hl = this.height(x - e, z);
    const hr = this.height(x + e, z);
    const hd = this.height(x, z - e);
    const hu = this.height(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }

  private computeSurface() {
    const no = this.noise;
    const h = this.heights;
    for (let j = 0; j < V; j++) {
      const z = -HALF + j * CELL;
      for (let i = 0; i < V; i++) {
        const x = -HALF + i * CELL;
        const k = j * V + i;
        const y = h[k];
        const hx = h[j * V + Math.min(i + 1, N)] - h[j * V + Math.max(i - 1, 0)];
        const hz = h[Math.min(j + 1, N) * V + i] - h[Math.max(j - 1, 0) * V + i];
        const slope = Math.hypot(hx, hz) / (2 * CELL);

        let sand = 1;
        let grass = 0;
        let rock = 0;
        const od = Math.hypot(x - OASIS.x, z - OASIS.z);
        const n1 = no.fbm(x * 0.011, z * 0.011, 3);
        if (od < 290) grass = smoothstep(290, 170, od + n1 * 80) * smoothstep(-0.5, 1.5, y);
        const d = x - this.coastX(z);
        if (d > 110 && x < -150) {
          grass = Math.max(grass, smoothstep(-0.12, 0.18, no.fbm(x * 0.006 + 3, z * 0.006, 3)) * smoothstep(110, 180, d));
        }
        const fd = Math.hypot(x - FESTIVAL.x, z - FESTIVAL.z);
        if (fd < 160) grass = Math.max(grass, 0.85 * smoothstep(160, 110, fd) * smoothstep(-0.25, 0.1, n1));
        grass *= 1 - this.duneMask(x, z);
        grass *= 1 - smoothstep(-480, -640, z) * 0.85;
        sand = 1 - grass;

        const mt = smoothstep(-560, -800, z);
        const mesa = this.mesaValue(x, z);
        const edge = Math.max(smoothstep(1040, 1150, x), smoothstep(1000, 1130, Math.abs(z)));
        rock = clamp(mt * 0.9 + edge + (mesa > 3 ? 0.75 : 0) + smoothstep(0.55, 0.9, slope), 0, 1);

        let tr = 1.06;
        let tg = 0.98;
        let tb = 0.9;
        const dm = this.duneMask(x, z);
        tr = lerp(tr, 1.18, dm);
        tg = lerp(tg, 0.9, dm);
        tb = lerp(tb, 0.66, dm);
        if (mesa > 1) {
          const band = 0.5 + 0.5 * Math.sin(y * 0.55 + n1 * 3);
          tr = lerp(1.3, 1.1, band);
          tg = lerp(0.72, 0.62, band);
          tb = lerp(0.52, 0.45, band);
        } else if (mt > 0.3) {
          tr = 1.0;
          tg = 0.9;
          tb = 0.82;
          if (y > 118 && slope < 1.1) {
            const s = smoothstep(118, 135, y + n1 * 30);
            tr = lerp(tr, 3.2, s);
            tg = lerp(tg, 3.3, s);
            tb = lerp(tb, 3.6, s);
          }
        }
        if (grass > 0.5) {
          const g = 0.5 + n1;
          tr = lerp(0.92, 1.12, g);
          tg = 1.02;
          tb = 0.82;
        }
        if (y < 1.1) {
          const wet = smoothstep(1.1, 0.1, y);
          tr *= 1 - wet * 0.45;
          tg *= 1 - wet * 0.4;
          tb *= 1 - wet * 0.3;
        }
        if (d < 120 && d > 0 && y >= 0.9) {
          const b = smoothstep(120, 40, d);
          tr = lerp(tr, 1.28, b);
          tg = lerp(tg, 1.18, b);
          tb = lerp(tb, 1.02, b);
          sand = Math.max(sand, b);
          grass = Math.min(grass, 1 - b);
        }
        this.splat[k * 3] = sand;
        this.splat[k * 3 + 1] = grass;
        this.splat[k * 3 + 2] = rock;
        this.tint[k * 3] = tr;
        this.tint[k * 3 + 1] = tg;
        this.tint[k * 3 + 2] = tb;
      }
    }
  }

  surfaceWeights(x: number, z: number) {
    const i = clamp(Math.round((x + HALF) / CELL), 0, N);
    const j = clamp(Math.round((z + HALF) / CELL), 0, N);
    const k = (j * V + i) * 3;
    return { sand: this.splat[k], grass: this.splat[k + 1], rock: this.splat[k + 2] };
  }

  build(assets: Assets) {
    this.computeSurface();
    const t = assets.tex;
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.tSand = { value: t.sandD };
      s.uniforms.tSandN = { value: t.sandN };
      s.uniforms.tGrass = { value: t.grassD };
      s.uniforms.tGrassN = { value: t.grassN };
      s.uniforms.tRock = { value: t.rockD };
      s.uniforms.tRockN = { value: t.rockN };
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec3 vWPos;\nvarying vec3 vWN;",
        )
        .replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\nvSplat = splat;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);",
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform sampler2D tSand, tSandN, tGrass, tGrassN, tRock, tRockN;
varying vec3 vSplat;
varying vec3 vWPos;
varying vec3 vWN;
float gRock;
float gGrass;`,
        )
        .replace(
          "#include <map_fragment>",
          `{
  vec3 wn = normalize(vWN);
  vec3 bw = pow(abs(wn), vec3(6.0));
  bw /= (bw.x + bw.y + bw.z);
  vec2 p = vWPos.xz;
  vec3 sandA = texture2D(tSand, p / 7.0).rgb;
  vec3 sandB = texture2D(tSand, p / 41.0 + 0.3).rgb;
  vec3 sand = mix(sandA, sandB, 0.45);
  vec3 grass = mix(texture2D(tGrass, p / 4.5).rgb, texture2D(tGrass, p / 29.0).rgb, 0.35);
  vec3 rock = texture2D(tRock, vWPos.zy / 18.0).rgb * bw.x + texture2D(tRock, p / 18.0).rgb * bw.y + texture2D(tRock, vWPos.xy / 18.0).rgb * bw.z;
  float macro = texture2D(tSand, p / 223.0).g;
  float macro2 = texture2D(tRock, p / 157.0 + 0.37).g;
  float slope = 1.0 - wn.y;
  gRock = clamp(vSplat.z * 1.1 + smoothstep(0.2, 0.36, slope) - 0.05, 0.0, 1.0);
  float g = vSplat.y / max(vSplat.x + vSplat.y, 0.001);
  gGrass = smoothstep(0.38, 0.62, g + (grass.g - sand.g) * 0.9);
  vec3 col = mix(sand, grass * 1.15, gGrass);
  col = mix(col, rock, gRock);
  col *= mix(0.78, 1.22, smoothstep(0.1, 0.6, macro)) * mix(0.86, 1.14, smoothstep(0.1, 0.5, macro2));
  diffuseColor.rgb *= col;
}`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `{
  vec2 p = vWPos.xz;
  vec3 ns = texture2D(tSandN, p / 7.0).xyz * 2.0 - 1.0;
  vec3 ng = texture2D(tGrassN, p / 4.5).xyz * 2.0 - 1.0;
  vec3 nr = texture2D(tRockN, p / 18.0).xyz * 2.0 - 1.0;
  vec3 nt = mix(mix(ns, ng, gGrass), nr * vec3(1.6, 1.6, 1.0), gRock);
  vec3 wn = normalize(vWN);
  wn = normalize(wn + vec3(nt.x, 0.0, nt.y) * 0.75);
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}`,
        );
    };
    this.material = mat;

    const chunksPerSide = N / CHUNK;
    for (let cj = 0; cj < chunksPerSide; cj++) {
      for (let ci = 0; ci < chunksPerSide; ci++) this.buildChunk(ci * CHUNK, cj * CHUNK, mat);
    }
    return this.group;
  }

  private buildChunk(i0: number, j0: number, mat: MeshStandardMaterial) {
    const W = CHUNK + 1;
    const skirtStart = W * W;
    const count = W * W + W * 4;
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const spl = new Float32Array(count * 3);
    const n = new Vector3();
    const h = this.heights;
    const write = (vi: number, i: number, j: number, drop: number) => {
      const gi = i0 + i;
      const gj = j0 + j;
      const k = gj * V + gi;
      const x = -HALF + gi * CELL;
      const z = -HALF + gj * CELL;
      pos.set([x, h[k] - drop, z], vi * 3);
      const hl = h[gj * V + Math.max(gi - 1, 0)];
      const hr = h[gj * V + Math.min(gi + 1, N)];
      const hd = h[Math.max(gj - 1, 0) * V + gi];
      const hu = h[Math.min(gj + 1, N) * V + gi];
      n.set(hl - hr, 2 * CELL, hd - hu).normalize();
      nor.set([n.x, n.y, n.z], vi * 3);
      col.set(this.tint.subarray(k * 3, k * 3 + 3), vi * 3);
      spl.set(this.splat.subarray(k * 3, k * 3 + 3), vi * 3);
    };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) write(j * W + i, i, j, 0);
    const edges: ((t: number) => [number, number])[] = [
      (t) => [t, 0],
      (t) => [t, CHUNK],
      (t) => [0, t],
      (t) => [CHUNK, t],
    ];
    edges.forEach((e, ei) => {
      for (let t = 0; t < W; t++) {
        const [i, j] = e(t);
        write(skirtStart + ei * W + t, i, j, 5);
      }
    });

    const makeIndex = (step: number) => {
      const idx: number[] = [];
      for (let j = 0; j < CHUNK; j += step) {
        for (let i = 0; i < CHUNK; i += step) {
          const a = j * W + i;
          const b = (j + step) * W + i;
          const c = j * W + i + step;
          const d = (j + step) * W + i + step;
          idx.push(a, b, c, c, b, d);
        }
      }
      edges.forEach((e, ei) => {
        for (let t = 0; t < CHUNK; t += step) {
          const [i1, j1] = e(t);
          const [i2, j2] = e(t + step);
          const a = j1 * W + i1;
          const b = j2 * W + i2;
          const c = skirtStart + ei * W + t;
          const d = skirtStart + ei * W + t + step;
          idx.push(a, b, c, b, d, c, a, c, b, b, c, d);
        }
      });
      return idx;
    };

    const posA = new BufferAttribute(pos, 3);
    const norA = new BufferAttribute(nor, 3);
    const colA = new BufferAttribute(col, 3);
    const splA = new BufferAttribute(spl, 3);
    const make = (step: number) => {
      const g = new BufferGeometry();
      g.setAttribute("position", posA);
      g.setAttribute("normal", norA);
      g.setAttribute("color", colA);
      g.setAttribute("splat", splA);
      g.setIndex(makeIndex(step));
      g.computeBoundingSphere();
      const m = new Mesh(g, mat);
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      return m;
    };
    const hi = make(1);
    const lo = make(2);
    lo.visible = false;
    this.group.add(hi, lo);
    const cx = -HALF + (i0 + CHUNK / 2) * CELL;
    const cz = -HALF + (j0 + CHUNK / 2) * CELL;
    this.chunks.push({ hi, lo, cx, cz });
  }

  updateLOD(x: number, z: number, far: number) {
    // the coarse level keeps every second vertex
    for (const c of this.chunks) {
      const d = Math.hypot(c.cx - x, c.cz - z);
      const near = d < far;
      c.hi.visible = near;
      c.lo.visible = !near;
    }
  }
}
