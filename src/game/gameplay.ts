import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Shape,
  TorusGeometry,
  Vector3,
  Color,
  CatmullRomCurve3,
} from "three";
import type { Game } from "./game";
import { AIDriver, Path } from "./vehicles/ai";
import { Vehicle } from "./vehicles/physics";
import { CarVisual } from "./vehicles/models";
import { CARS } from "./config";
import { BOARDS, DRIFT_ZONES, EVENTS, SPEED_TRAPS, STARS, type EventDef } from "./world/layout";
import { canvasTexture } from "./world/textures";
import { arabic, drawEmblem, sunsetGradient } from "./world/brand";
import { clamp, dist2, mulberry32 } from "./math";
import { levelOf } from "./save";

export interface Racer {
  name: string;
  car: Vehicle;
  visual: CarVisual;
  ai: AIDriver | null;
  cp: number;
  lap: number;
  progress: number;
  finished: number | null;
}

export interface RaceState {
  def: EventDef;
  path: Path;
  checkpoints: { x: number; z: number; tx: number; tz: number; s: number }[];
  racers: Racer[];
  phase: "countdown" | "running" | "finished";
  countdown: number;
  time: number;
  position: number;
  wrongWay: number;
}

export interface RaceResult {
  eventId: string;
  name: string;
  position: number;
  total: number;
  time: number;
  best: number;
  credits: number;
  xp: number;
  standings: { name: string; time: number | null; player: boolean }[];
}

interface Traffic {
  car: Vehicle;
  visual: CarVisual;
  ai: AIDriver;
  path: Path;
  s: number;
  speed: number;
  lane: number;
  sim: boolean;
  near: number;
}

const RIVALS = ["سيف", "ليلى", "فهد", "نورة", "طارق", "ريم", "ماجد", "سلمى"];

export class Gameplay {
  group = new Group();
  traffic: Traffic[] = [];
  race: RaceState | null = null;
  chain = { points: 0, mult: 1, timer: 0, label: "", types: new Set<string>() };
  private stars: { m: Group; id: number; x: number; z: number; y: number }[] = [];
  private boards: { m: Group; id: number; x: number; z: number; alive: boolean }[] = [];
  private traps: { id: string; name: string; x: number; z: number; tx: number; tz: number; side: number; stars: [number, number, number]; cool: number }[] = [];
  private zones: { def: (typeof DRIFT_ZONES)[number]; path: Path; inside: boolean; score: number; out: number; hw: number }[] = [];
  private markers = new Group();
  private nextMarker!: Group;
  private afterMarker!: Group;
  private guide!: InstancedMesh;
  private skillAcc = { speed: 0, off: 0 };

  constructor(private game: Game) {}

  // ---------------------------------------------------------------- world setup
  build() {
    this.buildStars();
    this.buildBoards();
    this.buildTraps();
    this.buildZones();
    this.buildMarkers();
    this.buildTraffic();
    return this.group;
  }

