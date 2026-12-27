import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  CylinderGeometry,
  BoxGeometry,
  MeshBasicMaterial,
  Quaternion,
  Vector2,
  Vector3,
} from "three";
import { clamp, lerp, smoothstep } from "../math";
import { CELL, HALF, N, Terrain } from "./terrain";
import { ROADS, type RoadDef } from "./layout";
import type { Assets } from "../assets";

export interface Sample {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  s: number;
}

export interface RoadHit {
  road: Road;
  i: number;
  dist: number;
  y: number;
  lateral: number;
  tx: number;
  tz: number;
}

const SPACING = 2;
const V = N + 1;
const CS = 16;

export class Road {
  samples: Sample[] = [];
  length = 0;
  halfW: number;
  constructor(public def: RoadDef) {
    this.halfW = def.width / 2;
    const curve = new CatmullRomCurve3(
      def.points.map((p) => new Vector3(p[0], 0, p[1])),
      def.closed,
      "centripetal",
    );
    curve.arcLengthDivisions = 2000;
    const len = curve.getLength();
    const n = Math.round(len / SPACING);
    const pts = curve.getSpacedPoints(n);
    if (def.closed) pts.pop();
    this.samples = pts.map((p) => ({ x: p.x, y: 0, z: p.z, tx: 0, tz: 1, s: 0 }));
  }

