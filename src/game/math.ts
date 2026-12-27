export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (cur: number, target: number, lambda: number, dt: number) =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 2D simplex noise */
export class Noise {
  private perm = new Uint8Array(512);
  constructor(seed = 1) {
    const rnd = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }
  n(xin: number, yin: number): number {
    const F2 = 0.3660254037844386;
    const G2 = 0.21132486540518713;
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    const grad = (h: number, x: number, y: number) => {
      const g = h & 7;
      const u = g < 4 ? x : y;
      const v = g < 4 ? y : x;
      return (g & 1 ? -u : u) + (g & 2 ? -2 * v : 2 * v);
    };
    let n = 0;
    let tt = 0.5 - x0 * x0 - y0 * y0;
    if (tt > 0) {
      tt *= tt;
      n += tt * tt * grad(this.perm[ii + this.perm[jj]], x0, y0);
    }
    tt = 0.5 - x1 * x1 - y1 * y1;
    if (tt > 0) {
      tt *= tt;
      n += tt * tt * grad(this.perm[ii + i1 + this.perm[jj + j1]], x1, y1);
    }
    tt = 0.5 - x2 * x2 - y2 * y2;
    if (tt > 0) {
      tt *= tt;
      n += tt * tt * grad(this.perm[ii + 1 + this.perm[jj + 1]], x2, y2);
    }
    return 45 * n;
  }
  fbm(x: number, y: number, oct = 4, lac = 2.03, gain = 0.5): number {
    let a = 0.5;
    let f = 1;
    let s = 0;
    for (let i = 0; i < oct; i++) {
      s += a * this.n(x * f, y * f);
      f *= lac;
      a *= gain;
    }
    return s;
  }
  ridged(x: number, y: number, oct = 4): number {
    let a = 0.55;
    let f = 1;
    let s = 0;
    let prev = 1;
    for (let i = 0; i < oct; i++) {
      let r = 1 - Math.abs(this.n(x * f, y * f));
      r *= r;
      s += r * a * prev;
      prev = r;
      f *= 2.1;
      a *= 0.5;
    }
    return s;
  }
}
