import { useEffect, useRef, useState } from "react";
import type { Game, MapIcon } from "../game/game";
import type { RaceResult } from "../game/gameplay";
import { EVENTS } from "../game/world/layout";
import { Btn, Emblem, fmtNum, fmtTime, KeyCap } from "./common";
import { Controls, SettingsPanel } from "./Settings";

function useEsc(handler: () => void, extra: string[] = []) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "Escape" || e.code === "KeyP" || extra.includes(e.code)) {
        e.preventDefault();
        handler();
      }
    };
    const t = setTimeout(() => window.addEventListener("keydown", key), 80);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", key);
    };
  }, [handler, extra]);
}

export function PauseMenu({ game }: { game: Game }) {
  const [view, setView] = useState<"main" | "settings" | "controls">("main");
  const race = game.gameplay.race;
  useEsc(() => (view === "main" ? game.resume() : setView("main")));
  return (
    <div dir="rtl" className="absolute inset-0 z-40 flex items-center justify-start bg-black/45 text-white backdrop-blur-sm">
      <div className="anim-slideIn glass flex h-full w-full max-w-md flex-col gap-2 overflow-y-auto p-6 scroll-thin">
        <div className="mb-3 flex items-center gap-3">
          <Emblem size={52} />
          <div>
            <div className="text-3xl font-extrabold">إيقاف مؤقت</div>
            {race && <div className="text-sm text-teal-200">{race.def.name}</div>}
          </div>
        </div>
        {view === "main" && (
          <>
            <Btn game={game} variant="primary" onClick={() => game.resume()} autoFocus>
              ▶ استئناف
            </Btn>
            {race ? (
              <>
                <Btn game={game} onClick={() => game.restartRace()}>
                  🔁 إعادة السباق
                </Btn>
                <Btn game={game} onClick={() => game.continueAfterRace()}>
                  🚪 الانسحاب إلى القيادة الحرة
                </Btn>
              </>
            ) : (
              <>
                <Btn game={game} onClick={() => game.openMap()}>
                  🗺️ خريطة العالم
                </Btn>
                <Btn game={game} onClick={() => game.photoMode()}>
                  📸 وضع التصوير
                </Btn>
              </>
            )}
            <Btn game={game} onClick={() => setView("settings")}>
              ⚙️ الإعدادات
            </Btn>
            <Btn game={game} onClick={() => setView("controls")}>
              🎮 التحكم
            </Btn>
            <Btn game={game} variant="danger" onClick={() => game.toMenu()}>
              ⏏ القائمة الرئيسية
            </Btn>
          </>
        )}
        {view === "settings" && (
          <>
            <SettingsPanel game={game} inRace={!!race} />
            <Btn game={game} onClick={() => setView("main")}>
              ← رجوع
            </Btn>
          </>
        )}
        {view === "controls" && (
          <>
            <Controls />
            <Btn game={game} onClick={() => setView("main")}>
              ← رجوع
            </Btn>
          </>
        )}
      </div>
    </div>
  );
}

