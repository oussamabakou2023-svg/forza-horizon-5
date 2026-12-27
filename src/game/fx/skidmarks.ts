import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3 } from "three";

const MAX = 2400;

/** Ring buffer of quads drawn under sliding tyres. */
export class SkidMarks {
  mesh: Mesh;
  private pos = new Float32Array(MAX * 4 * 3);
  private col = new Float32Array(MAX * 4 * 4);
  private next = 0;
  private last = new Map<number, { l: Vector3; r: Vector3 }>();

  constructor() {
    const g = new BufferGeometry();
    const p = new BufferAttribute(this.pos, 3);
    p.setUsage(DynamicDrawUsage);
    const c = new BufferAttribute(this.col, 4);
    c.setUsage(DynamicDrawUsage);
    g.setAttribute("position", p);
    g.setAttribute("color", c);
    const idx: number[] = [];
    for (let i = 0; i < MAX; i++) {
      const o = i * 4;
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
    g.setIndex(idx);
    const m = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -30, polygonOffsetUnits: -30 });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  add(key: number, x: number, y: number, z: number, dirX: number, dirZ: number, alpha: number, sandy: boolean) {
    const len = Math.hypot(dirX, dirZ) || 1;
    const sx = (-dirZ / len) * 0.16;
    const sz = (dirX / len) * 0.16;
    const l = new Vector3(x + sx, y + 0.03, z + sz);
    const r = new Vector3(x - sx, y + 0.03, z - sz);
    const prev = this.last.get(key);
    if (prev && prev.l.distanceTo(l) < 4) {
      if (prev.l.distanceTo(l) < 0.25) return;
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const o = i * 12;
      this.pos.set([prev.l.x, prev.l.y, prev.l.z, prev.r.x, prev.r.y, prev.r.z, l.x, l.y, l.z, r.x, r.y, r.z], o);
      const cr = sandy ? 0.23 : 0.01;
      const cg = sandy ? 0.15 : 0.01;
      const cb = sandy ? 0.08 : 0.012;
      for (let k = 0; k < 4; k++) this.col.set([cr, cg, cb, alpha], i * 16 + k * 4);
      const g = this.mesh.geometry;
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
    }
    this.last.set(key, { l, r });
  }

  stop(key: number) {
    this.last.delete(key);
  }
}
