import { Vector3 } from "three";
import type { Game } from "./game";
import { Vehicle } from "./vehicles/physics";
import { CarVisual } from "./vehicles/models";
import { CARS, type CarSpec, type PresetName } from "./config";
import { Path } from "./vehicles/ai";
import { clamp, lerp, smoothstep } from "./math";
import { FESTIVAL, PODIUM, STAGE } from "./world/layout";

interface Actor {
  car: Vehicle;
  visual: CarVisual;
}

interface Shot {
  dur: number;
  preset: PresetName;
  caption: string;
  sub?: string;
  enter: () => void;
  update: (t: number, dt: number, p: number) => void;
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const ease = (p: number) => p * p * (3 - 2 * p);

/** Scripted, in-engine opening film. */
export class Cinematic {
  private shots: Shot[] = [];
  private index = -1;
  private time = 0;
  total = 0;
  elapsed = 0;
  private actors: Actor[] = [];
  private lastSkid = 0;
  done = false;

  constructor(private game: Game) {
    this.build();
    this.total = this.shots.reduce((s, x) => s + x.dur, 0);
  }

  private actor(spec: CarSpec, color: number, lite = false): Actor {
    const car = new Vehicle(spec);
    const visual = new CarVisual(this.game.assets, spec, color, lite);
    this.game.scene.add(visual.root);
    const a = { car, visual };
    this.actors.push(a);
    return a;
  }

  private clearActors() {
    for (const a of this.actors) a.visual.dispose();
    this.actors = [];
  }

  /** Put a car kinematically on the ground. */
  private place(a: Actor, x: number, z: number, yaw: number, speed: number, dt: number, steer = 0, lift = 0, pitchOverride?: number) {
    const w = this.game.world;
    const y = w.height(x, z);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const hF = w.height(x + fx * 1.4, z + fz * 1.4);
    const hB = w.height(x - fx * 1.4, z - fz * 1.4);
    const car = a.car;
    car.pos.set(x, y + lift, z);
    car.yaw = yaw;
    car.pitch = pitchOverride ?? Math.atan2(hB - hF, 2.8);
    car.roll = Math.atan2(w.height(x + fz * 0.95, z - fx * 0.95) - w.height(x - fz * 0.95, z + fx * 0.95), 1.9);
    car.wheelAngle += (speed * dt) / 0.385;
    car.steer = steer;
    this.game.gameplay.applyVisual(car, a.visual, this.game.time, this.game.presetName === "night", steer * 0.5);
  }

  private cam(pos: Vector3, look: Vector3, fov = 45) {
    const c = this.game.camera;
    c.position.copy(pos);
    const min = this.game.world.height(pos.x, pos.z) + 0.6;
    if (c.position.y < min) c.position.y = min;
    c.up.set(0, 1, 0);
    c.lookAt(look);
    if (c.fov !== fov) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
  }

