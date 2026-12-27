import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  NormalBlending,
  Points,
  ShaderMaterial,
  Texture,
  Vector3,
} from "three";
import { softSprite } from "../world/textures";

export interface Emit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
  grow?: number;
  color: Color;
  alpha?: number;
  gravity?: number;
  drag?: number;
}

class System {
  points: Points;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private rot: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private s0: Float32Array;
  private grow: Float32Array;
  private a0: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private next = 0;
  material: ShaderMaterial;
  private alive = 0;

  constructor(
    private count: number,
    tex: Texture,
    additive: boolean,
  ) {
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 4);
    this.size = new Float32Array(count);
    this.rot = new Float32Array(count);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    this.s0 = new Float32Array(count);
    this.grow = new Float32Array(count);
    this.a0 = new Float32Array(count);
    this.grav = new Float32Array(count);
    this.drag = new Float32Array(count);
    const g = new BufferGeometry();
    const add = (name: string, arr: Float32Array, n: number) => {
      const a = new BufferAttribute(arr, n);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    };
    add("position", this.pos, 3);
    add("rgba", this.col, 4);
    add("psize", this.size, 1);
    add("rot", this.rot, 1);
    this.material = new ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 600 }, light: { value: 1 } },
      vertexShader: `attribute vec4 rgba; attribute float psize; attribute float rot; uniform float scale;
varying vec4 vC; varying float vR;
void main(){ vC = rgba; vR = rot; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(psize * scale / max(0.5, -mv.z), 512.0); if (rgba.a <= 0.001) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
        fragmentShader: `uniform sampler2D map; uniform float light; varying vec4 vC; varying float vR;
void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); p = mat2(c,-s,s,c) * p + 0.5;
  vec4 t = texture2D(map, p); float a = t.a * vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb * light, a); }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.points = new Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }

  emit(e: Emit) {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.pos[i * 3] = e.x;
    this.pos[i * 3 + 1] = e.y;
    this.pos[i * 3 + 2] = e.z;
    this.vel[i * 3] = e.vx;
    this.vel[i * 3 + 1] = e.vy;
    this.vel[i * 3 + 2] = e.vz;
    this.life[i] = e.life;
    this.max[i] = e.life;
    this.s0[i] = e.size;
    this.grow[i] = e.grow ?? 0;
    this.a0[i] = e.alpha ?? 1;
    this.grav[i] = e.gravity ?? 0;
    this.drag[i] = e.drag ?? 0;
    this.col[i * 4] = e.color.r;
    this.col[i * 4 + 1] = e.color.g;
    this.col[i * 4 + 2] = e.color.b;
    this.col[i * 4 + 3] = this.a0[i];
    this.size[i] = e.size;
    this.rot[i] = Math.random() * 6.28;
    this.alive = Math.max(this.alive, i + 1);
  }

  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.alive; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.col[i * 4 + 3] = 0;
        this.size[i] = 0;
        continue;
      }
      const k = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= d;
      this.vel[k + 1] = this.vel[k + 1] * d - this.grav[i] * dt;
      this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      const t = 1 - this.life[i] / this.max[i];
      this.size[i] = this.s0[i] + this.grow[i] * t;
      this.col[i * 4 + 3] = this.a0[i] * Math.min(1, t * 8) * (1 - t * t);
    }
    if (!any) this.alive = 0;
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.rgba.needsUpdate = true;
    g.attributes.psize.needsUpdate = true;
    g.attributes.rot.needsUpdate = true;
  }
}

export class Particles {
  group = new Group();
  private smoke: System;
  private glow: System;
  private fireworks: { t: number; x: number; y: number; z: number; vy: number; color: Color; fuse: number }[] = [];
  onBurst: ((pos: Vector3) => void) | null = null;
  onLaunch: (() => void) | null = null;
  private c = new Color();

  constructor() {
    this.smoke = new System(2600, softSprite(true), false);
    this.glow = new System(5000, softSprite(false), true);
    this.group.add(this.smoke.points, this.glow.points);
  }

  setScale(h: number, fov: number) {
    const s = h / (2 * Math.tan((fov * Math.PI) / 360));
    this.smoke.material.uniforms.scale.value = s;
    this.glow.material.uniforms.scale.value = s;
  }

  setLight(k: number) {
    this.smoke.material.uniforms.light.value = k;
  }

  tireSmoke(x: number, y: number, z: number, vx: number, vz: number, intensity: number) {
    const g = 0.75 + Math.random() * 0.15;
    this.smoke.emit({
      x: x + (Math.random() - 0.5) * 0.3,
      y: y + 0.15,
      z: z + (Math.random() - 0.5) * 0.3,
      vx: vx * 0.15 + (Math.random() - 0.5) * 1.5,
      vy: 0.6 + Math.random(),
      vz: vz * 0.15 + (Math.random() - 0.5) * 1.5,
      life: 1.3 + Math.random() * 0.9,
      size: 0.6,
      grow: 3.6,
      color: this.c.setRGB(g, g, g + 0.02),
      alpha: 0.34 * intensity,
      drag: 1.3,
    });
  }

  dust(x: number, y: number, z: number, vx: number, vz: number, color: Color, intensity: number) {
    this.smoke.emit({
      x: x + (Math.random() - 0.5) * 0.6,
      y: y + 0.2,
      z: z + (Math.random() - 0.5) * 0.6,
      vx: vx * 0.25 + (Math.random() - 0.5) * 2,
      vy: 0.8 + Math.random() * 1.6,
      vz: vz * 0.25 + (Math.random() - 0.5) * 2,
      life: 1.1 + Math.random(),
      size: 0.8,
      grow: 4.2,
      color,
      alpha: 0.42 * intensity,
      drag: 1.6,
    });
    if (Math.random() < 0.4) {
      this.smoke.emit({
        x,
        y: y + 0.1,
        z,
        vx: vx * 0.3 + (Math.random() - 0.5) * 6,
        vy: 2 + Math.random() * 3,
        vz: vz * 0.3 + (Math.random() - 0.5) * 6,
        life: 0.6,
        size: 0.14,
        color: this.c.copy(color).multiplyScalar(0.7),
        alpha: 0.9,
        gravity: 14,
      });
    }
  }

