import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from "three";
import { mulberry32 } from "../math";

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.minFilter = LinearMipmapLinearFilter;
  return t;
}

/** Fills fully transparent pixels with a neighbouring colour so mipmaps don't darken edges. */
function bleed(g: CanvasRenderingContext2D, w: number, h: number, color: [number, number, number]) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) {
      d[i] = color[0];
      d[i + 1] = color[1];
      d[i + 2] = color[2];
    }
  }
  g.putImageData(img, 0, 0);
}

export function frondTexture() {
  return canvasTexture(512, 192, (g, w, h) => {
    const rnd = mulberry32(7);
    const mid = h / 2;
    for (let x = 8; x < w - 30; x += 5) {
      const t = x / w;
      const len = (h / 2 - 6) * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12));
      for (const side of [-1, 1]) {
        const lx = x + 46 + rnd() * 16;
        const ly = mid + side * len * (0.82 + rnd() * 0.18);
        const gr = 90 + rnd() * 60;
        g.fillStyle = `rgb(${40 + rnd() * 40},${gr},${28 + rnd() * 20})`;
        g.beginPath();
        g.moveTo(x, mid + side * 2);
        g.quadraticCurveTo(x + 30, mid + side * len * 0.45, lx, ly);
        g.quadraticCurveTo(x + 34, mid + side * len * 0.55, x + 10, mid + side * 2);
        g.fill();
      }
    }
    g.strokeStyle = "#8a8a3a";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(0, mid);
    g.lineTo(w - 24, mid);
    g.stroke();
    bleed(g, w, h, [60, 110, 35]);
  });
}

export function leafTexture(hue: number, sat: number, seed: number, leafSize = 1) {
  return canvasTexture(256, 256, (g, w, h) => {
    const rnd = mulberry32(seed);
    g.strokeStyle = "#5a4330";
    for (let i = 0; i < 26; i++) {
      g.lineWidth = 1 + rnd() * 3;
      g.beginPath();
      g.moveTo(w / 2, h / 2);
      const a = rnd() * Math.PI * 2;
      const r = rnd() * w * 0.42;
      g.quadraticCurveTo(w / 2 + Math.cos(a + 0.4) * r * 0.5, h / 2 + Math.sin(a + 0.4) * r * 0.5, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
      g.stroke();
    }
    for (let i = 0; i < 900; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * w * 0.45;
      const x = w / 2 + Math.cos(a) * r;
      const y = h / 2 + Math.sin(a) * r;
      const light = 22 + rnd() * 28 + (1 - y / h) * 14;
      g.fillStyle = `hsl(${hue + rnd() * 22 - 11},${sat}%,${light}%)`;
      g.beginPath();
      g.ellipse(x, y, (4 + rnd() * 6) * leafSize, (2 + rnd() * 3) * leafSize, rnd() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    bleed(g, w, h, [70, 100, 40]);
  });
}

export function grassTexture(dry: boolean) {
  return canvasTexture(128, 128, (g, w, h) => {
    const rnd = mulberry32(dry ? 33 : 11);
    for (let i = 0; i < 80; i++) {
      const x = 14 + rnd() * (w - 28);
      const bend = (rnd() - 0.5) * 40;
      const top = 8 + rnd() * 60;
      g.strokeStyle = dry
        ? `hsl(${38 + rnd() * 14},${40 + rnd() * 20}%,${40 + rnd() * 25}%)`
        : `hsl(${75 + rnd() * 30},${45 + rnd() * 20}%,${24 + rnd() * 26}%)`;
      g.lineWidth = 1.5 + rnd() * 2.2;
      g.beginPath();
      g.moveTo(x, h);
      g.quadraticCurveTo(x, (h + top) / 2, x + bend, top);
      g.stroke();
    }
    bleed(g, w, h, dry ? [160, 130, 80] : [70, 110, 40]);
  });
}

export function softSprite(noisy: boolean) {
  return canvasTexture(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(noisy ? 0.45 : 0.2, noisy ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.6)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    if (noisy) {
      const rnd = mulberry32(5);
      g.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 90; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const r = 4 + rnd() * 14;
        const gg = g.createRadialGradient(x, y, 0, x, y, r);
        gg.addColorStop(0, `rgba(0,0,0,${0.15 + rnd() * 0.25})`);
        gg.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gg;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  });
}
