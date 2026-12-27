export interface Collider {
  x: number;
  z: number;
  r: number;
  h?: number;
}

const CS = 12;

export class Colliders {
  private grid = new Map<number, Collider[]>();
  private key(cx: number, cz: number) {
    return (cx + 1024) * 4096 + cz + 1024;
  }
  add(c: Collider) {
    const x0 = Math.floor((c.x - c.r) / CS);
    const x1 = Math.floor((c.x + c.r) / CS);
    const z0 = Math.floor((c.z - c.r) / CS);
    const z1 = Math.floor((c.z + c.r) / CS);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const k = this.key(x, z);
        let a = this.grid.get(k);
        if (!a) this.grid.set(k, (a = []));
        a.push(c);
      }
    }
  }
  query(x: number, z: number, radius: number, cb: (c: Collider) => void) {
    const x0 = Math.floor((x - radius) / CS);
    const x1 = Math.floor((x + radius) / CS);
    const z0 = Math.floor((z - radius) / CS);
    const z1 = Math.floor((z + radius) / CS);
    const seen = x0 === x1 && z0 === z1 ? null : new Set<Collider>();
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const a = this.grid.get(this.key(gx, gz));
        if (!a) continue;
        for (const c of a) {
          if (seen) {
            if (seen.has(c)) continue;
            seen.add(c);
          }
          cb(c);
        }
      }
    }
  }
}