  private build() {
    const game = this.game;
    const roads = () => game.world.roads.roads;

    // 1 — sea to desert flyover
    this.shots.push({
      dur: 7,
      preset: "sunset",
      caption: "حيث يلتقي البحرُ بالصحراء",
      enter: () => {},
      update: (_t, _dt, p) => {
        const e = ease(p);
        this.cam(v(lerp(-1150, -840, e), lerp(62, 26, e), lerp(420, 120, e)), v(lerp(-700, -440, e), lerp(10, 16, e), lerp(150, 250, e)), 50);
      },
    });

    // 2 — convoy on the coast highway
    let hwPath: Path;
    let base = 0;
    this.shots.push({
      dur: 7,
      preset: "day",
      caption: "طرقٌ لا تعرفُ النهاية",
      enter: () => {
        const hw = roads().find((r) => r.def.id === "highway")!;
        hwPath = new Path(hw.samples, true);
        base = hwPath.points[hw.nearestIndex(-697, -20)].s;
        const colors = [0xff5a0a, 0x00a3a0, 0xe8e6e0, 0x1038c8];
        colors.forEach((c, i) => this.actor(CARS[0], c, i > 0));
      },
      update: (t, dt) => {
        const speed = 46;
        this.actors.forEach((a, i) => {
          const s = base + t * speed - i * 8.5 - (i > 1 ? 2 : 0);
          const lane = (i % 2 === 0 ? 3.4 : -3.2) + Math.sin(t * 0.8 + i) * 0.5;
          const pt = hwPath.at(s);
          this.place(a, pt.x - pt.tz * lane, pt.z + pt.tx * lane, Math.atan2(pt.tx, pt.tz), speed, dt, Math.cos(t * 0.8 + i) * 0.05);
        });
        // a low camera car running ahead of the convoy, looking back at it
        const lead = this.actors[0].car.pos;
        const second = this.actors[1].car.pos;
        const ahead = hwPath.at(base + t * speed + lerp(13, 7, t / 7));
        const side = lerp(-4.5, 7.5, ease(clamp((t - 1) / 5.5, 0, 1)));
        const pos = v(ahead.x - ahead.tz * side, lead.y + lerp(0.9, 3.4, t / 7), ahead.z + ahead.tx * side);
        this.cam(pos, v((lead.x + second.x) / 2, lead.y + 0.6, (lead.z + second.z) / 2), 42);
      },
    });

    // 3 — dune jump in slow motion
    let jt = 0;
    this.shots.push({
      dur: 6.5,
      preset: "day",
      caption: "تحدَّ الكثبان",
      sub: "طِر فوقها",
      enter: () => {
        jt = 0;
        this.actor(CARS[1], 0xff5a0a);
        this.actor(CARS[2], 0x0b7a48);
      },
      update: (t, dt) => {
        const slow = t > 1.9 && t < 4.2 ? 0.32 : 1;
        jt += dt * slow;
        const speed = 30;
        const sx = 470;
        const sz = 150;
        const dirx = 0.92;
        const dirz = 0.39;
        const launch = 1.25;
        const a = this.actors[0];
        const x = sx + dirx * speed * jt;
        const z = sz + dirz * speed * jt;
        const air = jt - launch;
        let lift = 0;
        let pitch: number | undefined;
        if (air > 0) {
          const lx = sx + dirx * speed * launch;
          const lz = sz + dirz * speed * launch;
          const y0 = game.world.height(lx, lz) + 0.4;
          const y = y0 + 9 * air - 0.5 * 11 * air * air;
          lift = Math.max(0, y - game.world.height(x, z));
          if (lift > 0) pitch = clamp(-(9 - 11 * air) * 0.032, -0.32, 0.28);
        }
        this.place(a, x, z, Math.atan2(dirx, dirz), speed, dt * slow, 0, lift, pitch);
        const b = this.actors[1];
        const bj = jt - 0.55;
        this.place(b, sx - 4 + dirx * speed * bj + dirz * 7, sz + dirz * speed * bj - dirx * 7, Math.atan2(dirx, dirz), speed, dt * slow);
        if ((lift < 0.3 && Math.random() < 0.9) || (air > 0 && lift < 0.6)) {
          for (let k = 0; k < 2; k++) game.particles.dust(x - dirx * 2, a.car.pos.y, z - dirz * 2, dirx * 8, dirz * 8, game.dustColor, 1);
        }
        if (b.car.pos) game.particles.dust(b.car.pos.x - dirx * 2, b.car.pos.y, b.car.pos.z - dirz * 2, dirx * 8, dirz * 8, game.dustColor, 0.8);
        const lx = sx + dirx * speed * (launch + 0.85);
        const lz = sz + dirz * speed * (launch + 0.85);
        const cx = lx - dirz * 17 + dirx * 9;
        const cz = lz + dirx * 17 + dirz * 9;
        const ground = game.world.height(a.car.pos.x, a.car.pos.z);
        this.cam(v(cx, game.world.height(cx, cz) + 3.2, cz), v(a.car.pos.x, lerp(ground, a.car.pos.y, 0.55) + 0.6, a.car.pos.z), 46);
      },
    });

    // 4 — drift through the festival corner
    let circuit: Path;
    let s0 = 0;
    this.shots.push({
      dur: 7,
      preset: "sunset",
      caption: "انجرِف بأناقة",
      enter: () => {
        const c = roads().find((r) => r.def.id === "circuit")!;
        circuit = new Path(c.samples, true);
        s0 = circuit.points[c.nearestIndex(-385, 176)].s;
        this.actor(CARS[0], 0xb0060f);
      },
      update: (t, dt) => {
        const speed = 26;
        const a = this.actors[0];
        const s = s0 + t * speed;
        const pt = circuit.at(s);
        const ahead = circuit.at(s + 9);
        const turn = Math.atan2(Math.sin(Math.atan2(ahead.tx, ahead.tz) - Math.atan2(pt.tx, pt.tz)), Math.cos(Math.atan2(ahead.tx, ahead.tz) - Math.atan2(pt.tx, pt.tz)));
        const driftYaw = clamp(turn * 3.2, -0.75, 0.75) + Math.sin(t * 2.3) * 0.08;
        const yaw = Math.atan2(pt.tx, pt.tz) + driftYaw;
        this.place(a, pt.x, pt.z, yaw, speed * 1.5, dt, -driftYaw * 0.9);
        const drifting = Math.abs(driftYaw) > 0.12;
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        this.lastSkid += dt;
        for (const side of [-1, 1]) {
          const wx = a.car.pos.x - fx * 1.3 + fz * side * 0.95;
          const wz = a.car.pos.z - fz * 1.3 - fx * side * 0.95;
          if (drifting) {
            game.particles.tireSmoke(wx, a.car.pos.y, wz, pt.tx * 6, pt.tz * 6, 1);
            game.skids.add(100 + side, wx, a.car.pos.y, wz, pt.tx, pt.tz, 0.55, false);
          } else game.skids.stop(100 + side);
        }
        const cs = circuit.at(s0 + 75);
        const outX = cs.x + cs.tz * 11;
        const outZ = cs.z - cs.tx * 11;
        const follow = smoothstep(3, 7, t);
        const behind = v(a.car.pos.x - pt.tx * 7 + pt.tz * 3, a.car.pos.y + 1.6, a.car.pos.z - pt.tz * 7 - pt.tx * 3);
        const pos = v(outX, game.world.height(outX, outZ) + 1.3, outZ).lerp(behind, follow);
        this.cam(pos, v(a.car.pos.x, a.car.pos.y + 0.7, a.car.pos.z), lerp(36, 52, follow));
      },
    });

    // 5 — the night festival
    let fw = 0;
    this.shots.push({
      dur: 8,
      preset: "night",
      caption: "مهرجانٌ لا ينام",
      enter: () => {
        fw = 0;
        game.particles.launchFirework(STAGE.x - 20, FESTIVAL.y, STAGE.z - 24);
        game.particles.launchFirework(STAGE.x + 20, FESTIVAL.y, STAGE.z - 24);
      },
      update: (t, dt, p) => {
        fw += dt;
        if (fw > 0.42) {
          fw = 0;
          const pts = game.world.festival.launchPoints;
          const q = pts[Math.floor(Math.random() * pts.length)];
          game.particles.launchFirework(q.x + (Math.random() - 0.5) * 16, q.y, q.z - Math.random() * 10);
        }
        const e = ease(p);
        const pos = v(lerp(STAGE.x + 26, STAGE.x - 6, e), FESTIVAL.y + lerp(2.6, 15, e), lerp(STAGE.z + 36, STAGE.z + 68, e));
        this.cam(pos, v(STAGE.x + lerp(-4, 0, e), FESTIVAL.y + lerp(5, 17, smoothstep(0.1, 1, p)), STAGE.z - 4), 56);
        if (t > 7.6) return;
      },
    });

    // 6 — the hero and the title
    this.shots.push({
      dur: 8.5,
      preset: "sunset",
      caption: "",
      enter: () => {
        this.actor(CARS[0], game.paintColor("shihab"));
      },
      update: (t, dt, p) => {
        const a = this.actors[0];
        const podium = game.world.festival.podium;
        a.car.pos.copy(podium);
        a.car.yaw = 2.35 + t * 0.12;
        a.car.pitch = a.car.roll = 0;
        game.gameplay.applyVisual(a.car, a.visual, game.time, false, 0.2);
        const e = ease(p);
        const ang = lerp(-0.5, 0.75, e) + 2.2;
        const r = lerp(12, 7.4, e);
        this.cam(v(PODIUM.x + Math.sin(ang) * r, podium.y + lerp(0.5, 1.45, e), PODIUM.z + Math.cos(ang) * r), v(PODIUM.x, podium.y + 0.55, PODIUM.z), 40);
        void dt;
      },
    });
  }

  start() {
    this.index = -1;
    this.time = 0;
    this.elapsed = 0;
    this.done = false;
    this.next();
  }

  private next() {
    this.clearActors();
    this.index++;
    this.time = 0;
    if (this.index >= this.shots.length) {
      this.finish();
      return;
    }
    const s = this.shots[this.index];
    this.game.setPreset(s.preset);
    s.enter();
    s.update(0, 0.001, 0);
    this.game.emit("caption", { text: s.caption, sub: s.sub ?? "", index: this.index, last: this.index === this.shots.length - 1 });
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.clearActors();
    this.game.hud.fade = 1;
    this.game.emit("cinematicEnd", null);
  }

  update(dt: number) {
    if (this.done) return;
    const s = this.shots[this.index];
    this.time += dt;
    this.elapsed += dt;
    const p = clamp(this.time / s.dur, 0, 1);
    s.update(this.time, dt, p);
    // fade between shots
    const fadeIn = 1 - smoothstep(0, 0.45, this.time);
    const fadeOut = smoothstep(s.dur - 0.35, s.dur, this.time);
    this.game.hud.fade = this.index === this.shots.length - 1 ? fadeIn : Math.max(fadeIn, fadeOut);
    if (this.time >= s.dur) this.next();
  }
}
