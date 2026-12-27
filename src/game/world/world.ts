import { Group, Vector3, type Scene, type WebGLRenderer } from "three";
import type { Assets } from "../assets";
import { clamp, lerp, Noise } from "../math";
import type { Environment, Surface, Vehicle } from "../vehicles/physics";
import type { PresetName } from "../config";
import { Terrain, HALF } from "./terrain";
import { RoadNetwork } from "./roads";
import { Scenery, windUniform } from "./scenery";
import { Festival } from "./festival";
import { SkySystem } from "./sky";
import { Water } from "./water";
import { Colliders } from "./colliders";
import { PODIUM, STAGE } from "./layout";

export class World implements Environment {
  noise = new Noise(7);
  terrain!: Terrain;
  roads!: RoadNetwork;
  colliders = new Colliders();
  scenery!: Scenery;
  festival!: Festival;
  sky: SkySystem;
  water!: Water;
  group = new Group();

  constructor(
    private scene: Scene,
    renderer: WebGLRenderer,
    private assets: Assets,
  ) {
    this.sky = new SkySystem(renderer, scene, assets);
  }

  async build(progress: (p: number, label: string) => void) {
    const step = async (p: number, label: string, fn: () => void) => {
      progress(p, label);
      await new Promise((r) => setTimeout(r, 16));
      fn();
    };
    await step(0.05, "نحت التضاريس", () => {
      this.terrain = new Terrain(this.noise);
      this.terrain.smoothMountains();
    });
    await step(0.25, "شق الطرق", () => (this.roads = new RoadNetwork(this.terrain)));
    await step(0.4, "رسم الأرض", () => this.group.add(this.terrain.build(this.assets)));
    await step(0.55, "تعبيد الطرق", () => this.group.add(this.roads.build(this.assets)));
    await step(0.65, "زراعة الواحة", () => {
      this.scenery = new Scenery(this.terrain, this.roads, this.colliders, this.assets);
      this.group.add(this.scenery.build());
    });
    await step(0.82, "نصب المهرجان", () => {
      this.festival = new Festival(this.terrain, this.roads, this.colliders, this.assets);
      this.group.add(this.festival.build());
    });
    await step(0.92, "ملء المحيط", () => {
      this.water = new Water(this.terrain, this.assets);
      this.group.add(this.water.group);
    });
    this.scene.add(this.group);
  }

  height(x: number, z: number): number {
    const th = this.terrain.height(x, z);
    const hit = this.roads.nearest(x, z, 14);
    if (hit) {
      const hw = hit.road.halfW;
      if (hit.dist <= hw + 0.2) return Math.max(th, hit.y + 0.035);
      if (hit.dist < hw + 2.6) {
        const t = (hit.dist - hw - 0.2) / 2.4;
        return Math.max(th, lerp(hit.y + 0.035, th, t));
      }
    }
    return th;
  }

  surface(x: number, z: number): Surface {
    const hit = this.roads.nearest(x, z, 14);
    if (hit && hit.dist <= hit.road.halfW + 0.4) return hit.road.def.style === "dirt" ? "dirt" : "road";
    if (Math.hypot(x - PODIUM.x, z - PODIUM.z) < 24) return "road";
    if (Math.abs(x - STAGE.x) < 26 && z > STAGE.z + 8 && z < STAGE.z + 42) return "road";
    const th = this.terrain.height(x, z);
    if (th < -0.35) return "water";
    const w = this.terrain.surfaceWeights(x, z);
    if (w.rock > 0.55) return "rock";
    if (w.grass > 0.5) return "grass";
    return "sand";
  }

  collide(v: Vehicle) {
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    for (const off of [1.15, -1.15]) {
      const cx = v.pos.x + fx * off;
      const cz = v.pos.z + fz * off;
      this.colliders.query(cx, cz, 2.2, (c) => {
        const dx = cx - c.x;
        const dz = cz - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + 0.95;
        if (d >= min || d < 1e-3) return;
        if (v.airborne && c.r < 2 && v.pos.y - this.terrain.height(c.x, c.z) > 2.8) return;
        const nx = dx / d;
        const nz = dz / d;
        const push = min - d;
        v.pos.x += nx * push;
        v.pos.z += nz * push;
        const vn = v.vel.x * nx + v.vel.z * nz;
        if (vn < 0) {
          v.vel.x -= 1.3 * vn * nx;
          v.vel.z -= 1.3 * vn * nz;
          const keep = -vn > 10 ? 0.7 : 0.92;
          v.vel.x *= keep;
          v.vel.z *= keep;
          v.yawRate += (off > 0 ? 1 : -1) * (nx * -fz + nz * fx) * vn * 0.035;
          if (-vn > 2) v.onImpact?.(-vn, cx - nx * 0.9, cz - nz * 0.9);
        }
      });
    }
    v.pos.x = clamp(v.pos.x, -HALF + 20, HALF - 20);
    v.pos.z = clamp(v.pos.z, -HALF + 20, HALF - 20);
  }

  /** Nearest drivable spot on a road, facing along it. */
  roadSpawn(x: number, z: number) {
    const hit = this.roads.nearest(x, z, 400) ?? this.roads.nearest(-560, 340, 100)!;
    const p = hit.road.samples[hit.i];
    const rx = -p.tz;
    const rz = p.tx;
    const lane = hit.road.halfW * 0.4;
    const px = p.x + rx * lane;
    const pz = p.z + rz * lane;
    return { x: px, y: this.height(px, pz), z: pz, yaw: Math.atan2(p.tx, p.tz) };
  }

  setPreset(name: PresetName) {
    this.sky.apply(name);
    this.water.apply(name);
    this.roads.setWet(name === "night");
    this.festival.setNight(name === "night");
  }

  update(dt: number, t: number, camPos: Vector3, focus: Vector3, detail: number) {
    windUniform.value = t;
    this.sky.update(camPos, focus);
    this.water.update(t);
    this.festival.update(dt, t, camPos);
    this.terrain.updateLOD(camPos.x, camPos.z, 520 * detail);
    this.scenery.updateVisibility(camPos.x, camPos.z, detail);
  }
}
