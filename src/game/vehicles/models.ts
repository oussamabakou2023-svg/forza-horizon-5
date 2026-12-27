import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  Vector2,
  Vector3,
  DoubleSide,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Assets } from "../assets";
import type { CarSpec } from "../config";
import { canvasTexture } from "../world/textures";
import { arabic, drawStar8 } from "../world/brand";

export interface Wheel {
  steer: Group;
  spin: Group;
  front: boolean;
  side: number;
  radius: number;
  baseY: number;
}

export interface VisualState {
  steer: number;
  wheelAngle: number;
  compress: number[];
  bodyRoll: number;
  bodyPitch: number;
  braking: boolean;
  headlights: boolean;
  time: number;
}

let shadowTex: CanvasTexture | null = null;
function contactShadow() {
  if (!shadowTex) {
    shadowTex = canvasTexture(128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.filter = "blur(10px)";
      g.fillStyle = "rgba(0,0,0,0.85)";
      g.beginPath();
      g.roundRect(20, 22, w - 40, h - 44, 30);
      g.fill();
    });
  }
  return shadowTex;
}

let plateTex: CanvasTexture | null = null;
function plate() {
  if (!plateTex) {
    plateTex = canvasTexture(256, 72, (g, w, h) => {
      g.fillStyle = "#f4f1ea";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#0b1530";
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = "#0fa39c";
      g.fillRect(8, 8, 44, h - 16);
      drawStar8(g, 30, h / 2, 16);
      g.fillStyle = "#ffffff";
      g.fill();
      arabic(g, "سراب ٠٠٧", w / 2 + 24, h / 2 + 2, 38, "#0b1530");
    });
  }
  return plateTex;
}

export class CarVisual {
  root = new Group();
  chassis = new Group();
  wheels: Wheel[] = [];
  paint: MeshPhysicalMaterial[] = [];
  private brake: MeshStandardMaterial[] = [];
  private head: MeshStandardMaterial[] = [];
  private spots: SpotLight[] = [];
  private braking = false;
  private lightsOn: boolean | null = null;
  exhaust: Vector3[] = [];
  rearWheelPos: Vector3[] = [];
  antenna: Object3D | null = null;

  constructor(
    assets: Assets,
    public spec: CarSpec,
    color: number,
    lite = false,
  ) {
    this.root.rotation.order = "YXZ";
    this.root.add(this.chassis);
    if (spec.kind === "gt") this.buildGT(assets, lite, color);
    else if (spec.kind === "buggy") this.buildBuggy(color);
    else this.buildTruck(color);
    this.addContactShadow();
  }