export function MapScreen({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(600);
  const [pick, setPick] = useState<{ x: number; z: number; icon?: MapIcon } | null>(null);
  const icons = useRef(game.mapIcons());
  useEsc(() => game.resume(), MAP_KEYS);

  useEffect(() => {
    const on = () => {
      const el = box.current!;
      setSize(Math.max(280, Math.min(el.clientWidth, el.clientHeight) - 8));
    };
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  useEffect(() => {
    const cv = ref.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = size * dpr;
    const g = cv.getContext("2d")!;
    const half = game.mapHalf;
    const P = (x: number, z: number) => [((x + half) / (half * 2)) * cv.width, ((z + half) / (half * 2)) * cv.height] as const;
    g.drawImage(game.mapCanvas, 0, 0, cv.width, cv.height);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const stars = game.profile.stars.length;
    for (const ic of icons.current) {
      const [x, y] = P(ic.x, ic.z);
      g.fillStyle = "rgba(11,21,48,0.85)";
      g.beginPath();
      g.arc(x, y, 13 * dpr, 0, 7);
      g.fill();
      g.strokeStyle = ic.kind === "event" ? "#19e0d4" : ic.kind === "stage" ? "#ffd166" : "rgba(255,255,255,0.5)";
      g.lineWidth = 2 * dpr;
      g.stroke();
      g.font = `${14 * dpr}px sans-serif`;
      g.fillText(ic.icon, x, y + dpr);
      if (ic.kind === "event" || ic.kind === "stage") {
        g.font = `800 ${11 * dpr}px Tajawal, sans-serif`;
        g.direction = "rtl";
        g.lineWidth = 3 * dpr;
        g.strokeStyle = "rgba(0,0,0,0.75)";
        // keep the clustered festival labels apart
        const lx = ic.kind === "stage" ? x + 58 * dpr : ic.id === "gp" || ic.id === "neon" ? x - 62 * dpr : x;
        const ly = ic.kind === "stage" ? y : ic.id === "neon" ? y - 8 * dpr : ic.id === "gp" ? y + 10 * dpr : y + 22 * dpr;
        g.strokeText(ic.label, lx, ly);
        g.fillStyle = "#fff";
        g.fillText(ic.label, lx, ly);
      }
    }
    void stars;
    const h = game.hud;
    const [px, py] = P(h.x, h.z);
    g.save();
    g.translate(px, py);
    g.rotate(Math.PI - h.yaw);
    g.fillStyle = "#ff4d6d";
    g.strokeStyle = "#fff";
    g.lineWidth = 2.5 * dpr;
    g.beginPath();
    g.moveTo(0, -14 * dpr);
    g.lineTo(10 * dpr, 11 * dpr);
    g.lineTo(0, 5 * dpr);
    g.lineTo(-10 * dpr, 11 * dpr);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    if (pick) {
      const [x, y] = P(pick.x, pick.z);
      g.strokeStyle = "#ffd166";
      g.lineWidth = 3 * dpr;
      g.beginPath();
      g.arc(x, y, 18 * dpr, 0, 7);
      g.stroke();
    }
  }, [game, size, pick]);

  const click = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const half = game.mapHalf;
    const x = ((e.clientX - r.left) / r.width) * half * 2 - half;
    const z = ((e.clientY - r.top) / r.height) * half * 2 - half;
    const icon = icons.current.find((ic) => Math.hypot(ic.x - x, ic.z - z) < (half * 2 * 18) / r.width);
    game.audio.ui("select");
    setPick(icon ? { x: icon.x, z: icon.z, icon } : { x, z });
  };

  const event = pick?.icon?.kind === "event" ? EVENTS.find((ev) => ev.id === pick.icon!.id) : null;

  return (
    <div dir="rtl" className="absolute inset-0 z-40 flex flex-col bg-night/92 text-white md:flex-row">
      <div ref={box} className="flex min-h-0 flex-1 items-center justify-center p-2">
        <canvas ref={ref} style={{ width: size, height: size }} className="cursor-crosshair rounded-lg shadow-2xl ring-2 ring-teal-300/40" onClick={click} />
      </div>
      <aside className="glass flex w-full flex-col gap-3 p-5 md:w-80">
        <div className="flex items-center gap-3">
          <Emblem size={40} />
          <div className="text-2xl font-extrabold">خريطة سراب</div>
        </div>
        <p className="text-sm text-white/65">اضغط على أي مكان في الخريطة للانتقال السريع، أو على سباق لبدئه.</p>
        {pick ? (
          <div className="anim-fadeUp cut-sm bg-white/10 p-4">
            <div className="text-lg font-extrabold">{pick.icon?.label ?? "موقع محدد"}</div>
            {event && <div className="mt-1 text-sm text-white/70">{event.subtitle}</div>}
            <div className="mt-3 flex flex-col gap-2">
              {event && (
                <Btn game={game} variant="amber" onClick={() => game.startEvent(event.id)}>
                  🏁 ابدأ السباق
                </Btn>
              )}
              <Btn game={game} variant="primary" onClick={() => game.fastTravel(pick.x, pick.z)}>
                ⚡ انتقال سريع
              </Btn>
            </div>
          </div>
        ) : (
          <ul className="space-y-1.5 text-sm text-white/70">
            <li>🎪 مهرجان سراب</li>
            <li>🏁 🌊 ⛰️ 🏜️ 🎆 السباقات</li>
            <li>📷 رادارات السرعة</li>
            <li>🌀 مناطق الانجراف</li>
            <li>⛺ مخيم القوافل</li>
          </ul>
        )}
        <div className="mt-auto">
          <Btn game={game} className="w-full" onClick={() => game.resume()}>
            <KeyCap>M</KeyCap> إغلاق الخريطة
          </Btn>
        </div>
      </aside>
    </div>
  );
}
const MAP_KEYS = ["KeyM"];

export function Results({ game, result }: { game: Game; result: RaceResult }) {
  const medal = result.position === 1 ? "🥇" : result.position === 2 ? "🥈" : result.position === 3 ? "🥉" : "🏁";
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    first.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);
  return (
    <div dir="rtl" className="absolute inset-0 z-40 flex items-center justify-start text-white">
      <div className="anim-slideIn glass flex h-full w-full max-w-md flex-col gap-2 overflow-y-auto p-4 scroll-thin">
        <div className="text-center">
          <div className="anim-pop text-4xl">{medal}</div>
          <div className="text-sm text-white/65">{result.name}</div>
          <div className="text-2xl font-extrabold">
            المركز <span className="text-amber-300">{result.position}</span> من {result.total}
          </div>
          <div dir="ltr" className="mt-1 text-2xl font-extrabold tabular-nums text-teal-200">
            {fmtTime(result.time)}
          </div>
          <div className="text-xs text-white/55">
            أفضل زمن: <span dir="ltr">{fmtTime(result.best)}</span>
          </div>
        </div>
        <ol className="space-y-1">
          {result.standings.map((s, i) => (
            <li key={s.name + i} className={`cut-sm anim-slideIn flex items-center justify-between px-3 py-0.5 text-sm ${s.player ? "bg-amber-400 text-night" : "bg-white/10"}`} style={{ animationDelay: `${i * 0.08}s` }}>
              <span className="font-extrabold">
                {i + 1}. {s.name}
              </span>
              <span dir="ltr" className="tabular-nums">
                {s.time ? fmtTime(s.time) : "—"}
              </span>
            </li>
          ))}
        </ol>
        <div className="flex justify-around text-center">
          <div className="cut-sm bg-white/10 px-6 py-2">
            <div className="text-xs text-white/60">رصيد</div>
            <div className="text-xl font-extrabold text-amber-300">+{fmtNum(result.credits)}</div>
          </div>
          <div className="cut-sm bg-white/10 px-6 py-2">
            <div className="text-xs text-white/60">خبرة</div>
            <div className="text-xl font-extrabold text-teal-200">+{fmtNum(result.xp)}</div>
          </div>
        </div>
        <div ref={first} className="flex flex-col gap-1.5">
          <Btn game={game} variant="primary" className="py-2" onClick={() => game.continueAfterRace()}>
            ▶ متابعة القيادة
          </Btn>
          <div className="grid grid-cols-2 gap-1.5">
            <Btn game={game} className="py-2 text-sm" onClick={() => game.startEvent(result.eventId)}>
              🔁 إعادة السباق
            </Btn>
            <Btn game={game} className="py-2 text-sm" onClick={() => game.toMenu()}>
              ⏏ القائمة الرئيسية
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PhotoHint({ game }: { game: Game }) {
  return (
    <div dir="rtl" className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center">
      <div className="cut-sm glass pointer-events-auto flex items-center gap-4 px-5 py-2 text-sm text-white">
        <span>📸 وضع التصوير — اسحب للتدوير • العجلة للتقريب</span>
        <button
          className="font-extrabold text-teal-200"
          onClick={() => {
            game.renderer.domElement.toBlob((b) => {
              if (!b) return;
              const a = document.createElement("a");
              a.href = URL.createObjectURL(b);
              a.download = "sarab-photo.png";
              a.click();
            });
          }}
          onPointerDown={() => game.tick(0)}
        >
          حفظ الصورة
        </button>
        <button className="font-extrabold text-amber-300" onClick={() => game.resume()}>
          خروج (Esc)
        </button>
      </div>
    </div>
  );
}

export function TouchControls({ game }: { game: Game }) {
  useEffect(
    () => () => {
      game.input.touch = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
    },
    [game],
  );
  const hold = (on: () => void, off: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      on();
    },
    onPointerUp: off,
    onPointerCancel: off,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const t = game.input.touch;
  const btn = "pointer-events-auto flex items-center justify-center rounded-full border-2 border-white/30 bg-black/35 text-2xl font-extrabold text-white active:bg-teal-400/50 select-none";
  return (
    <div dir="ltr" className="pointer-events-none absolute inset-0 z-30 touch-none">
      <div className="absolute bottom-6 left-4 flex gap-4">
        <div className={`${btn} h-20 w-20`} {...hold(() => (game.input.touch.steer = -1), () => (t.steer = game.input.touch.steer = 0))}>
          ◀
        </div>
        <div className={`${btn} h-20 w-20`} {...hold(() => (game.input.touch.steer = 1), () => (game.input.touch.steer = 0))}>
          ▶
        </div>
      </div>
      <div className="absolute bottom-6 right-4 flex items-end gap-3">
        <div className="flex flex-col gap-3">
          <div className={`${btn} h-14 w-14 text-base`} {...hold(() => (game.input.touch.boost = true), () => (game.input.touch.boost = false))}>
            N₂O
          </div>
          <div className={`${btn} h-14 w-14 text-base`} {...hold(() => (game.input.touch.handbrake = true), () => (game.input.touch.handbrake = false))}>
            DRIFT
          </div>
        </div>
        <div className={`${btn} h-20 w-20`} {...hold(() => (game.input.touch.brake = 1), () => (game.input.touch.brake = 0))}>
          ▼
        </div>
        <div className={`${btn} h-24 w-24 bg-teal-500/30`} {...hold(() => (game.input.touch.throttle = 1), () => (game.input.touch.throttle = 0))}>
          ▲
        </div>
      </div>
      <div className="absolute right-4 top-56 flex flex-col gap-3">
        <button className={`${btn} h-12 w-12 text-lg`} onClick={() => game.pause()}>
          ⏸
        </button>
        <button className={`${btn} h-12 w-12 text-lg`} onClick={() => game.cycleCamera()}>
          🎥
        </button>
        <button className={`${btn} h-12 w-12 text-lg`} onClick={() => game.resetCar()}>
          ↺
        </button>
      </div>
    </div>
  );
}
