import { useEffect, useRef, useState } from "react";
import type { Game, Notice } from "../game/game";
import { EVENTS } from "../game/world/layout";
import { fmtNum, fmtTime, KeyCap } from "./common";

const ARC_START = 0.75 * Math.PI;
const ARC_SWEEP = 1.5 * Math.PI;

function drawGauge(g: CanvasRenderingContext2D, size: number, rpm: number, speed: number, gear: string, boost: number, boosting: boolean) {
  const c = size / 2;
  g.clearRect(0, 0, size, size);
  const bg = g.createRadialGradient(c, c, 0, c, c, c);
  bg.addColorStop(0, "rgba(8,14,32,0.78)");
  bg.addColorStop(0.85, "rgba(8,14,32,0.55)");
  bg.addColorStop(1, "rgba(8,14,32,0)");
  g.fillStyle = bg;
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.fill();
  const R = size * 0.42;
  const n = Math.min(1, rpm / 8600);
  g.lineCap = "butt";
  g.lineWidth = size * 0.045;
  g.strokeStyle = "rgba(255,255,255,0.12)";
  g.beginPath();
  g.arc(c, c, R, ARC_START, ARC_START + ARC_SWEEP);
  g.stroke();
  g.strokeStyle = "rgba(255,60,50,0.55)";
  g.beginPath();
  g.arc(c, c, R, ARC_START + ARC_SWEEP * (7600 / 8600), ARC_START + ARC_SWEEP);
  g.stroke();
  const grad = g.createLinearGradient(0, size, size, 0);
  grad.addColorStop(0, "#19e0d4");
  grad.addColorStop(0.6, "#ffd166");
  grad.addColorStop(1, "#ff5a36");
  g.strokeStyle = grad;
  g.beginPath();
  g.arc(c, c, R, ARC_START, ARC_START + ARC_SWEEP * n);
  g.stroke();
  // ticks
  for (let i = 0; i <= 8; i++) {
    const a = ARC_START + ARC_SWEEP * ((i * 1000) / 8600);
    g.strokeStyle = i >= 8 ? "#ff5a36" : "rgba(255,255,255,0.8)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(c + Math.cos(a) * R * 1.09, c + Math.sin(a) * R * 1.09);
    g.lineTo(c + Math.cos(a) * R * 1.16, c + Math.sin(a) * R * 1.16);
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.65)";
    g.font = `700 ${size * 0.045}px Tajawal, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(i), c + Math.cos(a) * R * 0.82, c + Math.sin(a) * R * 0.82);
  }
  // boost arc
  g.lineWidth = size * 0.025;
  g.strokeStyle = "rgba(255,255,255,0.12)";
  g.beginPath();
  g.arc(c, c, R * 0.66, ARC_START, ARC_START + ARC_SWEEP);
  g.stroke();
  g.strokeStyle = boosting ? "#ff8a1f" : "#4cc9ff";
  g.beginPath();
  g.arc(c, c, R * 0.66, ARC_START, ARC_START + (ARC_SWEEP * boost) / 100);
  g.stroke();
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 ${size * 0.2}px Tajawal, sans-serif`;
  g.fillText(String(speed), c, c - size * 0.02);
  g.font = `500 ${size * 0.055}px Tajawal, sans-serif`;
  g.fillStyle = "rgba(255,255,255,0.65)";
  g.fillText("كم/س", c, c + size * 0.1);
  g.fillStyle = rpm > 7600 ? "#ff5a36" : "#ffd166";
  g.font = `800 ${size * 0.12}px Tajawal, sans-serif`;
  g.fillText(gear, c, c + size * 0.27);
  g.font = `700 ${size * 0.038}px Tajawal, sans-serif`;
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.fillText("نيترو", c, c + size * 0.385);
}

