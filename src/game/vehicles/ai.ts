import { clamp, wrapAngle } from "../math";
import type { Controls, Vehicle } from "./physics";

export interface PathPoint {
  x: number;
  z: number;
  s: number;
}

/** A polyline path (open or closed) with arc-length helpers. */
export class Path {
  points: PathPoint[] = [];
  length = 0;
  constructor(
    pts: { x: number; z: number }[],
    public closed: boolean,
  ) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      this.points.push({ x: pts[i].x, z: pts[i].z, s });
    }
    this.length = closed && pts.length ? s + Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) : s;
  }

  index(i: number) {
    const n = this.points.length;
    return this.closed ? ((i % n) + n) % n : clamp(i, 0, n - 1);
  }

  nearest(x: number, z: number, hint = -1, window = 40) {
    let best = 0;
    let bd = Infinity;
    const check = (i: number) => {
      const p = this.points[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    };
    if (hint < 0) for (let i = 0; i < this.points.length; i++) check(i);
    else for (let k = -window; k <= window; k++) check(this.index(hint + k));
    return { i: best, dist: Math.sqrt(bd) };
  }

  at(s: number) {
    const L = this.length;
    let t = this.closed ? ((s % L) + L) % L : clamp(s, 0, L);
    let lo = 0;
    let hi = this.points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.points[mid].s <= t) lo = mid;
      else hi = mid - 1;
    }
    const a = this.points[lo];
    const b = this.points[this.index(lo + 1)];
    const seg = (b.s > a.s ? b.s : this.closed && lo === this.points.length - 1 ? L : a.s) - a.s;
    const f = seg > 0 ? (t - a.s) / seg : 0;
    t = 0;
    const x = a.x + (b.x - a.x) * f;
    const z = a.z + (b.z - a.z) * f;
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) {
      const p = this.points[this.index(lo - 1)];
      dx = a.x - p.x;
      dz = a.z - p.z;
    }
    const n = Math.hypot(dx, dz) || 1;
    return { x, z, tx: dx / n, tz: dz / n };
  }
}

export class AIDriver {
  idx = -1;
  private stuck = 0;
  private reverseT = 0;
  lane: number;
  skill: number;

  constructor(
    public car: Vehicle,
    public path: Path,
    lane: number,
    skill: number,
  ) {
    this.lane = lane;
    this.skill = skill;
  }

  /** progress in metres along the path (not counting laps) */
  get progress() {
    return this.idx < 0 ? 0 : this.path.points[this.idx].s;
  }

  update(dt: number, speedScale = 1, maxSpeed = 999): Controls & { needsReset: boolean } {
    const car = this.car;
    const near = this.path.nearest(car.pos.x, car.pos.z, this.idx, 30);
    this.idx = near.i;
    const speed = car.absSpeed;
    const s0 = this.path.points[this.idx].s;
    const look = 7 + speed * 0.42;
    const t = this.path.at(s0 + look);
    const tx = t.x + -t.tz * this.lane;
    const tz = t.z + t.tx * this.lane;
    const dx = tx - car.pos.x;
    const dz = tz - car.pos.z;
    const desiredYaw = Math.atan2(dx, dz);
    const err = wrapAngle(desiredYaw - car.yaw);
    // yaw decreases when steering right
    let steer = clamp(-err * 2.6, -1, 1);

    // curvature based target speed
    let target = car.spec.topSpeed * 0.95;
    const latA = 9.81 * car.spec.grip * 1.02 * this.skill;
    let prev = this.path.at(s0 + 4);
    for (let d = 14; d < 34 + speed * 2.4; d += 10) {
      const p = this.path.at(s0 + d);
      const k = Math.abs(wrapAngle(Math.atan2(p.tx, p.tz) - Math.atan2(prev.tx, prev.tz))) / 10;
      prev = p;
      if (k > 0.001) {
        const vc = Math.sqrt(latA / k);
        const allowed = Math.sqrt(vc * vc + 2 * car.spec.brake * 0.55 * Math.max(0, d - 8));
        target = Math.min(target, allowed);
      }
    }
    target = Math.min(target * this.skill * speedScale, maxSpeed);
    if (Math.abs(err) > 0.7) target = Math.min(target, 16);

    let throttle = clamp((target - car.speed) * 0.25, 0, 1);
    let brake = car.speed > target + 4 ? clamp((car.speed - target) * 0.08, 0, 1) : 0;

    if (speed < 2 && target > 5) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt);
    if (this.stuck > 1.6 && this.reverseT <= 0) this.reverseT = 1.2;
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      throttle = 0;
      brake = 1;
      steer = -steer;
    }
    const needsReset = this.stuck > 5 || near.dist > 40;
    if (needsReset) this.stuck = 0;
    return { throttle, brake, steer, handbrake: false, boost: car.boost > 60 && Math.abs(err) < 0.08 && target > car.speed + 12, needsReset };
  }
}