  splash(x: number, y: number, z: number, speed: number) {
    for (let i = 0; i < 4; i++) {
      this.smoke.emit({
        x: x + (Math.random() - 0.5),
        y,
        z: z + (Math.random() - 0.5),
        vx: (Math.random() - 0.5) * speed * 0.25,
        vy: 1 + Math.random() * speed * 0.14,
        vz: (Math.random() - 0.5) * speed * 0.25,
        life: 0.8,
        size: 0.4,
        grow: 2,
        color: this.c.setRGB(0.85, 0.92, 0.98),
        alpha: 0.7,
        gravity: 9,
      });
    }
  }

  sparks(x: number, y: number, z: number, strength: number) {
    const n = Math.min(40, Math.floor(strength * 2.5));
    for (let i = 0; i < n; i++) {
      this.glow.emit({
        x,
        y: y + 0.4,
        z,
        vx: (Math.random() - 0.5) * 14,
        vy: Math.random() * 8,
        vz: (Math.random() - 0.5) * 14,
        life: 0.25 + Math.random() * 0.45,
        size: 0.14,
        color: this.c.setRGB(6, 3 + Math.random() * 2, 0.8),
        gravity: 16,
        drag: 0.8,
      });
    }
  }

  flame(p: Vector3, dir: Vector3, vel: Vector3) {
    this.glow.emit({
      x: p.x,
      y: p.y,
      z: p.z,
      vx: vel.x * 0.92 + dir.x * 5,
      vy: dir.y * 5 + (Math.random() - 0.3),
      vz: vel.z * 0.92 + dir.z * 5,
      life: 0.09 + Math.random() * 0.07,
      size: 0.4,
      grow: -0.3,
      color: Math.random() < 0.6 ? this.c.setRGB(1.2, 2.6, 8) : this.c.setRGB(7, 2.6, 0.6),
    });
  }

  pickup(x: number, y: number, z: number, color: Color) {
    for (let i = 0; i < 50; i++) {
      const a = Math.random() * 6.28;
      const b = Math.random() * 3.14;
      const s = 4 + Math.random() * 5;
      this.glow.emit({
        x,
        y,
        z,
        vx: Math.cos(a) * Math.sin(b) * s,
        vy: Math.cos(b) * s,
        vz: Math.sin(a) * Math.sin(b) * s,
        life: 0.5 + Math.random() * 0.5,
        size: 0.35,
        color,
        drag: 2.5,
        gravity: 4,
      });
    }
  }

  debris(x: number, y: number, z: number, vx: number, vz: number) {
    for (let i = 0; i < 30; i++) {
      this.smoke.emit({
        x,
        y: y + Math.random() * 1.5,
        z,
        vx: vx * 0.5 + (Math.random() - 0.5) * 10,
        vy: 3 + Math.random() * 7,
        vz: vz * 0.5 + (Math.random() - 0.5) * 10,
        life: 1.2,
        size: 0.22 + Math.random() * 0.2,
        color: Math.random() < 0.5 ? this.c.setRGB(1, 0.45, 0.08) : this.c.setRGB(0.05, 0.7, 0.66),
        alpha: 1,
        gravity: 14,
      });
    }
  }

  launchFirework(x: number, y: number, z: number) {
    const hues = [0.02, 0.1, 0.13, 0.48, 0.55, 0.85, 0.3];
    const color = new Color().setHSL(hues[Math.floor(Math.random() * hues.length)], 1, 0.6);
    this.fireworks.push({ t: 0, x, y, z, vy: 38 + Math.random() * 12, color, fuse: 1.3 + Math.random() * 0.5 });
    this.onLaunch?.();
  }

  private burst(x: number, y: number, z: number, color: Color) {
    const ring = Math.random() < 0.3;
    const n = 170;
    const c = color.clone().multiplyScalar(4.5);
    const white = new Color(5, 5, 5);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * 6.28;
      const r = Math.sqrt(1 - u * u);
      const s = ring ? 17 : 10 + Math.random() * 9;
      this.glow.emit({
        x,
        y,
        z,
        vx: ring ? Math.cos(a) * s : Math.cos(a) * r * s,
        vy: ring ? Math.sin(a) * s * 0.9 : u * s,
        vz: ring ? (Math.random() - 0.5) * 2 : Math.sin(a) * r * s,
        life: 1.4 + Math.random() * 1.1,
        size: 0.9,
        grow: -0.5,
        color: i % 9 === 0 ? white : c,
        drag: 1.4,
        gravity: 4.5,
      });
    }
    this.onBurst?.(new Vector3(x, y, z));
  }

  update(dt: number) {
    for (let i = this.fireworks.length - 1; i >= 0; i--) {
      const f = this.fireworks[i];
      f.t += dt;
      f.vy -= 14 * dt;
      f.y += f.vy * dt;
      this.glow.emit({ x: f.x + (Math.random() - 0.5) * 0.2, y: f.y, z: f.z, vx: 0, vy: -3, vz: 0, life: 0.5, size: 0.5, grow: -0.4, color: this.c.setRGB(5, 3, 1.2), alpha: 0.9 });
      if (f.t >= f.fuse) {
        this.burst(f.x, f.y, f.z, f.color);
        this.fireworks.splice(i, 1);
      }
    }
    this.smoke.update(dt);
    this.glow.update(dt);
  }
}