export function Minimap({ game, size = 210 }: { game: Game; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const icons = useRef(game.mapIcons());
  useEffect(() => {
    const cv = ref.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = size * dpr;
    const g = cv.getContext("2d")!;
    let k = 0;
    return game.on((type) => {
      if (type !== "frame" || k++ % 2) return;
      const h = game.hud;
      const S = size * dpr;
      const c = S / 2;
      const half = game.mapHalf;
      const mapPx = game.mapCanvas.width / (half * 2);
      const zoom = (S / 2 / 190) * (1 - Math.min(0.35, h.speed / 900));
      g.save();
      g.clearRect(0, 0, S, S);
      g.beginPath();
      g.arc(c, c, c - 2, 0, Math.PI * 2);
      g.clip();
      g.fillStyle = "#0b1530";
      g.fillRect(0, 0, S, S);
      g.translate(c, c);
      // heading up: forward (sin yaw, cos yaw) in x,z
      g.rotate(h.yaw - Math.PI);
      g.scale(zoom, zoom);
      g.translate(-h.x, -h.z);
      g.globalAlpha = 0.92;
      g.drawImage(game.mapCanvas, -half, -half, game.mapCanvas.width / mapPx, game.mapCanvas.height / mapPx);
      g.globalAlpha = 1;
      const race = game.gameplay.race;
      if (race) {
        g.strokeStyle = "#19e0d4";
        g.lineWidth = 7 / zoom;
        g.beginPath();
        race.path.points.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
        if (race.path.closed) g.closePath();
        g.stroke();
      }
      g.restore();
      // icons (kept upright)
      const cos = Math.cos(h.yaw - Math.PI);
      const sin = Math.sin(h.yaw - Math.PI);
      const project = (x: number, z: number) => {
        const dx = (x - h.x) * zoom;
        const dz = (z - h.z) * zoom;
        let px = dx * cos - dz * sin;
        let py = dx * sin + dz * cos;
        const d = Math.hypot(px, py);
        const max = c - 14 * dpr;
        if (d > max) {
          px *= max / d;
          py *= max / d;
        }
        return [c + px, c + py, d > max] as const;
      };
      g.textAlign = "center";
      g.textBaseline = "middle";
      if (race) {
        for (const r of race.racers) {
          if (!r.ai) continue;
          const [x, y, out] = project(r.car.pos.x, r.car.pos.z);
          if (out) continue;
          g.fillStyle = "#ff4d6d";
          g.beginPath();
          g.arc(x, y, 4.5 * dpr, 0, 7);
          g.fill();
        }
        const me = race.racers.find((r) => !r.ai)!;
        const cp = race.checkpoints[me.cp];
        const [x, y] = project(cp.x, cp.z);
        g.fillStyle = "#19e0d4";
        g.strokeStyle = "#fff";
        g.lineWidth = 2 * dpr;
        g.beginPath();
        g.arc(x, y, 7 * dpr, 0, 7);
        g.fill();
        g.stroke();
      } else {
        for (const ic of icons.current) {
          const [x, y, out] = project(ic.x, ic.z);
          if (out && ic.kind !== "stage" && ic.kind !== "event") continue;
          g.font = `${(out ? 11 : 15) * dpr}px sans-serif`;
          g.fillText(ic.icon, x, y);
        }
      }
      // north
      const [nx, ny] = project(h.x, h.z - 5000);
      g.fillStyle = "#ffd166";
      g.font = `800 ${13 * dpr}px Tajawal`;
      g.fillText("ش", nx, ny);
      // player arrow
      g.save();
      g.translate(c, c);
      g.fillStyle = "#ffffff";
      g.strokeStyle = "#0b1530";
      g.lineWidth = 2 * dpr;
      g.beginPath();
      g.moveTo(0, -11 * dpr);
      g.lineTo(8 * dpr, 9 * dpr);
      g.lineTo(0, 4 * dpr);
      g.lineTo(-8 * dpr, 9 * dpr);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
      g.strokeStyle = "rgba(25,224,212,0.75)";
      g.lineWidth = 3 * dpr;
      g.beginPath();
      g.arc(c, c, c - 3, 0, Math.PI * 2);
      g.stroke();
    });
  }, [game, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} />;
}

interface Note extends Notice {
  id: number;
}

export function Notices({ game }: { game: Game }) {
  const [list, setList] = useState<Note[]>([]);
  const id = useRef(0);
  useEffect(
    () =>
      game.on((type, data) => {
        if (type !== "notice") return;
        const n = { ...(data as Notice), id: ++id.current };
        setList((l) => [...l.slice(-2), n]);
        setTimeout(() => setList((l) => l.filter((x) => x.id !== n.id)), n.kind === "big" ? 4200 : 3000);
      }),
    [game],
  );
  const styles: Record<Notice["kind"], string> = {
    info: "border-teal-300 text-white",
    good: "border-amber-300 text-amber-100",
    big: "border-amber-400 text-white",
    warn: "border-red-400 text-red-100",
    star: "border-yellow-300 text-yellow-100",
  };
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[15%] z-30 flex flex-col items-center gap-2 px-4">
      {list.map((n) => (
        <div key={n.id} className={`anim-fadeUp cut glass border-b-4 px-8 py-2.5 text-center ${styles[n.kind]}`}>
          <div className={n.kind === "big" ? "text-2xl font-extrabold sm:text-3xl" : "text-lg font-extrabold"}>
            {n.kind === "star" && "✴ "}
            {n.title}
          </div>
          {n.sub && <div className="text-sm text-white/75">{n.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export function Hud({ game, touch }: { game: Game; touch: boolean }) {
  const gauge = useRef<HTMLCanvasElement>(null);
  const raceBox = useRef<HTMLDivElement>(null);
  const racePos = useRef<HTMLSpanElement>(null);
  const raceTotal = useRef<HTMLSpanElement>(null);
  const raceLap = useRef<HTMLDivElement>(null);
  const raceTime = useRef<HTMLDivElement>(null);
  const raceBar = useRef<HTMLDivElement>(null);
  const wrong = useRef<HTMLDivElement>(null);
  const chainBox = useRef<HTMLDivElement>(null);
  const chainPts = useRef<HTMLDivElement>(null);
  const chainMult = useRef<HTMLSpanElement>(null);
  const chainLabel = useRef<HTMLDivElement>(null);
  const chainBar = useRef<HTMLDivElement>(null);
  const bankedEl = useRef<HTMLDivElement>(null);
  const countdown = useRef<HTMLDivElement>(null);
  const radio = useRef<HTMLDivElement>(null);
  const radioName = useRef<HTMLDivElement>(null);
  const radioSong = useRef<HTMLDivElement>(null);
  const camLabel = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const zoneText = useRef<HTMLDivElement>(null);
  const level = useRef<HTMLSpanElement>(null);
  const levelBar = useRef<HTMLDivElement>(null);
  const credits = useRef<HTMLSpanElement>(null);
  const fps = useRef<HTMLDivElement>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [hint, setHint] = useState(true);
  const gaugeSize = touch ? 170 : 250;

  useEffect(() => {
    const t = setTimeout(() => setHint(false), 12000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const cv = gauge.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = gaugeSize * dpr;
    const g = cv.getContext("2d")!;
    let lastCount = "";
    let lastBank = 0;
    let lastPrompt: string | null = null;
    return game.on((type) => {
      if (type !== "frame") return;
      const h = game.hud;
      const now = performance.now();
      drawGauge(g, cv.width, h.rpm, h.speed, h.gear, h.boost, h.boosting);
      if (h.prompt !== lastPrompt) {
        lastPrompt = h.prompt;
        setPrompt(h.prompt);
      }
      const r = h.race;
      raceBox.current!.style.display = r ? "flex" : "none";
      if (r) {
        racePos.current!.textContent = String(r.position);
        raceTotal.current!.textContent = `/${r.total}`;
        raceLap.current!.textContent = r.laps > 1 ? `اللفة ${r.lap}/${r.laps}` : `نقطة ${r.cp}/${r.cpTotal}`;
        raceTime.current!.textContent = fmtTime(r.time);
        const prog = ((r.lap - 1) * r.cpTotal + r.cp) / (r.laps * r.cpTotal);
        raceBar.current!.style.width = `${Math.round(prog * 100)}%`;
      }
      wrong.current!.style.display = r?.wrongWay ? "block" : "none";
      const chainOn = h.chainPoints > 0;
      chainBox.current!.style.opacity = chainOn ? "1" : "0";
      if (chainOn) {
        chainPts.current!.textContent = fmtNum(h.chainPoints);
        chainMult.current!.textContent = `×${h.chainMult}`;
        chainLabel.current!.textContent = h.chainLabel;
        chainBar.current!.style.width = `${Math.max(0, (h.chainTime / 3.2) * 100)}%`;
      }
      if (h.banked && h.banked.t !== lastBank) {
        lastBank = h.banked.t;
        const el = bankedEl.current!;
        el.textContent = `+${fmtNum(h.banked.value)}`;
        el.classList.remove("anim-pop");
        void el.offsetWidth;
        el.classList.add("anim-pop");
      }
      bankedEl.current!.style.opacity = h.banked && now - h.banked.t < 1800 ? "1" : "0";
      if (h.countdown !== lastCount) {
        lastCount = h.countdown;
        const el = countdown.current!;
        el.textContent = h.countdown;
        el.classList.remove("anim-pop");
        void el.offsetWidth;
        if (h.countdown) el.classList.add("anim-pop");
      }
      const showRadio = now - h.radio.t < 4000;
      radio.current!.style.opacity = showRadio ? "1" : "0";
      radio.current!.style.transform = showRadio ? "translateX(0)" : "translateX(30px)";
      radioName.current!.textContent = h.radio.name;
      radioSong.current!.textContent = h.radio.song ? `♪ ${h.radio.song}` : "";
      camLabel.current!.style.opacity = now - h.camLabel.t < 1800 ? "1" : "0";
      camLabel.current!.textContent = `📷 ${h.camLabel.text}`;
      zone.current!.style.display = h.zone ? "block" : "none";
      if (h.zone) zoneText.current!.textContent = `${h.zone.name}: ${fmtNum(h.zone.score)} / ${fmtNum(h.zone.target)}`;
      level.current!.textContent = String(h.level);
      levelBar.current!.style.width = `${Math.round(h.levelProgress * 100)}%`;
      credits.current!.textContent = fmtNum(h.credits);
      fps.current!.textContent = `${h.fps} FPS`;
    });
  }, [game, gaugeSize]);

  const promptName = prompt ? EVENTS.find((e) => e.id === prompt)?.name : null;

  return (
    <div dir="rtl" className="pointer-events-none absolute inset-0 z-20 text-white">
      {/* level and credits */}
      <div className="absolute right-4 top-4 flex items-center gap-3">
        <div className="cut-sm glass flex items-center gap-3 px-3 py-1.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-teal-300 to-teal-600 text-lg font-extrabold text-night">
            <span ref={level}>1</span>
          </div>
          <div>
            <div className="text-xs text-white/60">المستوى</div>
            <div className="h-1.5 w-28 bg-white/15">
              <div ref={levelBar} className="h-full bg-teal-300" />
            </div>
          </div>
          <div className="mr-2 text-lg font-extrabold text-amber-300">
            <span ref={credits} dir="ltr" />
          </div>
        </div>
      </div>

      {/* radio */}
      <div ref={radio} className="cut-sm glass absolute left-4 top-4 flex items-center gap-3 px-4 py-2 transition-all duration-500" style={{ opacity: 0 }}>
        <div className="text-2xl">📻</div>
        <div>
          <div ref={radioName} className="text-base font-extrabold text-teal-200" />
          <div ref={radioSong} dir="ltr" className="text-xs text-white/70" />
        </div>
        {!touch && <KeyCap>Q</KeyCap>}
      </div>

      {/* race panel */}
      <div ref={raceBox} className="absolute left-1/2 top-3 hidden -translate-x-1/2 items-stretch gap-2" style={{ display: "none" }}>
        <div className="cut glass flex flex-col items-center px-5 py-1">
          <div className="text-[11px] text-white/60">المركز</div>
          <div dir="ltr" className="text-4xl font-extrabold leading-none text-amber-300">
            <span ref={racePos} />
            <span ref={raceTotal} className="text-lg text-white/60" />
          </div>
        </div>
        <div className="cut glass min-w-44 px-5 py-1 text-center">
          <div ref={raceTime} dir="ltr" className="text-2xl font-extrabold tabular-nums" />
          <div ref={raceLap} className="text-sm text-teal-200" />
          <div className="mt-1 h-1 bg-white/15">
            <div ref={raceBar} className="h-full bg-gradient-to-l from-teal-300 to-amber-300" />
          </div>
        </div>
      </div>
      <div ref={wrong} className="anim-pulse-soft cut absolute left-1/2 top-28 hidden -translate-x-1/2 bg-red-600/85 px-8 py-2 text-2xl font-extrabold" style={{ display: "none" }}>
        ⛔ اتجاه خاطئ!
      </div>

      {/* skill chain */}
      <div ref={chainBox} className="absolute left-6 top-[30%] w-56 text-left transition-opacity duration-300" style={{ opacity: 0 }} dir="ltr">
        <div ref={chainLabel} dir="rtl" className="text-left text-lg font-extrabold text-teal-200 drop-shadow" />
        <div className="flex items-baseline gap-2">
          <div ref={chainPts} className="text-4xl font-extrabold tabular-nums text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]" />
          <span ref={chainMult} className="cut-sm bg-amber-400 px-2 text-xl font-extrabold text-night" />
        </div>
        <div className="mt-1 h-1.5 w-44 bg-black/40">
          <div ref={chainBar} className="h-full bg-gradient-to-r from-amber-300 to-orange-500" />
        </div>
      </div>
      <div ref={bankedEl} dir="ltr" className="absolute left-6 top-[44%] text-3xl font-extrabold text-amber-300 drop-shadow-lg" style={{ opacity: 0 }} />

      <div ref={zone} className="cut absolute left-1/2 top-[24%] hidden -translate-x-1/2 bg-fuchsia-900/80 px-6 py-1.5" style={{ display: "none" }}>
        <div ref={zoneText} className="text-lg font-extrabold" />
      </div>

      <div ref={countdown} className="absolute inset-x-0 top-[30%] text-center text-8xl font-extrabold text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.75)] sm:text-9xl" />

      <Notices game={game} />

      {promptName && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-[22%] flex justify-center">
          <button className="anim-fadeUp cut glass flex items-center gap-3 border-b-4 border-teal-300 px-6 py-3 text-lg font-extrabold" onClick={() => prompt && game.startEvent(prompt)}>
            {!touch && <KeyCap>Enter</KeyCap>} ابدأ: {promptName}
          </button>
        </div>
      )}

      <div ref={camLabel} className="cut-sm glass absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-1.5 text-sm font-bold transition-opacity" style={{ opacity: 0 }} />

      {/* minimap + gauge */}
      <div className={touch ? "absolute right-3 top-20" : "absolute bottom-4 left-4"}>
        <Minimap game={game} size={touch ? 130 : 210} />
      </div>
      <div className={touch ? "absolute left-1/2 top-24 -translate-x-1/2 opacity-90" : "absolute bottom-2 right-3"}>
        <canvas ref={gauge} style={{ width: gaugeSize, height: gaugeSize }} />
      </div>

      {hint && !touch && (
        <div className="anim-fadeUp absolute bottom-6 left-[240px] right-[270px] flex flex-wrap justify-center gap-x-3 gap-y-1 whitespace-nowrap text-xs text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
          <span><KeyCap>WASD</KeyCap> قيادة</span>
          <span><KeyCap>Space</KeyCap> انجراف</span>
          <span><KeyCap>Shift</KeyCap> نيترو</span>
          <span><KeyCap>C</KeyCap> كاميرا</span>
          <span><KeyCap>M</KeyCap> خريطة</span>
          <span><KeyCap>Esc</KeyCap> إيقاف</span>
        </div>
      )}
      <div ref={fps} dir="ltr" className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10px] text-white/30" />
    </div>
  );
}