  private addContactShadow() {
    const m = new MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -20, polygonOffsetUnits: -20 });
    const p = new Mesh(new PlaneGeometry(this.spec.kind === "gt" ? 2.6 : 2.8, this.spec.kind === "gt" ? 5.4 : 5), m);
    p.rotation.x = -Math.PI / 2;
    p.position.y = 0.04;
    p.renderOrder = 1;
    this.root.add(p);
  }

  private buildGT(assets: Assets, lite: boolean, color: number) {
    const src = lite ? assets.carLite.scene : assets.car.scene;
    const model = src.clone(true);
    const cache = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    model.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const orig = mesh.material as MeshStandardMaterial;
      let m = cache.get(orig);
      if (!m) {
        m = orig.clone();
        cache.set(orig, m);
        const n = orig.name;
        if (n.startsWith("Paint 1")) {
          const pm = m as MeshPhysicalMaterial;
          pm.color.setHex(color);
          pm.metalness = 0.75;
          pm.roughness = 0.28;
          pm.clearcoat = 1;
          pm.clearcoatRoughness = 0.03;
          this.paint.push(pm);
        } else if (n.startsWith("Paint 2")) {
          const pm = m as MeshPhysicalMaterial;
          pm.color.setHex(0x0c0c10);
          pm.metalness = 0.6;
          pm.roughness = 0.25;
          pm.clearcoat = 1;
        } else if (n === "Brakelight") {
          m.emissive = new Color(0xff0a05);
          this.brake.push(m);
        } else if (n === "Headlight") {
          m.emissive = new Color(0xeef6ff);
          this.head.push(m);
        } else if (n === "Signallight") {
          m.emissive = new Color(0xff8800);
          m.emissiveIntensity = 0.4;
        } else if (n === "Glass") {
          m.transparent = true;
          m.opacity = 0.42;
          m.depthWrite = false;
          m.envMapIntensity = 2.2;
        }
      }
      mesh.material = m;
      mesh.castShadow = orig.name !== "Glass";
      mesh.receiveShadow = !lite;
    });
    this.chassis.add(model);
    this.root.updateMatrixWorld(true);

    const nodes: Object3D[] = [];
    model.traverse((o) => {
      if (/^Wheel(Front|Rear)(L|R)$/.test(o.name)) nodes.push(o);
    });
    for (const node of nodes) {
      const hub = node.getWorldPosition(new Vector3());
      const front = node.name.includes("Front");
      const steer = new Group();
      steer.position.copy(hub);
      this.root.add(steer);
      const spin = new Group();
      steer.add(spin);
      this.root.updateMatrixWorld(true);
      spin.attach(node);
      const caliper = node.children.find((c) => c.name.includes("BrakePad"));
      if (caliper) {
        const holder = new Group();
        steer.add(holder);
        this.root.updateMatrixWorld(true);
        holder.attach(caliper);
        const c = new Box3().setFromObject(caliper).getCenter(new Vector3()).sub(hub);
        holder.rotation.x = Math.atan2(-0.92, 0.4) - Math.atan2(c.z, c.y);
      }
      this.wheels.push({ steer, spin, front, side: Math.sign(hub.x), radius: 0.385, baseY: hub.y });
      if (!front) this.rearWheelPos.push(new Vector3(hub.x * 0.95, 0.05, hub.z));
    }
    this.exhaust = [new Vector3(0.45, 0.42, -2.0), new Vector3(-0.45, 0.42, -2.0)];

    const pm = new MeshStandardMaterial({ map: plate(), roughness: 0.4 });
    const pl = new Mesh(new PlaneGeometry(0.52, 0.146), pm);
    pl.position.set(0, 0.33, -1.945);
    pl.rotation.y = Math.PI;
    this.chassis.add(pl);

    if (this.spec.id === "shihabR") this.addWing();
  }

  private addWing() {
    const carbon = new MeshPhysicalMaterial({ color: 0x141416, metalness: 0.4, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
    const wing = new Shape();
    wing.moveTo(0, 0);
    wing.quadraticCurveTo(0.14, 0.07, 0.42, 0.015);
    wing.lineTo(0.42, -0.005);
    wing.quadraticCurveTo(0.2, 0.0, 0, 0);
    const geo = new ExtrudeGeometry(wing, { depth: 2.0, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
    geo.translate(-0.2, 0, -1.0);
    const m = new Mesh(geo, carbon);
    m.rotation.y = Math.PI / 2;
    m.position.set(0, 1.12, -1.8);
    m.castShadow = true;
    this.chassis.add(m);
    for (const x of [-0.6, 0.6]) {
      const s = new Mesh(new BoxGeometry(0.05, 0.36, 0.18), carbon);
      s.position.set(x, 0.94, -1.78);
      s.rotation.x = -0.2;
      this.chassis.add(s);
    }
    for (const x of [-1.0, 1.0]) {
      const e = new Mesh(new BoxGeometry(0.03, 0.18, 0.46), carbon);
      e.position.set(x, 1.13, -1.8);
      this.chassis.add(e);
    }
  }

  private makeWheel(radius: number, width: number, rimColor: number) {
    const g = new Group();
    const profile = [
      new Vector2(radius * 0.62, -width / 2),
      new Vector2(radius * 0.86, -width / 2),
      new Vector2(radius * 0.97, -width * 0.38),
      new Vector2(radius, -width * 0.2),
      new Vector2(radius, width * 0.2),
      new Vector2(radius * 0.97, width * 0.38),
      new Vector2(radius * 0.86, width / 2),
      new Vector2(radius * 0.62, width / 2),
    ];
    const tire = new LatheGeometry(profile, 40);
    tire.rotateZ(Math.PI / 2);
    const treads: BufferGeometry[] = [tire.toNonIndexed()];
    const N = 22;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      for (const s of [-1, 1]) {
        const b = new BoxGeometry(width * 0.42, radius * 0.09, radius * 0.16);
        b.translate(s * width * 0.24, radius * 1.01, 0);
        b.rotateX(a + (s > 0 ? Math.PI / N : 0));
        treads.push(b.toNonIndexed());
      }
    }
    const rubber = new MeshStandardMaterial({ color: 0x151515, roughness: 0.92 });
    const t = new Mesh(mergeGeometries(treads)!, rubber);
    t.castShadow = true;
    g.add(t);
    const rimMat = new MeshStandardMaterial({ color: rimColor, metalness: 0.95, roughness: 0.22 });
    const dark = new MeshStandardMaterial({ color: 0x1b1b1e, metalness: 0.7, roughness: 0.45 });
    const rimParts: BufferGeometry[] = [];
    const lip = new TorusGeometry(radius * 0.6, radius * 0.05, 8, 40);
    lip.rotateY(Math.PI / 2);
    for (const s of [-1, 1]) {
      const l = lip.clone();
      l.translate(s * width * 0.45, 0, 0);
      rimParts.push(l.toNonIndexed());
    }
    for (let i = 0; i < 6; i++) {
      const sp = new BoxGeometry(width * 0.12, radius * 0.58, radius * 0.12);
      sp.translate(0, radius * 0.3, 0);
      sp.rotateX((i / 6) * Math.PI * 2);
      for (const s of [-1, 1]) {
        const c = sp.clone();
        c.translate(s * width * 0.42, 0, 0);
        rimParts.push(c.toNonIndexed());
      }
    }
    const hub = new CylinderGeometry(radius * 0.17, radius * 0.17, width * 1.02, 16);
    hub.rotateZ(Math.PI / 2);
    rimParts.push(hub.toNonIndexed());
    const rm = new Mesh(mergeGeometries(rimParts)!, rimMat);
    rm.castShadow = true;
    g.add(rm);
    const drum = new CylinderGeometry(radius * 0.55, radius * 0.55, width * 0.5, 24);
    drum.rotateZ(Math.PI / 2);
    g.add(new Mesh(drum, dark));
    return g;
  }

  private addWheels(radius: number, width: number, halfTrack: number, frontZ: number, rearZ: number, rim: number) {
    for (const [z, front] of [
      [frontZ, true],
      [rearZ, false],
    ] as [number, boolean][]) {
      for (const side of [1, -1]) {
        const steer = new Group();
        steer.position.set(halfTrack * side, radius, z);
        const spin = new Group();
        spin.add(this.makeWheel(radius, width, rim));
        steer.add(spin);
        this.root.add(steer);
        this.wheels.push({ steer, spin, front, side, radius, baseY: radius });
        if (!front) this.rearWheelPos.push(new Vector3(halfTrack * side, 0.05, z));
      }
    }
  }

  private tube(a: Vector3, b: Vector3, r: number) {
    const d = b.clone().sub(a);
    const g = new CylinderGeometry(r, r, d.length(), 8);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    return g.toNonIndexed();
  }

  private addMerged(parts: BufferGeometry[], mat: MeshStandardMaterial | MeshBasicMaterial) {
    if (!parts.length) return;
    const list = parts.map((p) => {
      const q = p.index ? p.toNonIndexed() : p;
      q.deleteAttribute("uv");
      return q;
    });
    const m = new Mesh(mergeGeometries(list)!, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    this.chassis.add(m);
  }

  private makePaint(color: number) {
    const m = new MeshPhysicalMaterial({ color, metalness: 0.65, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
    this.paint.push(m);
    return m;
  }

  private lamps(headPos: Vector3[], tailPos: Vector3[]) {
    const hm = new MeshStandardMaterial({ color: 0x222222, emissive: 0xfff4d8, roughness: 0.2 });
    const tm = new MeshStandardMaterial({ color: 0x330000, emissive: 0xff0a05, roughness: 0.3 });
    this.head.push(hm);
    this.brake.push(tm);
    const heads = headPos.map((p) => {
      const g = new CylinderGeometry(0.1, 0.1, 0.08, 14);
      g.rotateX(Math.PI / 2);
      g.translate(p.x, p.y, p.z);
      return g;
    });
    const tails = tailPos.map((p) => {
      const g = new BoxGeometry(0.18, 0.12, 0.05);
      g.translate(p.x, p.y, p.z);
      return g;
    });
    this.addMerged(heads, hm);
    this.addMerged(tails, tm);
  }

  private buildBuggy(color: number) {
    const paint = this.makePaint(color);
    const frame = new MeshStandardMaterial({ color: 0x202225, metalness: 0.85, roughness: 0.35 });
    const dark = new MeshStandardMaterial({ color: 0x141416, roughness: 0.8 });
    const metal = new MeshStandardMaterial({ color: 0xc9ccd2, metalness: 1, roughness: 0.25 });

    // painted body: extruded side profile
    const s = new Shape();
    s.moveTo(-1.6, 0.62);
    s.lineTo(1.3, 0.55);
    s.quadraticCurveTo(2.05, 0.6, 2.1, 0.8);
    s.quadraticCurveTo(1.7, 1.02, 0.95, 1.08);
    s.lineTo(0.55, 0.82);
    s.lineTo(-0.7, 0.86);
    s.lineTo(-0.95, 1.15);
    s.lineTo(-1.65, 1.05);
    s.closePath();
    const body = new ExtrudeGeometry(s, { depth: 1.14, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 10 });
    body.rotateY(-Math.PI / 2);
    body.translate(0.57, 0, 0);
    this.addMerged([body], paint);

    // roll cage
    const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
    const cage: BufferGeometry[] = [];
    for (const x of [-0.66, 0.66]) {
      const a = V(x, 0.75, 1.05);
      const b = V(x * 0.85, 1.72, 0.3);
      const c = V(x * 0.85, 1.76, -0.75);
      const d = V(x * 1.02, 0.75, -1.55);
      cage.push(this.tube(a, b, 0.055), this.tube(b, c, 0.055), this.tube(c, d, 0.055), this.tube(V(x, 0.8, -0.2), c, 0.045), this.tube(V(x, 0.8, -0.2), b, 0.035));
    }
    cage.push(
      this.tube(V(-0.56, 1.72, 0.3), V(0.56, 1.72, 0.3), 0.055),
      this.tube(V(-0.56, 1.76, -0.75), V(0.56, 1.76, -0.75), 0.055),
      this.tube(V(-0.56, 1.72, 0.3), V(0.56, 1.76, -0.75), 0.035),
      this.tube(V(-0.66, 1.2, -1.12), V(0.66, 1.2, -1.12), 0.045),
      // bumpers
      this.tube(V(-0.8, 0.55, 2.25), V(0.8, 0.55, 2.25), 0.06),
      this.tube(V(-0.8, 0.55, 2.25), V(-0.45, 0.65, 1.7), 0.05),
      this.tube(V(0.8, 0.55, 2.25), V(0.45, 0.65, 1.7), 0.05),
      this.tube(V(-0.85, 0.7, -1.95), V(0.85, 0.7, -1.95), 0.06),
      this.tube(V(-0.85, 0.7, -1.95), V(-0.55, 0.7, -1.4), 0.05),
      this.tube(V(0.85, 0.7, -1.95), V(0.55, 0.7, -1.4), 0.05),
    );
    // suspension arms
    for (const x of [-1, 1]) {
      for (const z of [1.35, -1.35]) {
        cage.push(
          this.tube(V(x * 0.45, 0.62, z + 0.3), V(x * 0.92, 0.5, z), 0.035),
          this.tube(V(x * 0.45, 0.62, z - 0.3), V(x * 0.92, 0.5, z), 0.035),
          this.tube(V(x * 0.42, 1.02, z), V(x * 0.86, 0.55, z), 0.05),
        );
      }
    }
    this.addMerged(cage, frame);

    // springs
    const springs: BufferGeometry[] = [];
    for (const x of [-1, 1]) {
      for (const z of [1.35, -1.35]) {
        for (let i = 0; i < 6; i++) {
          const t = new TorusGeometry(0.085, 0.018, 6, 14);
          t.rotateX(Math.PI / 2);
          const k = i / 6;
          t.translate(x * (0.42 + 0.44 * k), 1.02 - 0.47 * k, z);
          springs.push(t);
        }
      }
    }
    this.addMerged(springs, new MeshStandardMaterial({ color: 0xff9f1c, metalness: 0.6, roughness: 0.35 }));

    // seats, engine, exhaust
    const seats: BufferGeometry[] = [];
    for (const x of [-0.3, 0.3]) {
      const a = new BoxGeometry(0.44, 0.12, 0.5);
      a.translate(x, 0.82, -0.15);
      const b = new BoxGeometry(0.44, 0.7, 0.14);
      b.rotateX(-0.22);
      b.translate(x, 1.17, -0.45);
      seats.push(a, b);
    }
    const dash = new BoxGeometry(1.1, 0.14, 0.2);
    dash.translate(0, 1.02, 0.62);
    seats.push(dash);
    this.addMerged(seats, dark);
    const engine: BufferGeometry[] = [];
    const block = new BoxGeometry(0.8, 0.5, 0.55);
    block.translate(0, 0.95, -1.2);
    engine.push(block);
    for (let i = 0; i < 4; i++) {
      const c = new CylinderGeometry(0.11, 0.11, 0.2, 10);
      c.translate(-0.24 + (i % 2) * 0.48, 1.28, -1.05 - Math.floor(i / 2) * 0.28);
      engine.push(c);
    }
    for (const x of [-0.3, 0.3]) engine.push(this.tube(V(x, 0.95, -1.4), V(x * 1.2, 1.05, -2.0), 0.08));
    this.addMerged(engine, metal);
    this.exhaust = [V(0.36, 1.05, -2.02), V(-0.36, 1.05, -2.02)];

    // fenders
    const fenders: BufferGeometry[] = [];
    for (const x of [-1, 1]) {
      for (const z of [1.35, -1.35]) {
        const f = new CylinderGeometry(0.66, 0.66, 0.5, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76);
        f.rotateZ(Math.PI / 2);
        f.rotateX(z > 0 ? 0.1 : -0.1);
        f.translate(x * 1.0, 0.5, z);
        fenders.push(f);
      }
    }
    const fm = this.makePaint(color);
    fm.side = DoubleSide;
    this.addMerged(fenders, fm);

    // steering wheel
    const sw = new TorusGeometry(0.16, 0.025, 8, 24);
    sw.rotateX(-0.35);
    sw.translate(0.3, 1.14, 0.45);
    this.addMerged([sw], dark);

    this.lamps([V(-0.45, 1.84, 0.33), V(-0.15, 1.84, 0.33), V(0.15, 1.84, 0.33), V(0.45, 1.84, 0.33), V(-0.42, 0.82, 2.08), V(0.42, 0.82, 2.08)], [V(-0.5, 0.9, -1.74), V(0.5, 0.9, -1.74)]);

    // antenna with flag
    const ant = new Group();
    const pole = new Mesh(new CylinderGeometry(0.012, 0.018, 1.6, 5), metal);
    pole.position.y = 0.8;
    const flag = new Mesh(new PlaneGeometry(0.46, 0.28), new MeshStandardMaterial({ color: 0x18d0c6, side: DoubleSide }));
    flag.position.set(0, 1.48, -0.24);
    flag.rotation.y = Math.PI / 2;
    ant.add(pole, flag);
    ant.position.set(-0.6, 1.0, -1.5);
    this.chassis.add(ant);
    this.antenna = ant;

    this.addWheels(0.48, 0.42, 1.06, 1.35, -1.35, 0xffb341);
  }

  private buildTruck(color: number) {
    const paint = this.makePaint(color);
    const dark = new MeshStandardMaterial({ color: 0x17181b, roughness: 0.55, metalness: 0.4 });
    const metal = new MeshStandardMaterial({ color: 0xbfc3ca, metalness: 1, roughness: 0.3 });
    const glass = new MeshPhysicalMaterial({ color: 0x0b1420, metalness: 0.6, roughness: 0.04, transparent: true, opacity: 0.82 });

    const lower = new Shape();
    lower.moveTo(-2.3, 0.82);
    lower.lineTo(-2.32, 1.62);
    lower.lineTo(1.0, 1.62);
    lower.quadraticCurveTo(2.0, 1.56, 2.3, 1.42);
    lower.lineTo(2.38, 0.82);
    lower.lineTo(2.18, 0.8);
    lower.absarc(1.5, 0.55, 0.68, 0.36, Math.PI - 0.36, false);
    lower.lineTo(-0.86, 0.8);
    lower.absarc(-1.5, 0.55, 0.68, 0.36, Math.PI - 0.36, false);
    lower.closePath();
    const lg = new ExtrudeGeometry(lower, { depth: 1.86, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 3, curveSegments: 16 });
    lg.rotateY(-Math.PI / 2);
    lg.translate(0.93, 0, 0);
    this.addMerged([lg], paint);

    const cab = new Shape();
    cab.moveTo(-0.75, 1.6);
    cab.lineTo(-0.66, 2.34);
    cab.quadraticCurveTo(-0.6, 2.46, -0.45, 2.46);
    cab.lineTo(0.48, 2.46);
    cab.quadraticCurveTo(0.6, 2.45, 0.7, 2.35);
    cab.lineTo(1.22, 1.6);
    cab.closePath();
    const cg = new ExtrudeGeometry(cab, { depth: 1.68, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 });
    cg.rotateY(-Math.PI / 2);
    cg.translate(0.84, 0, 0);
    this.addMerged([cg], paint);

    const win = new Shape();
    win.moveTo(-0.55, 1.72);
    win.lineTo(-0.49, 2.28);
    win.lineTo(0.55, 2.28);
    win.lineTo(0.97, 1.72);
    win.closePath();
    const wg = new ExtrudeGeometry(win, { depth: 1.82, bevelEnabled: false });
    wg.rotateY(-Math.PI / 2);
    wg.translate(0.91, 0, 0);
    this.addMerged([wg], glass);
    // windshield
    const shield = new PlaneGeometry(1.52, 0.82);
    shield.rotateX(-0.6);
    shield.translate(0, 2.02, 1.04);
    this.addMerged([shield], glass);
    const rear = new PlaneGeometry(1.4, 0.5);
    rear.rotateY(Math.PI);
    rear.translate(0, 2.05, -0.82);
    this.addMerged([rear], glass);

    const trims: BufferGeometry[] = [];
    const b = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const g = new BoxGeometry(w, h, d);
      g.translate(x, y, z);
      trims.push(g);
    };
    b(1.3, 0.42, 0.1, 0, 1.16, 2.43); // grille
    b(2.16, 0.3, 0.3, 0, 0.82, 2.42); // front bumper
    b(2.16, 0.26, 0.24, 0, 0.84, -2.38);
    b(2.1, 0.08, 0.5, 0, 0.66, 0.02); // side steps under
    for (const x of [-1.04, 1.04]) b(0.22, 0.08, 1.7, x, 0.72, 0.02);
    b(1.7, 0.08, 0.08, 0, 1.68, -2.25);
    for (const x of [-0.92, 0.92]) b(0.08, 0.08, 1.45, x, 1.68, -1.55);
    // fender flares
    for (const x of [-1.02, 1.02]) {
      for (const z of [1.5, -1.5]) {
        const t = new TorusGeometry(0.69, 0.09, 6, 22, Math.PI * 0.82);
        t.rotateZ(Math.PI * 0.09);
        t.rotateY(Math.PI / 2);
        t.translate(x, 0.55, z);
        trims.push(t);
      }
    }
    // roof rack
    for (const x of [-0.7, 0.7]) b(0.05, 0.05, 1.2, x, 2.62, -0.08);
    for (const z of [-0.6, 0.45]) b(1.46, 0.05, 0.05, 0, 2.62, z);
    for (const x of [-0.7, 0.7]) for (const z of [-0.6, 0.45]) b(0.05, 0.12, 0.05, x, 2.55, z);
    b(1.3, 0.14, 0.12, 0, 2.68, 0.55);
    this.addMerged(trims, dark);

    const bars: BufferGeometry[] = [];
    for (let i = -5; i <= 5; i++) {
      const g = new BoxGeometry(0.035, 0.36, 0.04);
      g.translate(i * 0.11, 1.16, 2.49);
      bars.push(g);
    }
    bars.push(this.tube(new Vector3(-0.9, 0.82, 2.6), new Vector3(0.9, 0.82, 2.6), 0.06));
    bars.push(this.tube(new Vector3(-0.55, 0.82, 2.6), new Vector3(-0.5, 1.45, 2.55), 0.045));
    bars.push(this.tube(new Vector3(0.55, 0.82, 2.6), new Vector3(0.5, 1.45, 2.55), 0.045));
    bars.push(this.tube(new Vector3(-0.5, 1.45, 2.55), new Vector3(0.5, 1.45, 2.55), 0.045));
    this.addMerged(bars, metal);

    const spare = this.makeWheel(0.46, 0.34, 0x888c94);
    spare.rotation.z = Math.PI / 2;
    spare.position.set(0, 1.82, -1.55);
    this.chassis.add(spare);

    this.lamps(
      [new Vector3(-0.82, 1.22, 2.44), new Vector3(0.82, 1.22, 2.44), new Vector3(-0.45, 2.68, 0.62), new Vector3(-0.15, 2.68, 0.62), new Vector3(0.15, 2.68, 0.62), new Vector3(0.45, 2.68, 0.62)],
      [new Vector3(-0.86, 1.36, -2.41), new Vector3(0.86, 1.36, -2.41)],
    );
    this.exhaust = [new Vector3(0.6, 0.62, -2.45), new Vector3(-0.6, 0.62, -2.45)];
    this.addWheels(0.55, 0.45, 1.05, 1.5, -1.5, 0x9aa0aa);
  }

  addHeadlightBeams() {
    for (const x of [-0.6, 0.6]) {
      const s = new SpotLight(0xfff2d6, 0, 75, 0.5, 0.75, 1.25);
      s.position.set(x, this.spec.kind === "truck" ? 1.3 : 0.75, this.spec.kind === "gt" ? 2.3 : 2.45);
      const target = new Object3D();
      target.position.set(x * 1.6, -0.2, 22);
      this.chassis.add(s, target);
      s.target = target;
      this.spots.push(s);
    }
    this.lightsOn = null;
  }

  setColor(color: number) {
    for (const p of this.paint) p.color.setHex(color);
  }

  apply(state: VisualState) {
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      w.steer.rotation.y = w.front ? -state.steer : 0;
      w.spin.rotation.x = state.wheelAngle;
      w.steer.position.y = w.baseY + (state.compress[i] ?? 0);
    }
    this.chassis.rotation.z = state.bodyRoll;
    this.chassis.rotation.x = state.bodyPitch;
    if (this.antenna) this.antenna.rotation.x = -state.bodyPitch * 8 + Math.sin(state.time * 9) * 0.03;
    if (this.lightsOn !== state.headlights || this.braking !== state.braking) {
      this.lightsOn = state.headlights;
      this.braking = state.braking;
      for (const h of this.head) h.emissiveIntensity = state.headlights ? 3.2 : 0.5;
      for (const b of this.brake) b.emissiveIntensity = state.braking ? 4 : state.headlights ? 1.2 : 0.35;
      for (const s of this.spots) s.intensity = state.headlights ? 85 : 0;
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const p of this.paint) p.dispose();
  }
}

export function makeSphereMarker() {
  return new SphereGeometry(1, 8, 6);
}