  finalize() {
    const s = this.samples;
    let acc = 0;
    for (let i = 0; i < s.length; i++) {
      const prev = s[i === 0 ? (this.def.closed ? s.length - 1 : 0) : i - 1];
      const next = s[i === s.length - 1 ? (this.def.closed ? 0 : i) : i + 1];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      s[i].tx = tx;
      s[i].tz = tz;
      if (i > 0) acc += Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z);
      s[i].s = acc;
    }
    this.length = this.def.closed ? acc + Math.hypot(s[0].x - s[s.length - 1].x, s[0].z - s[s.length - 1].z) : acc;
  }

  nearestIndex(x: number, z: number) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < this.samples.length; i++) {
      const p = this.samples[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
}

export class RoadNetwork {
  roads: Road[] = [];
  private grid = new Map<number, number[]>();
  group = new Group();
  materials: MeshStandardMaterial[] = [];

  constructor(private terrain: Terrain) {
    for (const def of ROADS) {
      const road = new Road(def);
      this.profile(road);
      road.finalize();
      this.roads.push(road);
      this.insert(this.roads.length - 1);
    }
    this.carve();
  }

  private profile(road: Road) {
    const s = road.samples;
    const n = s.length;
    const closed = road.def.closed;
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) y[i] = Math.max(this.terrain.height(s[i].x, s[i].z), 2.4);
    const at = (i: number) => (closed ? (i + n) % n : clamp(i, 0, n - 1));
    const smooth = (w: number, passes: number) => {
      for (let p = 0; p < passes; p++) {
        const src = y.slice();
        let sum = 0;
        for (let k = -w; k <= w; k++) sum += src[at(k)];
        for (let i = 0; i < n; i++) {
          y[i] = sum / (2 * w + 1);
          sum += src[at(i + w + 1)] - src[at(i - w)];
        }
      }
    };
    smooth(18, 3);
    const g = road.def.maxGrade * SPACING;
    for (let it = 0; it < 250; it++) {
      let moved = false;
      for (let i = 1; i < (closed ? n + 1 : n); i++) {
        const a = at(i - 1);
        const b = at(i);
        const d = y[b] - y[a];
        if (Math.abs(d) > g) {
          const ex = (Math.abs(d) - g) * Math.sign(d) * 0.5;
          y[a] += ex;
          y[b] -= ex;
          moved = true;
        }
      }
      if (!moved) break;
    }
    smooth(6, 2);
    // blend into previously built roads at junctions
    for (let i = 0; i < n; i++) {
      const hit = this.nearest(s[i].x, s[i].z, 34);
      if (hit) {
        const w = smoothstep(34, 6, hit.dist);
        y[i] = lerp(y[i], hit.y, w);
      }
    }
    for (let i = 0; i < n; i++) s[i].y = y[i];
  }

  private key(cx: number, cz: number) {
    return (cx + 512) * 4096 + (cz + 512);
  }

  private insert(ri: number) {
    const road = this.roads[ri];
    road.samples.forEach((p, i) => {
      const k = this.key(Math.floor(p.x / CS), Math.floor(p.z / CS));
      let a = this.grid.get(k);
      if (!a) this.grid.set(k, (a = []));
      a.push(ri, i);
    });
  }

  nearest(x: number, z: number, maxDist: number): RoadHit | null {
    const r = Math.ceil(maxDist / CS);
    const cx = Math.floor(x / CS);
    const cz = Math.floor(z / CS);
    let bd = maxDist * maxDist;
    let br = -1;
    let bi = -1;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const a = this.grid.get(this.key(cx + dx, cz + dz));
        if (!a) continue;
        for (let k = 0; k < a.length; k += 2) {
          const p = this.roads[a[k]].samples[a[k + 1]];
          const d = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (d < bd) {
            bd = d;
            br = a[k];
            bi = a[k + 1];
          }
        }
      }
    }
    if (br < 0) return null;
    const road = this.roads[br];
    const s = road.samples;
    const p = s[bi];
    const n = s.length;
    let best = { dist: Math.sqrt(bd), y: p.y, i: bi };
    for (const off of [-1, 0]) {
      let a = bi + off;
      let b = a + 1;
      if (road.def.closed) {
        a = (a + n) % n;
        b = (b + n) % n;
      } else if (a < 0 || b >= n) continue;
      const pa = s[a];
      const pb = s[b];
      const dx = pb.x - pa.x;
      const dz = pb.z - pa.z;
      const t = clamp(((x - pa.x) * dx + (z - pa.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(x - pa.x - dx * t, z - pa.z - dz * t);
      if (d <= best.dist + 0.001) best = { dist: d, y: lerp(pa.y, pb.y, t), i: a };
    }
    const q = s[best.i];
    const lateral = (x - q.x) * -q.tz + (z - q.z) * q.tx;
    return { road, i: best.i, dist: best.dist, y: best.y, lateral, tx: q.tx, tz: q.tz };
  }

  private carve() {
    const h = this.terrain.heights;
    const dist = new Float32Array(V * V).fill(1e9);
    const ry = new Float32Array(V * V);
    const rw = new Float32Array(V * V);
    for (const road of this.roads) {
      const R = road.halfW + 26;
      for (const p of road.samples) {
        const i0 = Math.max(0, Math.floor((p.x - R + HALF) / CELL));
        const i1 = Math.min(N, Math.ceil((p.x + R + HALF) / CELL));
        const j0 = Math.max(0, Math.floor((p.z - R + HALF) / CELL));
        const j1 = Math.min(N, Math.ceil((p.z + R + HALF) / CELL));
        for (let j = j0; j <= j1; j++) {
          const z = -HALF + j * CELL;
          for (let i = i0; i <= i1; i++) {
            const x = -HALF + i * CELL;
            const d = Math.hypot(x - p.x, z - p.z);
            const k = j * V + i;
            if (d < dist[k]) {
              dist[k] = d;
              ry[k] = p.y;
              rw[k] = road.halfW;
            }
          }
        }
      }
    }
    for (let k = 0; k < V * V; k++) {
      if (dist[k] > 1e8) continue;
      const flat = rw[k] + 6;
      const target = ry[k] - 0.16;
      if (dist[k] <= flat) h[k] = target;
      else if (dist[k] < flat + 20) {
        const t = smoothstep(flat, flat + 20, dist[k]);
        h[k] = lerp(target, h[k], t);
      }
    }
  }

  build(assets: Assets) {
    this.roads.forEach((road, ri) => this.buildRoad(road, ri, assets));
    this.buildFurniture();
    return this.group;
  }

  private buildRoad(road: Road, ri: number, assets: Assets) {
    const hw = road.halfW;
    const offs = [-(hw + 2.6), -hw, -hw * 0.5, 0, hw * 0.5, hw, hw + 2.6];
    const dys = [-0.5, 0, 0.025, 0.04, 0.025, 0, -0.5];
    const list = road.samples.slice();
    if (road.def.closed) list.push({ ...road.samples[0], s: road.length });
    const W = offs.length;
    const pos = new Float32Array(list.length * W * 3);
    const uv = new Float32Array(list.length * W * 2);
    const idx: number[] = [];
    list.forEach((p, i) => {
      const rx = -p.tz;
      const rz = p.tx;
      for (let k = 0; k < W; k++) {
        const vi = i * W + k;
        const x = p.x + rx * offs[k];
        const z = p.z + rz * offs[k];
        let y = p.y + dys[k] + ri * 0.008;
        if (k === 0 || k === W - 1) y = Math.min(y, this.terrain.height(x, z) - 0.05);
        pos.set([x, y, z], vi * 3);
        uv.set([offs[k] / (2 * hw) + 0.5, p.s], vi * 2);
      }
      if (i < list.length - 1) {
        for (let k = 0; k < W - 1; k++) {
          const a = i * W + k;
          const b = a + 1;
          const c = a + W;
          const d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // ensure normals face upwards
    const nr = g.getAttribute("normal") as BufferAttribute;
    if (nr.getY(3) < 0) {
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = t;
      }
      g.setIndex(idx);
      g.computeVertexNormals();
    }

    const style = road.def.style;
    const map = assets.tex.asphaltD.clone();
    map.repeat.set((hw * 2) / 7, 1 / 7);
    const nmap = assets.tex.asphaltN.clone();
    nmap.repeat.copy(map.repeat);
    const rmap = assets.tex.asphaltR.clone();
    rmap.repeat.copy(map.repeat);
    const mat = new MeshStandardMaterial({
      map,
      normalMap: nmap,
      roughnessMap: rmap,
      roughness: 0.95,
      metalness: 0.0,
      normalScale: new Vector2(style === "dirt" ? 0.3 : 0.8, style === "dirt" ? 0.3 : 0.8),
      polygonOffset: true,
      polygonOffsetFactor: -1 - ri,
      polygonOffsetUnits: -2 - ri * 2,
    });
    mat.userData.style = style;
    mat.onBeforeCompile = (s) => {
      s.uniforms.tSand = { value: assets.tex.sandD };
      s.uniforms.uStyle = { value: style === "highway" ? 0 : style === "street" ? 1 : style === "track" ? 2 : 3 };
      s.uniforms.uHalfW = { value: hw };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vRoadUv;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvRoadUv = uv;");
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform sampler2D tSand;
uniform int uStyle;
uniform float uHalfW;
varying vec2 vRoadUv;
float gPaint = 0.0;
float gShoulder = 0.0;
float lineAA(float d, float w) { float fw = fwidth(vRoadUv.x); return 1.0 - smoothstep(w - fw, w + fw, d); }`,
        )
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
{
  float u = vRoadUv.x;
  float v = vRoadUv.y;
  float m = 0.5 / uHalfW; // one metre in u units
  gShoulder = max(1.0 - smoothstep(-0.02, 0.0, u), smoothstep(1.0, 1.02, u));
  vec3 sand = texture2D(tSand, vec2(u * uHalfW * 2.0, v) / 6.0).rgb;
  if (uStyle == 3) {
    vec3 dirt = sand * vec3(0.78, 0.66, 0.52);
    float rut = max(lineAA(abs(u - 0.3), 0.09), lineAA(abs(u - 0.7), 0.09));
    dirt *= 1.0 - rut * 0.28 * (0.7 + 0.3 * sin(v * 0.7));
    diffuseColor.rgb = mix(dirt, sand * vec3(1.05, 0.92, 0.75), gShoulder);
  } else {
    diffuseColor.rgb *= vec3(0.82, 0.83, 0.86);
    float patchv = texture2D(tSand, vec2(u * 0.6, v / 90.0)).g;
    diffuseColor.rgb *= 0.85 + patchv * 0.45;
    float wheelPath = max(lineAA(abs(u - 0.3), 0.07), lineAA(abs(u - 0.7), 0.07));
    diffuseColor.rgb *= 1.0 - wheelPath * 0.12;
    float edge = max(lineAA(abs(u - m * 0.6), m * 0.09), lineAA(abs(u - (1.0 - m * 0.6)), m * 0.09));
    vec3 white = vec3(0.72, 0.72, 0.7);
    if (uStyle == 0) {
      float c = max(lineAA(abs(u - 0.5 - m * 0.18), m * 0.08), lineAA(abs(u - 0.5 + m * 0.18), m * 0.08));
      float lanes = max(lineAA(abs(u - 0.25), m * 0.07), lineAA(abs(u - 0.75), m * 0.07)) * step(mod(v, 12.0), 4.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.55, 0.05), c * 0.9);
      diffuseColor.rgb = mix(diffuseColor.rgb, white, max(edge, lanes) * 0.85);
      gPaint = max(c, max(edge, lanes));
    } else if (uStyle == 1) {
      float c = lineAA(abs(u - 0.5), m * 0.08) * step(mod(v, 9.0), 4.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, white, max(edge, c) * 0.85);
      gPaint = max(edge, c);
    } else {
      float k = max(lineAA(u, m * 0.8), lineAA(1.0 - u, m * 0.8));
      vec3 kc = mix(vec3(0.62, 0.015, 0.01), vec3(0.78), step(mod(v, 4.0), 2.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, kc, k);
      float e2 = max(lineAA(abs(u - m * 1.15), m * 0.07), lineAA(abs(u - (1.0 - m * 1.15)), m * 0.07));
      diffuseColor.rgb = mix(diffuseColor.rgb, white, e2 * 0.8);
      gPaint = max(k, e2);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, sand * vec3(0.95, 0.82, 0.66), gShoulder);
  }
}`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.55, gPaint);\nroughnessFactor = mix(roughnessFactor, 1.0, gShoulder);",
        );
    };
    this.materials.push(mat);
    const mesh = new Mesh(g, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildFurniture() {
    // reflective posts along main roads and guard rails on the mountain pass
    const posts: Matrix4[] = [];
    const tips: Matrix4[] = [];
    const rails: Matrix4[] = [];
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    for (const road of this.roads) {
      if (road.def.style === "dirt" || road.def.style === "track") continue;
      const every = road.def.id === "mountain" ? 3 : 18;
      for (let i = 0; i < road.samples.length; i += every) {
        const p = road.samples[i];
        for (const side of [-1, 1]) {
          const off = road.halfW + 1.3;
          const x = p.x - p.tz * off * side;
          const z = p.z + p.tx * off * side;
          const other = this.nearest(x, z, 20);
          if (other && other.road !== road && other.dist < other.road.halfW + 2) continue;
          const y = p.y - 0.15;
          q.setFromAxisAngle(up, Math.atan2(p.tx, p.tz));
          if (road.def.id === "mountain") {
            const ground = this.terrain.height(p.x - p.tz * (off + 8) * side, p.z + p.tx * (off + 8) * side);
            if (ground > p.y - 1.5) continue;
            rails.push(new Matrix4().compose(new Vector3(x, y + 0.55, z), q, new Vector3(1, 1, 1)));
          } else {
            posts.push(new Matrix4().compose(new Vector3(x, y + 0.45, z), q, new Vector3(1, 1, 1)));
            tips.push(new Matrix4().compose(new Vector3(x, y + 0.92, z), q, new Vector3(1, 1, 1)));
          }
        }
      }
    }
    const add = (geo: BufferGeometry, mat: MeshStandardMaterial | MeshBasicMaterial, ms: Matrix4[], cast: boolean) => {
      if (!ms.length) return;
      const im = new InstancedMesh(geo, mat, ms.length);
      ms.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = cast;
      im.receiveShadow = true;
      this.group.add(im);
    };
    add(new CylinderGeometry(0.07, 0.09, 1, 6), new MeshStandardMaterial({ color: 0xd9d9d2, roughness: 0.6 }), posts, false);
    this.reflector = new MeshBasicMaterial({ color: 0xff8a1f });
    add(new BoxGeometry(0.1, 0.12, 0.1), this.reflector, tips, false);
    const railGeo = new BoxGeometry(0.12, 0.35, 6.3);
    add(railGeo, new MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.85, roughness: 0.35 }), rails, true);
  }

  reflector: MeshBasicMaterial | null = null;

  setWet(night: boolean) {
    for (const m of this.materials) m.roughness = night ? 0.7 : 0.95;
    this.reflector?.color.setRGB(night ? 6 : 1, night ? 2.6 : 0.45, night ? 0.5 : 0.08);
  }
}
