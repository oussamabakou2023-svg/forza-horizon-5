import { Vector3 } from "three";
import type { CarSpec } from "../config";
import { clamp, damp, lerp } from "../math";

export type Surface = "road" | "dirt" | "sand" | "grass" | "rock" | "water";

export interface Controls {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

export const NO_INPUT: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };

export interface Environment {
  height(x: number, z: number): number;
  surface(x: number, z: number): Surface;
  collide(v: Vehicle): void;
}

const GEARS = [0, 0.15, 0.28, 0.43, 0.6, 0.78, 1.05];

export class Vehicle {
  pos = new Vector3();
  vel = new Vector3();
  yaw = 0;
  yawRate = 0;
  pitch = 0;
  roll = 0;
  bodyRoll = 0;
  bodyPitch = 0;
  speed = 0; // forward speed
  lateral = 0;
  slip = 0;
  rpm = 900;
  gear = 1;
  steer = 0;
  wheelAngle = 0;
  compress = [0, 0, 0, 0];
  airborne = false;
  airTime = 0;
  boost = 40;
  boosting = false;
  drifting = false;
  braking = false;
  surface: Surface = "road";
  accel = 0;
  private lastGround = 0;
  radius = 1.15;
  onImpact: ((strength: number, x: number, z: number) => void) | null = null;
  onLand: ((impact: number, airTime: number) => void) | null = null;
  onShift: ((up: boolean) => void) | null = null;

  constructor(public spec: CarSpec) {}

