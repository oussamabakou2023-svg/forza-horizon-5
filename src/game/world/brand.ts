/** Original "Sarab" (mirage) brand drawing helpers: an eight-point star emblem and wordmark. */

export function drawStar8(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.765;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

export function sunsetGradient(g: CanvasRenderingContext2D, x0: number, x1: number) {
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  gr.addColorStop(0, "#ff7a1a");
  gr.addColorStop(0.5, "#ffc65c");
  gr.addColorStop(1, "#18d0c6");
  return gr;
}

export function drawEmblem(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.save();
  drawStar8(g, x, y, r);
  const gr = g.createLinearGradient(x, y - r, x, y + r);
  gr.addColorStop(0, "#ffd27a");
  gr.addColorStop(1, "#ff6a1a");
  g.fillStyle = gr;
  g.fill();
  drawStar8(g, x, y, r * 0.78);
  g.fillStyle = "#0b1530";
  g.fill();
  // mirage sun and road
  g.beginPath();
  g.arc(x, y - r * 0.08, r * 0.3, Math.PI, 0);
  g.fillStyle = "#ffb347";
  g.fill();
  g.strokeStyle = "#18d0c6";
  g.lineWidth = r * 0.055;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    const yy = y + r * (0.02 + i * 0.13);
    g.moveTo(x - r * (0.42 - i * 0.07), yy);
    g.lineTo(x + r * (0.42 - i * 0.07), yy);
    g.stroke();
  }
  g.restore();
}

export function drawWordmark(g: CanvasRenderingContext2D, x: number, y: number, size: number, fill?: string | CanvasGradient) {
  g.save();
  g.direction = "rtl";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `700 ${size}px "Reem Kufi", "Tajawal", sans-serif`;
  g.fillStyle = fill ?? sunsetGradient(g, x - size * 1.3, x + size * 1.3);
  g.fillText("سراب", x, y);
  g.restore();
}

export function arabic(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, weight = 800) {
  g.save();
  g.direction = "rtl";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `${weight} ${size}px "Tajawal", "Reem Kufi", sans-serif`;
  g.fillStyle = color;
  g.fillText(text, x, y);
  g.restore();
}