  private buildStars() {
    const shape = new Shape();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 === 0 ? 1 : 0.62;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const geo = new ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
    geo.translate(0, 0, -0.11);
    const gold = new MeshStandardMaterial({ color: 0xffc63a, metalness: 1, roughness: 0.22, emissive: 0xff8a00, emissiveIntensity: 1.4 });
    const beamMat = new MeshBasicMaterial({ color: 0xffb030, transparent: true, opacity: 0.16, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const beam = new CylinderGeometry(0.35, 0.9, 40, 12, 1, true);
    beam.translate(0, 20, 0);
    STARS.forEach(([x, z], id) => {
      if (this.game.profile.stars.includes(id)) return;
      const y = this.game.world.height(x, z) + 1.5;
      const g = new Group();
      const m = new Mesh(geo, gold);
      g.add(m);
      const b = new Mesh(beam, beamMat);
      g.add(b);
      g.position.set(x, y, z);
      this.group.add(g);
      this.stars.push({ m: g, id, x, z, y });
    });
  }

  private buildBoards() {
    const tex = canvasTexture(256, 160, (g, w, h) => {
      g.fillStyle = "#0b1530";
      g.fillRect(0, 0, w, h);
      g.fillStyle = sunsetGradient(g, 0, w);
      g.fillRect(0, 0, w, 12);
      g.fillRect(0, h - 12, w, 12);
      drawEmblem(g, 56, h / 2, 40);
      arabic(g, "مكافأة", w * 0.66, h * 0.36, 34, "#ffffff");
      arabic(g, "XP 1000", w * 0.66, h * 0.66, 38, "#ffc65c");
    });
    const face = new MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.6 });
    const post = new MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.9 });
    BOARDS.forEach(([x, z, yaw], id) => {
      if (this.game.profile.boards.includes(id)) return;
      const hit = this.game.world.roads.nearest(x, z, 30);
      let px = x;
      let pz = z;
      if (hit && hit.dist < hit.road.halfW + 3) {
        const p = hit.road.samples[hit.i];
        const off = hit.road.halfW + 3.5;
        px = p.x - p.tz * off;
        pz = p.z + p.tx * off;
      }
      const g = new Group();
      const panel = new Mesh(new BoxGeometry(3, 1.9, 0.16), [post, post, post, post, face, face]);
      panel.position.y = 2.1;
      panel.castShadow = true;
      g.add(panel);
      for (const s of [-1.1, 1.1]) {
        const p = new Mesh(new CylinderGeometry(0.09, 0.09, 1.4, 6), post);
        p.position.set(s, 0.6, 0);
        g.add(p);
      }
      g.position.set(px, this.game.world.height(px, pz), pz);
      g.rotation.y = yaw;
      this.group.add(g);
      this.boards.push({ m: g, id, x: px, z: pz, alive: true });
    });
  }

  private buildTraps() {
    const metal = new MeshStandardMaterial({ color: 0x2b2f38, metalness: 0.8, roughness: 0.35 });
    const lens = new MeshBasicMaterial({ color: new Color(0.2, 4, 3.8) });
    for (const t of SPEED_TRAPS) {
      const hit = this.game.world.roads.nearest(t.x, t.z, 60);
      if (!hit) continue;
      const p = hit.road.samples[hit.i];
      const g = new Group();
      const hw = hit.road.halfW + 1.6;
      for (const s of [-1, 1]) {
        const pole = new Mesh(new CylinderGeometry(0.16, 0.2, 6.4, 8), metal);
        pole.position.set(s * hw, 3.2, 0);
        pole.castShadow = true;
        g.add(pole);
        this.game.world.colliders.add({ x: p.x - p.tz * hw * s, z: p.z + p.tx * hw * s, r: 0.35 });
      }
      const bar = new Mesh(new BoxGeometry(hw * 2, 0.3, 0.3), metal);
      bar.position.y = 6.3;
      g.add(bar);
      for (const s of [-3, 3]) {
        const cam = new Mesh(new BoxGeometry(0.6, 0.4, 0.5), metal);
        cam.position.set(s, 6.0, 0);
        const l = new Mesh(new CylinderGeometry(0.12, 0.12, 0.54, 10), lens);
        l.rotation.x = Math.PI / 2;
        l.position.set(s, 6.0, 0);
        g.add(cam, l);
      }
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = Math.atan2(p.tx, p.tz);
      this.group.add(g);
      this.traps.push({ id: t.id, name: t.name, x: p.x, z: p.z, tx: p.tx, tz: p.tz, side: 0, stars: t.stars, cool: 0 });
    }
  }

  private buildZones() {
    const tex = canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = "#3a0f3f";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#ffc65c";
      g.lineWidth = 10;
      g.strokeRect(5, 5, w - 10, h - 10);
      arabic(g, "منطقة انجراف", w / 2, h / 2, 60, "#ffffff");
    });
    const banner = new MeshBasicMaterial({ map: tex, side: DoubleSide });
    const pole = new MeshStandardMaterial({ color: 0xd9d9d9, metalness: 0.7, roughness: 0.3 });
    for (const def of DRIFT_ZONES) {
      const road = this.game.world.roads.roads.find((r) => r.def.id === def.road)!;
      const i0 = road.nearestIndex(def.from[0], def.from[1]);
      const i1 = road.nearestIndex(def.to[0], def.to[1]);
      const pts: { x: number; z: number }[] = [];
      const n = road.samples.length;
      for (let i = i0; ; i = (i + 1) % n) {
        pts.push(road.samples[i]);
        if (i === i1 || pts.length > n) break;
      }
      const path = new Path(pts, false);
      this.zones.push({ def, path, inside: false, score: 0, out: 0, hw: road.halfW });
      for (const i of [i0, i1]) {
        const p = road.samples[i];
        const g = new Group();
        const off = road.halfW + 2.2;
        for (const s of [-1, 1]) {
          const post = new Mesh(new CylinderGeometry(0.09, 0.09, 5, 6), pole);
          post.position.set(s * off, 2.5, 0);
          g.add(post);
          const flag = new Mesh(new PlaneGeometry(2.6, 0.65), banner);
          flag.position.set(s * off, 5.0, 0);
          g.add(flag);
          this.game.world.colliders.add({ x: p.x - p.tz * off * s, z: p.z + p.tx * off * s, r: 0.2 });
        }
        g.position.set(p.x, p.y, p.z);
        g.rotation.y = Math.atan2(p.tx, p.tz);
        this.group.add(g);
      }
    }
  }

  private gate(color: number, width: number) {
    const g = new Group();
    const mat = new MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const beam = new CylinderGeometry(0.45, 0.45, 14, 16, 1, true);
    beam.translate(0, 7, 0);
    for (const s of [-1, 1]) {
      const m = new Mesh(beam, mat);
      m.position.x = (s * width) / 2;
      g.add(m);
    }
    const arc = new Mesh(new TorusGeometry(width / 2, 0.16, 8, 48, Math.PI), mat);
    arc.scale.y = 0.55;
    arc.position.y = 3.2;
    g.add(arc);
    g.userData.mat = mat;
    return g;
  }

  private buildMarkers() {
    this.nextMarker = this.gate(0x19f0e0, 17);
    this.afterMarker = this.gate(0xffa030, 17);
    const shape = new Shape();
    shape.moveTo(0, 0.9);
    shape.lineTo(1.3, -0.3);
    shape.lineTo(1.3, -0.9);
    shape.lineTo(0, 0.3);
    shape.lineTo(-1.3, -0.9);
    shape.lineTo(-1.3, -0.3);
    shape.closePath();
    const geo = new BufferGeometry();
    const pts = shape.getPoints();
    const pos: number[] = [];
    const tri = [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 4],
      [0, 4, 5],
    ];
    for (const t of tri) for (const i of t) pos.push(pts[i].x, 0, pts[i].y);
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    const mat = new MeshBasicMaterial({ color: 0x20e8da, transparent: true, opacity: 0.6, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -40, polygonOffsetUnits: -40 });
    this.guide = new InstancedMesh(geo, mat, 24);
    this.guide.frustumCulled = false;
    this.guide.renderOrder = 3;
    this.markers.add(this.nextMarker, this.afterMarker, this.guide);
    this.markers.visible = false;
    this.group.add(this.markers);
  }

  private buildTraffic() {
    const hw = this.game.world.roads.roads.find((r) => r.def.id === "highway")!;
    const fwd = new Path(hw.samples, true);
    const back = new Path(hw.samples.slice().reverse(), true);
    const colors = [0xe9e6df, 0x8a9099, 0x2f4466, 0xc2b08a, 0x6b1a22, 0x233b33, 0x111216, 0xcfd3d8, 0x0d5f63, 0xd97b1f];
    const rnd = mulberry32(404);
    const spec = { ...CARS[0], topSpeed: 45, accel: 6 };
    for (let k = 0; k < 10; k++) {
      const path = k % 2 === 0 ? fwd : back;
      const car = new Vehicle(spec);
      const visual = new CarVisual(this.game.assets, spec, colors[k], true);
      const s = (k / 10) * path.length + rnd() * 80;
      const lane = 3.7;
      const ai = new AIDriver(car, path, lane, 0.9);
      this.group.add(visual.root);
      this.traffic.push({ car, visual, ai, path, s, speed: 20 + rnd() * 10, lane, sim: false, near: 99 });
    }
  }

  setCollectiblesVisible(on: boolean) {
    for (const s of this.stars) s.m.visible = on;
    for (const b of this.boards) b.m.visible = on && b.alive;
  }

  setTrafficEnabled(on: boolean) {
    for (const t of this.traffic) t.visual.root.visible = on;
  }

  // ---------------------------------------------------------------- races
  private eventPath(def: EventDef): { path: Path; closed: boolean } {
    const roads = this.game.world.roads;
    if (def.freePath) {
      const curve = new CatmullRomCurve3(def.freePath.map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal");
      const n = Math.round(curve.getLength() / 3);
      return { path: new Path(curve.getSpacedPoints(n), false), closed: false };
    }
    const pts: { x: number; z: number }[] = [];
    let closed = false;
    for (const seg of def.segments!) {
      const road = roads.roads.find((r) => r.def.id === seg.road)!;
      const n = road.samples.length;
      const i0 = road.nearestIndex(seg.from[0], seg.from[1]);
      let i1 = road.nearestIndex(seg.to[0], seg.to[1]);
      const full = road.def.closed && Math.abs(i0 - i1) < 3;
      if (full) {
        closed = true;
        i1 = (i0 + n - 1) % n;
      }
      for (let i = i0, k = 0; k <= n; i = road.def.closed ? (i + 1) % n : i + (i1 >= i0 ? 1 : -1), k++) {
        pts.push(road.samples[i]);
        if (i === i1) break;
      }
    }
    return { path: new Path(pts, closed), closed };
  }

  startRace(id: string) {
    const def = EVENTS.find((e) => e.id === id)!;
    this.cleanupRace();
    const { path, closed } = this.eventPath(def);
    const spacing = 85;
    const checkpoints: RaceState["checkpoints"] = [];
    const startS = closed ? 0 : 30;
    const end = closed ? path.length : path.length - 6;
    const count = Math.max(2, Math.round((end - startS) / spacing));
    for (let k = 1; k <= count; k++) {
      const s = startS + ((end - startS) * k) / count;
      const p = path.at(s);
      checkpoints.push({ x: p.x, z: p.z, tx: p.tx, tz: p.tz, s });
    }
    const racers: Racer[] = [];
    const total = def.opponents + 1;
    const playerSlot = Math.min(3, total - 1);
    const paint = [0x1038c8, 0x00a3a0, 0xffb000, 0xe8e6e0, 0x7a14b8, 0x0b7a48, 0xd9143a, 0x222226];
    let rival = 0;
    for (let slot = 0; slot < total; slot++) {
      const row = Math.floor(slot / 2);
      const lane = slot % 2 === 0 ? -3.2 : 3.2;
      const s = closed ? -7 - row * 9 - (slot % 2) * 3 : startS - 4 - row * 8 - (slot % 2) * 2;
      const p = path.at(s);
      const x = p.x - p.tz * lane;
      const z = p.z + p.tx * lane;
      const yaw = Math.atan2(p.tx, p.tz);
      const y = this.game.world.height(x, z);
      if (slot === playerSlot) {
        const car = this.game.player;
        car.teleport(x, y, z, yaw);
        racers.push({ name: "أنت", car, visual: this.game.playerVisual, ai: null, cp: 0, lap: 0, progress: 0, finished: null });
        continue;
      }
      const offroad = def.id === "dunes";
      let spec = CARS[0];
      if (offroad) spec = rival % 2 ? CARS[1] : CARS[2];
      else if (def.id === "neon" && rival % 3 === 0) spec = CARS[3];
      const car = new Vehicle({ ...spec, topSpeed: spec.topSpeed * (offroad ? 1.0 : 0.95) });
      const visual = new CarVisual(this.game.assets, spec, paint[rival % paint.length], spec.kind === "gt");
      this.group.add(visual.root);
      car.teleport(x, y, z, yaw);
      const skill = 0.86 + (rival / Math.max(1, def.opponents - 1)) * 0.14 + (def.id === "neon" ? 0.03 : 0);
      const ai = new AIDriver(car, path, lane * 0.55, skill);
      racers.push({ name: RIVALS[rival % RIVALS.length], car, visual, ai, cp: 0, lap: 0, progress: 0, finished: null });
      rival++;
    }
    this.race = { def, path, checkpoints, racers, phase: "countdown", countdown: 3.999, time: 0, position: playerSlot + 1, wrongWay: 0 };
    this.markers.visible = true;
    this.setTrafficEnabled(false);
    this.placeGates();
    for (const r of racers) this.applyVisual(r.car, r.visual, 0);
  }

  cleanupRace() {
    if (!this.race) return;
    for (const r of this.race.racers) if (r.ai) r.visual.dispose();
    this.race = null;
    this.markers.visible = false;
    this.setTrafficEnabled(this.game.profile.settings.traffic);
  }

  private placeGates() {
    const race = this.race!;
    const me = race.racers.find((r) => !r.ai)!;
    const n = race.checkpoints.length;
    const lastLap = me.lap === race.def.laps - 1;
    const set = (g: Group, i: number, visible: boolean) => {
      g.visible = visible;
      if (!visible) return;
      const c = race.checkpoints[i % n];
      g.position.set(c.x, this.game.world.height(c.x, c.z), c.z);
      g.rotation.y = Math.atan2(c.tx, c.tz);
    };
    set(this.nextMarker, me.cp, true);
    const finalGate = lastLap && me.cp === n - 1;
    (this.nextMarker.userData.mat as MeshBasicMaterial).color.set(finalGate ? 0xffffff : 0x19f0e0);
    set(this.afterMarker, me.cp + 1, !(lastLap && me.cp >= n - 1));
  }

  private updateGuide(me: Racer) {
    const race = this.race!;
    const path = race.path;
    const near = path.nearest(me.car.pos.x, me.car.pos.z);
    const s0 = path.points[near.i].s;
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    for (let k = 0; k < 24; k++) {
      const s = Math.floor(s0 / 9) * 9 + 14 + k * 9;
      if (!path.closed && s > path.length) {
        m.makeScale(0, 0, 0);
        this.guide.setMatrixAt(k, m);
        continue;
      }
      const p = path.at(s);
      q.setFromAxisAngle(up, Math.atan2(p.tx, p.tz));
      const fade = 1 - k / 26;
      m.compose(new Vector3(p.x, this.game.world.height(p.x, p.z) + 0.12, p.z), q, new Vector3(fade, 1, fade));
      this.guide.setMatrixAt(k, m);
    }
    this.guide.instanceMatrix.needsUpdate = true;
  }

  private updateRace(dt: number) {
    const race = this.race!;
    const game = this.game;
    const me = race.racers.find((r) => !r.ai)!;
    if (race.phase === "countdown") {
      const before = Math.ceil(race.countdown);
      race.countdown -= dt;
      const after = Math.ceil(race.countdown);
      if (after !== before && after > 0 && after <= 3) {
        game.audio.ui("count");
        game.hud.countdown = String(after);
      }
      if (race.countdown <= 0) {
        race.phase = "running";
        game.audio.ui("go");
        game.hud.countdown = "انطلق!";
        setTimeout(() => {
          if (game.hud.countdown === "انطلق!") game.hud.countdown = "";
        }, 1000);
      }
      return;
    }
    race.time += dt;
    const n = race.checkpoints.length;
    for (const r of race.racers) {
      const c = race.checkpoints[r.cp];
      const dx = r.car.pos.x - c.x;
      const dz = r.car.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const along = dx * c.tx + dz * c.tz;
      const lat = Math.abs(-dx * c.tz + dz * c.tx);
      if (d < 15 || (along > 0 && along < 30 && lat < 24)) {
        r.cp++;
        if (!r.ai) game.audio.tone(1320, 0.12, 0.08, "triangle");
        if (r.cp >= n) {
          r.cp = 0;
          r.lap++;
          if (!r.ai && r.lap < race.def.laps) game.notify({ title: `اللفة ${r.lap + 1} / ${race.def.laps}`, kind: "info" });
          if (r.lap >= race.def.laps && r.finished === null) {
            r.finished = race.time;
            if (!r.ai) this.finishRace();
          }
        }
        if (!r.ai) this.placeGates();
      }
      const nc = race.checkpoints[r.cp];
      r.progress = (r.lap * n + r.cp) * 85 - Math.hypot(r.car.pos.x - nc.x, r.car.pos.z - nc.z);
    }
    const sorted = race.racers.slice().sort((a, b) => {
      if (a.finished !== null && b.finished !== null) return a.finished - b.finished;
      if (a.finished !== null) return -1;
      if (b.finished !== null) return 1;
      return b.progress - a.progress;
    });
    race.position = sorted.indexOf(me) + 1;

    // wrong way detection
    const near = race.path.nearest(me.car.pos.x, me.car.pos.z);
    const p = race.path.points[near.i];
    const ahead = race.path.at(p.s + 3);
    const dot = me.car.vel.x * ahead.tx + me.car.vel.z * ahead.tz;
    if (dot < -6) race.wrongWay += dt;
    else race.wrongWay = Math.max(0, race.wrongWay - dt * 3);
    this.updateGuide(me);
  }

  private finishRace() {
    const race = this.race!;
    race.phase = "finished";
    const me = race.racers.find((r) => !r.ai)!;
    const position = race.racers.filter((r) => r.finished !== null && r.finished <= me.finished!).length;
    race.position = position;
    const def = race.def;
    const mult = [1, 0.7, 0.5, 0.35, 0.25, 0.2, 0.15, 0.1][position - 1] ?? 0.1;
    const credits = Math.round(def.reward * mult);
    const xp = Math.round(def.reward * mult * 0.5) + 500;
    const prevBest = this.game.profile.best[def.id];
    const time = me.finished!;
    if (!prevBest || time < prevBest) this.game.profile.best[def.id] = time;
    this.game.addRewards(xp, credits);
    this.markers.visible = false;
    if (position === 1) this.game.celebrate(6);
    this.game.audio.play("applause", 0.8);
    this.game.audio.ui("reward");
    this.game.hud.countdown = position === 1 ? "فزت!" : "انتهى السباق";
    const standings = race.racers
      .slice()
      .sort((a, b) => (a.finished ?? 1e9) - (b.finished ?? 1e9) || b.progress - a.progress)
      .map((r) => ({ name: r.name, time: r.finished, player: !r.ai }));
    setTimeout(() => {
      this.game.hud.countdown = "";
      this.game.showResults({ eventId: def.id, name: def.name, position, total: race.racers.length, time, best: this.game.profile.best[def.id], credits, xp, standings });
    }, 2600);
  }

  // ---------------------------------------------------------------- skills
  skill(type: string, label: string, points: number) {
    if (this.chain.points <= 0) this.chain.types.clear();
    this.chain.points += points;
    this.chain.types.add(type);
    this.chain.label = label;
    this.chain.timer = 3.2;
    this.chain.mult = clamp(this.chain.types.size + Math.floor(this.chain.points / 6000), 1, 6);
  }

  private bankChain() {
    const c = this.chain;
    if (c.points < 50) {
      c.points = 0;
      return;
    }
    const total = Math.round(c.points * c.mult);
    this.game.addRewards(Math.round(total / 8), Math.round(total / 30));
    this.game.hud.banked = { value: total, t: performance.now() };
    c.points = 0;
    c.mult = 1;
    c.types.clear();
  }

  resetChain() {
    this.chain.points = 0;
    this.chain.mult = 1;
    this.chain.types.clear();
    this.skillAcc.speed = this.skillAcc.off = 0;
  }

  breakChain() {
    if (this.chain.points > 300) {
      this.game.notify({ title: "انقطعت سلسلة المهارة", kind: "warn" });
      this.game.audio.ui("error");
    }
    this.chain.points = 0;
    this.chain.mult = 1;
    this.chain.types.clear();
  }

  private updateSkills(dt: number) {
    const car = this.game.player;
    const v = car.absSpeed;
    if (car.drifting && v > 10) this.skill("drift", "انجراف", Math.abs(car.slip) * v * dt * 14);
    this.skillAcc.speed += v > Math.min(62, car.spec.topSpeed * 0.86) && !car.airborne ? dt : -this.skillAcc.speed;
    if (this.skillAcc.speed > 1.5) this.skill("speed", "سرعة خاطفة", dt * v * 2.2);
    this.skillAcc.off += car.surface !== "road" && car.surface !== "dirt" && v > 22 ? dt : -this.skillAcc.off;
    if (this.skillAcc.off > 1) this.skill("offroad", "طرق وعرة", dt * v * 2.5);
    if (this.chain.points > 0) {
      this.chain.timer -= dt;
      if (this.chain.timer <= 0) this.bankChain();
    }
  }

  // ---------------------------------------------------------------- traffic & collisions
  private placeTraffic(t: Traffic) {
    const p = t.path.at(t.s);
    const x = p.x - p.tz * t.lane;
    const z = p.z + p.tx * t.lane;
    const y = this.game.world.height(x, z);
    t.car.teleport(x, y, z, Math.atan2(p.tx, p.tz));
    t.car.speed = t.speed;
    t.car.vel.set(p.tx * t.speed, 0, p.tz * t.speed);
    t.car.wheelAngle = (t.s / 0.385) % (Math.PI * 2);
  }

  private updateTraffic(dt: number, camX: number, camZ: number) {
    if (!this.game.profile.settings.traffic || this.race) return;
    const player = this.game.player;
    const night = this.game.presetName === "night";
    for (const t of this.traffic) {
      const d = dist2(t.car.pos.x, t.car.pos.z, camX, camZ);
      const shouldSim = d < 170 && this.game.mode === "drive";
      if (!t.sim) {
        t.s += t.speed * dt;
        this.placeTraffic(t);
        if (shouldSim) {
          t.sim = true;
          t.ai.idx = -1;
        }
      } else {
        const c = t.ai.update(dt, 1, t.speed);
        // yield to the player ahead
        const dx = player.pos.x - t.car.pos.x;
        const dz = player.pos.z - t.car.pos.z;
        const ahead = dx * Math.sin(t.car.yaw) + dz * Math.cos(t.car.yaw);
        const side = Math.abs(dx * Math.cos(t.car.yaw) - dz * Math.sin(t.car.yaw));
        if (ahead > 0 && ahead < 14 && side < 2.4) {
          c.throttle = 0;
          c.brake = t.car.speed > 3 ? 0.6 : 0;
        }
        t.car.step(dt, c, this.game.world);
        if (c.needsReset) {
          t.s = t.ai.progress;
          this.placeTraffic(t);
          t.ai.idx = -1;
        }
        if (d > 220 || this.game.mode !== "drive") {
          t.s = t.ai.progress;
          t.sim = false;
        }
        // near miss
        const dist = dist2(player.pos.x, player.pos.z, t.car.pos.x, t.car.pos.z);
        if (dist < 4.2 && dist > 2.3 && player.absSpeed > 24 && Math.abs(player.speed - t.car.speed * Math.cos(player.yaw - t.car.yaw)) > 14) t.near = Math.min(t.near, dist);
        else if (dist > 7 && t.near < 99) {
          if (performance.now() - this.game.lastImpact > 1500) {
            this.skill("near", "تفادٍ ماهر", 600);
            player.boost = Math.min(100, player.boost + 14);
            this.game.audio.noiseBurst(0.25, 1800, 0.15);
          }
          t.near = 99;
        }
      }
      t.visual.root.visible = d < 650;
      if (t.visual.root.visible) this.applyVisual(t.car, t.visual, this.game.time, night);
    }
  }

  applyVisual(car: Vehicle, visual: CarVisual, time: number, night = this.game.presetName === "night", steerAngle?: number) {
    visual.root.position.copy(car.pos);
    visual.root.rotation.set(car.pitch, car.yaw, car.roll);
    visual.apply({
      steer: steerAngle ?? car.steer * 0.45,
      wheelAngle: car.wheelAngle,
      compress: car.compress,
      bodyRoll: car.bodyRoll,
      bodyPitch: car.bodyPitch,
      braking: car.braking,
      headlights: night,
      time,
    });
  }

  private collidePair(a: Vehicle, b: Vehicle) {
    if (dist2(a.pos.x, a.pos.z, b.pos.x, b.pos.z) > 5.5 || Math.abs(a.pos.y - b.pos.y) > 2) return;
    for (const oa of [1.15, -1.15]) {
      for (const ob of [1.15, -1.15]) {
        const ax = a.pos.x + Math.sin(a.yaw) * oa;
        const az = a.pos.z + Math.cos(a.yaw) * oa;
        const bx = b.pos.x + Math.sin(b.yaw) * ob;
        const bz = b.pos.z + Math.cos(b.yaw) * ob;
        const dx = ax - bx;
        const dz = az - bz;
        const d = Math.hypot(dx, dz);
        if (d >= 2.05 || d < 1e-3) continue;
        const nx = dx / d;
        const nz = dz / d;
        const push = (2.05 - d) / 2;
        a.pos.x += nx * push;
        a.pos.z += nz * push;
        b.pos.x -= nx * push;
        b.pos.z -= nz * push;
        const rel = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
        if (rel < 0) {
          const j = -rel * 0.65;
          a.vel.x += nx * j;
          a.vel.z += nz * j;
          b.vel.x -= nx * j;
          b.vel.z -= nz * j;
          const player = a === this.game.player ? a : b === this.game.player ? b : null;
          if (player && -rel > 3) player.onImpact?.(-rel, (ax + bx) / 2, (az + bz) / 2);
        }
      }
    }
  }

  stepRacers(dt: number) {
    const race = this.race;
    if (!race || race.phase === "countdown") return;
    const me = race.racers.find((r) => !r.ai)!;
    for (const r of race.racers) {
      if (!r.ai) continue;
      const gap = me.progress - r.progress;
      const scale = 1 + clamp(gap / 450, -0.07, 0.13);
      const c = r.ai.update(dt, r.finished !== null ? 0.45 : scale);
      r.car.step(dt, c, this.game.world);
      if (c.needsReset) {
        const p = race.path.at(r.ai.progress + 6);
        r.car.teleport(p.x, this.game.world.height(p.x, p.z), p.z, Math.atan2(p.tx, p.tz));
        r.car.vel.set(p.tx * 15, 0, p.tz * 15);
        r.ai.idx = -1;
      }
    }
  }

  resolveCollisions() {
    const list: Vehicle[] = [this.game.player];
    if (this.race) for (const r of this.race.racers) if (r.ai) list.push(r.car);
    if (!this.race && this.game.profile.settings.traffic) for (const t of this.traffic) if (t.sim) list.push(t.car);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) this.collidePair(list[i], list[j]);
  }

  // ---------------------------------------------------------------- frame update
  update(dt: number) {
    const game = this.game;
    const car = game.player;
    const t = game.time;
    for (const s of this.stars) {
      s.m.children[0].rotation.y = t * 1.8 + s.id;
      s.m.children[0].position.y = Math.sin(t * 2 + s.id) * 0.25;
    }
    const cam = game.camera.position;
    this.updateTraffic(dt, cam.x, cam.z);
    if (this.race) {
      this.updateRace(dt);
      if (this.race) for (const r of this.race.racers) if (r.ai) this.applyVisual(r.car, r.visual, t);
    }
    if (game.mode !== "drive") return;
    this.updateSkills(dt);

    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i];
      if (dist2(car.pos.x, car.pos.z, s.x, s.z) < 3.6 && Math.abs(car.pos.y - s.y) < 4) {
        this.group.remove(s.m);
        this.stars.splice(i, 1);
        game.profile.stars.push(s.id);
        game.particles.pickup(s.x, s.y, s.z, new Color(5, 3, 0.6));
        game.audio.ui("star");
        game.notify({ title: "نجمة سراب!", sub: `${game.profile.stars.length} / ${STARS.length}  •  +500 XP`, kind: "star" });
        game.addRewards(500, 300);
      }
    }
    for (const b of this.boards) {
      if (!b.alive) continue;
      if (dist2(car.pos.x, car.pos.z, b.x, b.z) < 2.9 && car.absSpeed > 4) {
        b.alive = false;
        b.m.visible = false;
        game.profile.boards.push(b.id);
        game.particles.debris(b.x, b.m.position.y + 1, b.z, car.vel.x, car.vel.z);
        game.audio.crash(9);
        game.camRig.shake = 0.6;
        this.skill("smash", "تحطيم", 500);
        game.notify({ title: "لوحة المكافأة +1000 XP", sub: `${game.profile.boards.length} / ${BOARDS.length}`, kind: "good" });
        game.addRewards(1000, 0);
      }
    }
    for (const trap of this.traps) {
      trap.cool = Math.max(0, trap.cool - dt);
      const dx = car.pos.x - trap.x;
      const dz = car.pos.z - trap.z;
      const along = dx * trap.tx + dz * trap.tz;
      const lat = Math.abs(-dx * trap.tz + dz * trap.tx);
      if (lat < 10 && Math.abs(along) < 30) {
        const side = Math.sign(along);
        if (trap.side !== 0 && side !== trap.side && trap.cool <= 0 && car.absSpeed > 8) {
          trap.cool = 4;
          const kmh = Math.round(car.absSpeed * 3.6);
          const n = trap.stars.filter((v) => kmh >= v).length;
          const best = Math.max(game.profile.traps[trap.id] ?? 0, kmh);
          game.profile.traps[trap.id] = best;
          game.flash = 0.55;
          game.audio.tone(2400, 0.08, 0.12, "square");
          game.notify({ title: `${trap.name}: ${kmh} كم/س`, sub: `${"★".repeat(n)}${"☆".repeat(3 - n)}  الأفضل: ${best}`, kind: n ? "good" : "info" });
          if (n) this.skill("trap", "رادار", n * 700);
        }
        trap.side = side;
      } else trap.side = 0;
    }
    if (!this.race) {
      for (const z of this.zones) {
        const near = z.path.nearest(car.pos.x, car.pos.z);
        const inside = near.dist < z.hw + 6 && near.i > 0 && near.i < z.path.points.length - 1;
        if (inside && !z.inside && near.i < 14) {
          z.inside = true;
          z.score = 0;
          game.notify({ title: z.def.name, sub: "انجرف لجمع النقاط!", kind: "info" });
        } else if (inside && !z.inside && near.i > z.path.points.length - 14) {
          z.inside = true;
          z.score = 0;
          game.notify({ title: z.def.name, sub: "انجرف لجمع النقاط!", kind: "info" });
        }
        if (z.inside) {
          if (car.drifting) z.score += Math.abs(car.slip) * car.absSpeed * dt * 30;
          game.hud.zone = { name: z.def.name, score: Math.round(z.score), target: z.def.stars[0] };
          z.out = inside ? 0 : z.out + dt;
          const end = near.i <= 1 || near.i >= z.path.points.length - 2;
          if (z.out > 1.2 || (end && z.score > 200)) {
            z.inside = false;
            game.hud.zone = null;
            if (z.score > 150) {
              const n = z.def.stars.filter((v) => z.score >= v).length;
              const best = Math.max(game.profile.drifts[z.def.id] ?? 0, Math.round(z.score));
              game.profile.drifts[z.def.id] = best;
              game.notify({ title: `${z.def.name}: ${Math.round(z.score)}`, sub: `${"★".repeat(n)}${"☆".repeat(3 - n)}  الأفضل: ${best}`, kind: "good" });
              game.addRewards(Math.round(z.score / 4), n * 300);
              if (n) game.audio.ui("reward");
            }
          }
        }
      }
    }
    if (this.race && this.race.phase === "running") {
      this.nextMarker.children.forEach((c, i) => (c.scale.z = 1 + Math.sin(t * 5 + i) * 0.1));
    }
  }

  checkLevel(before: number) {
    const after = levelOf(this.game.profile.xp);
    if (after > before) {
      this.game.profile.credits += 2000;
      this.game.notify({ title: `المستوى ${after}!`, sub: "+2000 رصيد", kind: "big" });
      this.game.audio.ui("reward");
      this.game.celebrate(3);
    }
  }
}
