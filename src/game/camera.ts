import { PerspectiveCamera, Vector3 } from "three";
import { clamp, damp, wrapAngle } from "./math";
import type { Vehicle } from "./vehicles/physics";
import type { CarVisual } from "./vehicles/models";

export type CamMode = "chase" | "far" | "hood" | "cockpit" | "bumper";
export const CAM_MODES: CamMode[] = ["chase", "far", "bumper", "hood", "cockpit"];
export const CAM_LABELS: Record<CamMode, string> = {
  chase: "تتبع قريب",
  far: "تتبع بعيد",
  bumper: "المصد الأمامي",
  hood: "غطاء المحرك",
  cockpit: "داخل المقصورة",
};

export class ChaseCamera {
  mode: CamMode = "chase";
  shake = 0;
  private heading = 0;
  private pos = new Vector3();
  private look = new Vector3();
  private init = false;
  private fov = 60;
  private tmp = new Vector3();

  next() {
    this.mode = CAM_MODES[(CAM_MODES.indexOf(this.mode) + 1) % CAM_MODES.length];
    this.init = false;
    return CAM_LABELS[this.mode];
  }

  reset() {
    this.init = false;
  }

  update(dt: number, camera: PerspectiveCamera, car: Vehicle, visual: CarVisual, ground: (x: number, z: number) => number) {
    const speed = car.absSpeed;
    let target = car.yaw;
    if (speed > 6 && car.speed > 0) {
      const vy = Math.atan2(car.vel.x, car.vel.z);
      target = car.yaw + wrapAngle(vy - car.yaw) * 0.55;
    }
    if (!this.init) this.heading = target;
    this.heading += wrapAngle(target - this.heading) * (1 - Math.exp(-4.5 * dt));

    const boostF = car.boosting ? 1 : 0;
    this.fov = damp(this.fov, 58 + clamp(speed / 95, 0, 1) * 19 + boostF * 9, 3, dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const rough = car.surface !== "road" && !car.airborne ? clamp(speed / 60, 0, 1) * 0.025 : 0;
    const sh = this.shake * 0.25 + rough + boostF * 0.018 + Math.max(0, speed - 70) * 0.0005;
    const jx = (Math.random() - 0.5) * sh;
    const jy = (Math.random() - 0.5) * sh;

    if (this.mode === "chase" || this.mode === "far") {
      const tall = car.spec.kind === "gt" ? 0 : 0.6;
      const dist = (this.mode === "chase" ? 6.2 : 9.6) + tall + boostF * 0.6;
      const height = (this.mode === "chase" ? 1.95 : 3.3) + tall;
      const hx = Math.sin(this.heading);
      const hz = Math.cos(this.heading);
      const want = this.tmp.set(car.pos.x - hx * dist, car.pos.y + height, car.pos.z - hz * dist);
      if (!this.init) this.pos.copy(want);
      this.pos.x = damp(this.pos.x, want.x, 18, dt);
      this.pos.z = damp(this.pos.z, want.z, 18, dt);
      this.pos.y = damp(this.pos.y, want.y, 9, dt);
      const min = ground(this.pos.x, this.pos.z) + 0.7;
      if (this.pos.y < min) this.pos.y = min;
      const lookT = this.tmp.set(car.pos.x + hx * 3.2, car.pos.y + 0.95 + tall * 0.6, car.pos.z + hz * 3.2);
      if (!this.init) this.look.copy(lookT);
      this.look.x = damp(this.look.x, lookT.x, 22, dt);
      this.look.y = damp(this.look.y, lookT.y, 12, dt);
      this.look.z = damp(this.look.z, lookT.z, 22, dt);
      camera.position.set(this.pos.x + jx, this.pos.y + jy, this.pos.z + jx);
      camera.up.set(0, 1, 0);
      camera.lookAt(this.look);
    } else {
      const kind = car.spec.kind;
      let local: [number, number, number];
      if (this.mode === "cockpit") local = kind === "gt" ? [0, 1.02, -0.02] : kind === "buggy" ? [0.3, 1.45, -0.2] : [0.4, 2.12, 0.05];
      else if (this.mode === "hood") local = kind === "gt" ? [0, 1.28, 0.35] : kind === "buggy" ? [0, 1.55, 0.7] : [0, 2.2, 1.1];
      else local = kind === "gt" ? [0, 0.62, 2.45] : [0, 1.0, 2.75];
      visual.root.updateMatrixWorld();
      const p = this.tmp.set(...local).applyMatrix4(visual.chassis.matrixWorld);
      camera.position.set(p.x + jx * 0.3, p.y + jy * 0.3, p.z);
      const ahead = new Vector3(local[0], local[1] - (this.mode === "cockpit" ? 0.22 : 0.1), local[2] + 10).applyMatrix4(visual.chassis.matrixWorld);
      camera.up.set(0, 1, 0).applyQuaternion(visual.root.quaternion).lerp(new Vector3(0, 1, 0), 0.4).normalize();
      camera.lookAt(ahead);
    }
    this.init = true;
    const fov = this.mode === "cockpit" ? this.fov + 10 : this.mode === "chase" || this.mode === "far" ? this.fov : this.fov + 4;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}