  get absSpeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  teleport(x: number, y: number, z: number, yaw: number) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.yawRate = 0;
    this.pitch = this.roll = this.bodyPitch = this.bodyRoll = 0;
    this.speed = this.lateral = this.slip = 0;
    this.gear = 1;
    this.rpm = 900;
    this.airborne = false;
    this.airTime = 0;
    this.lastGround = y;
  }

  step(dt: number, c: Controls, env: Environment) {
    const spec = this.spec;
    this.surface = env.surface(this.pos.x, this.pos.z);
    const off = spec.offroad;
    let grip = 1;
    let drag = 0;
    let topF = 1;
    switch (this.surface) {
      case "dirt":
        grip = 0.72 + 0.26 * off;
        drag = 0.01 * (1 - off);
        topF = 0.85 + 0.15 * off;
        break;
      case "sand":
        grip = 0.55 + 0.42 * off;
        drag = 0.09 * (1 - off) + 0.008;
        topF = 0.66 + 0.34 * off;
        break;
      case "grass":
        grip = 0.6 + 0.35 * off;
        drag = 0.07 * (1 - off) + 0.006;
        topF = 0.7 + 0.3 * off;
        break;
      case "rock":
        grip = 0.7 + 0.25 * off;
        drag = 0.05 * (1 - off);
        topF = 0.7 + 0.3 * off;
        break;
      case "water":
        grip = 0.45;
        drag = 0.7 - off * 0.25;
        topF = 0.4;
        break;
    }

    this.steer = damp(this.steer, c.steer, 14, dt);
    const speedAbs = Math.abs(this.speed);
    const maxSteer = lerp(0.56, 0.085, Math.pow(clamp(speedAbs / 70, 0, 1), 0.65));
    const delta = this.steer * maxSteer;

    let fx = Math.sin(this.yaw);
    let fz = Math.cos(this.yaw);
    let vf = this.vel.x * fx + this.vel.z * fz;
    let vr = this.vel.x * -fz + this.vel.z * fx;

    this.boosting = c.boost && this.boost > 0 && speedAbs > 3 && c.throttle > 0.1;
    if (this.boosting) this.boost = Math.max(0, this.boost - 26 * dt);
    this.braking = c.brake > 0.05 && vf > 0.5;
    let a = 0;

    if (!this.airborne) {
      const top = spec.topSpeed * topF * (this.boosting ? 1.16 : 1);
      if (c.throttle > 0) {
        const r = clamp(Math.max(0, vf) / top, 0, 1.3);
        a = spec.accel * c.throttle * Math.max(-0.3, 1 - r * r * r) * (0.82 + 0.18 * Math.min(1, speedAbs / 12));
        if (this.boosting) a += 7.5 * Math.max(0, 1 - r * r * r);
        if (vf < -0.5) a = spec.brake * c.throttle;
      }
      if (c.brake > 0) {
        if (vf > 0.6) a -= spec.brake * c.brake * (0.55 + 0.45 * grip);
        else if (vf > -13) a -= spec.accel * 0.6 * c.brake;
      }
      if (c.handbrake && vf > 1) a -= 3.5;
      const roll = c.throttle > 0.05 ? 0.1 : 1.1 + vf * vf * 0.0007;
      if (speedAbs > 0.3) a -= Math.sign(vf) * roll;
      a -= vf * drag;
      const hF = env.height(this.pos.x + fx * 1.4, this.pos.z + fz * 1.4);
      const hB = env.height(this.pos.x - fx * 1.4, this.pos.z - fz * 1.4);
      a -= 9.81 * clamp((hF - hB) / 2.8, -0.6, 0.6) * 0.55;
      vf += a * dt;
      if (speedAbs < 0.6 && c.throttle < 0.05 && c.brake < 0.05) vf = damp(vf, 0, 10, dt);

      // yaw
      const L = spec.wheelbase;
      let target = -(vf * Math.tan(delta)) / L;
      const latCap = 9.81 * spec.grip * grip * 1.3;
      const maxYaw = (latCap / Math.max(9, Math.abs(vf))) * (c.handbrake ? 2.0 : 1.12) * (this.drifting ? 1.35 : 1);
      target = clamp(target, -maxYaw, maxYaw);
      const slipA = Math.atan2(vr, Math.abs(vf) + 0.5);
      if (speedAbs > 7) target -= slipA * (c.handbrake ? 0.35 : this.drifting ? 1.1 : 1.6) * Math.sign(vf);
      // drift assist: never let the tail swing past a controllable angle
      const excess = Math.max(0, Math.abs(slipA) - 0.6);
      if (excess > 0 && vf > 5) target -= Math.sign(slipA) * excess * 6;
      this.yawRate = damp(this.yawRate, target, c.handbrake ? 4.5 : this.drifting ? 6 : 10, dt);
      if (c.handbrake && speedAbs > 7 && excess <= 0) this.yawRate += -this.steer * 2.6 * dt * Math.sign(vf);
      this.yawRate = clamp(this.yawRate, -2.8, 2.8);
      this.yaw += this.yawRate * dt;

      // velocity in the new heading frame
      const nfx = Math.sin(this.yaw);
      const nfz = Math.cos(this.yaw);
      const wx = fx * vf + -fz * vr;
      const wz = fz * vf + fx * vr;
      fx = nfx;
      fz = nfz;
      vf = wx * fx + wz * fz;
      vr = wx * -fz + wz * fx;

      let maxLat = latCap;
      if (c.handbrake) maxLat *= excess > 0 ? 0.6 : 0.3;
      else if (this.drifting && c.throttle > 0.4) maxLat *= 0.62;
      const want = -vr * (1 - Math.exp(-11 * dt));
      const corr = clamp(want, -maxLat * dt, maxLat * dt);
      vr += corr;
      // arcade: keep momentum while sliding
      if (Math.abs(want) > Math.abs(corr) * 0.99 && c.throttle > 0.3 && vf > 5) vf += Math.abs(corr) * 0.34 * c.throttle;
    } else {
      this.yawRate += -this.steer * 0.9 * dt;
      this.yawRate *= Math.exp(-0.6 * dt);
      this.yaw += this.yawRate * dt;
      const nfx = Math.sin(this.yaw);
      const nfz = Math.cos(this.yaw);
      const wx = this.vel.x * (1 - 0.02 * dt);
      const wz = this.vel.z * (1 - 0.02 * dt);
      fx = nfx;
      fz = nfz;
      vf = wx * fx + wz * fz;
      vr = wx * -fz + wz * fx;
    }
    this.accel = damp(this.accel, a, 10, dt);

    this.speed = vf;
    this.lateral = vr;
    this.vel.x = fx * vf + -fz * vr;
    this.vel.z = fz * vf + fx * vr;
    this.slip = Math.atan2(vr, Math.abs(vf) + 0.01);
    this.drifting = !this.airborne && Math.abs(this.slip) > (this.drifting ? 0.14 : 0.23) && Math.abs(vf) > 9;

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    env.collide(this);

    this.vertical(dt, env, fx, fz);
    this.updateGear(dt, c);

    // boost regeneration
    if (!this.boosting) {
      let gain = 1.2;
      if (this.drifting) gain += 10;
      if (this.airborne) gain += 14;
      if (speedAbs > spec.topSpeed * 0.82) gain += 3;
      this.boost = Math.min(100, this.boost + gain * dt);
    }
    const spinBoost = c.handbrake ? 0.35 : c.throttle > 0.8 && speedAbs < 10 ? 1.6 : 1;
    this.wheelAngle += ((vf * spinBoost) / spec.wheelRadius) * dt;
  }

  private vertical(dt: number, env: Environment, fx: number, fz: number) {
    const rx = -fz;
    const rz = fx;
    const hc = env.height(this.pos.x, this.pos.z);
    const hF = env.height(this.pos.x + fx * 1.4, this.pos.z + fz * 1.4);
    const hB = env.height(this.pos.x - fx * 1.4, this.pos.z - fz * 1.4);
    const hR = env.height(this.pos.x + rx * 0.95, this.pos.z + rz * 0.95);
    const hL = env.height(this.pos.x - rx * 0.95, this.pos.z - rz * 0.95);
    const ground = Math.max((hF + hB) * 0.25 + (hL + hR) * 0.25, hc - 0.05);
    const groundVel = clamp((ground - this.lastGround) / dt, -40, 24);
    const wasAir = this.airborne;
    this.vel.y -= 9.81 * 1.45 * dt;
    this.pos.y += this.vel.y * dt;
    if (this.pos.y <= ground) {
      const impact = groundVel - this.vel.y;
      this.pos.y = ground;
      this.vel.y = Math.min(groundVel, 17);
      if (wasAir && this.airTime > 0.3) this.onLand?.(impact, this.airTime);
      if (wasAir && impact > 14) {
        this.vel.x *= 0.9;
        this.vel.z *= 0.9;
      }
      this.airborne = false;
    } else if (!wasAir && this.pos.y - ground < 0.35 && this.vel.y - groundVel < 2.2) {
      this.pos.y = ground;
      this.vel.y = groundVel;
    }
    this.lastGround = ground;
    this.airborne = this.pos.y - ground > 0.22;
    this.airTime = this.airborne ? this.airTime + dt : 0;

    let tp: number;
    let tr: number;
    if (!this.airborne) {
      tp = Math.atan2(hB - hF, 2.8);
      tr = Math.atan2(hL - hR, 1.9);
    } else {
      tp = clamp(-this.vel.y * 0.022, -0.3, 0.35);
      tr = this.roll * 0.98;
    }
    this.pitch = damp(this.pitch, tp, this.airborne ? 2.5 : 14, dt);
    this.roll = damp(this.roll, tr, this.airborne ? 1.5 : 14, dt);
    const latA = this.speed * this.yawRate;
    this.bodyRoll = damp(this.bodyRoll, clamp(latA * 0.0034, -0.065, 0.065), 7, dt);
    this.bodyPitch = damp(this.bodyPitch, clamp(-this.accel * 0.0022, -0.035, 0.045), 6, dt);
    const rough = this.surface === "road" ? 0 : this.surface === "dirt" ? 0.012 : 0.025;
    const k = Math.min(1, Math.abs(this.speed) / 20);
    for (let i = 0; i < 4; i++) {
      this.compress[i] = this.airborne ? damp(this.compress[i], -0.12, 8, dt) : damp(this.compress[i], (Math.random() - 0.5) * rough * 2 * k, 25, dt);
    }
  }

  private updateGear(dt: number, c: Controls) {
    const top = this.spec.topSpeed;
    const v = Math.abs(this.speed);
    let target: number;
    if (this.speed < -0.8) {
      this.gear = 0;
      target = 1500 + (v / 13) * 4000;
    } else {
      if (this.gear === 0) this.gear = 1;
      const before = this.gear;
      while (this.gear < 6 && v > GEARS[this.gear] * top * 0.97) this.gear++;
      while (this.gear > 1 && v < GEARS[this.gear - 1] * top * 0.84) this.gear--;
      if (this.gear !== before) this.onShift?.(this.gear > before);
      const lo = GEARS[this.gear - 1] * top;
      const hi = GEARS[this.gear] * top;
      target = 2300 + 5900 * clamp((v - lo * 0.62) / (hi - lo * 0.62), 0, 1);
      if (v < 2) target = 950 + c.throttle * 3600;
      else if (c.throttle < 0.1) target *= 0.82;
    }
    if (this.airborne && c.throttle > 0.3) target = 8300;
    if (this.drifting && c.throttle > 0.5) target = Math.max(target, 7000 + Math.sin(performance.now() * 0.02) * 300);
    this.rpm = damp(this.rpm, target, target > this.rpm ? 9 : 7, dt);
  }
}
