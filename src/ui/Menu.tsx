import { useEffect, useState } from "react";
import type { Game } from "../game/game";
import { CARS, PAINTS } from "../game/config";
import { EVENTS, STARS } from "../game/world/layout";
import { levelOf } from "../game/save";
import { cn } from "../utils/cn";
import { Btn, Emblem, fmtNum, fmtTime, KeyCap, Wordmark } from "./common";
import { Controls, SettingsPanel } from "./Settings";

type Tab = "adventure" | "events" | "garage" | "settings" | "about";
const TABS: [Tab, string][] = [
  ["adventure", "المغامرة"],
  ["events", "السباقات"],
  ["garage", "الكراج"],
  ["settings", "الإعدادات"],
  ["about", "حول اللعبة"],
];

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

function Tile({ title, sub, icon, onClick, game, className, accent }: { title: string; sub: string; icon: string; onClick: () => void; game: Game; className?: string; accent: string }) {
  return (
    <button
      data-nav
      onPointerEnter={() => game.audio.ui("hover")}
      onClick={() => {
        game.audio.ui("select");
        onClick();
      }}
      className={cn("cut group relative overflow-hidden text-right transition duration-200 hover:-translate-y-1 hover:brightness-110", className)}
      style={{ background: accent }}
    >
      <div className="pattern absolute inset-0 opacity-80" />
      <div className="absolute -left-2 -top-3 text-7xl opacity-30 transition-transform duration-300 group-hover:scale-125">{icon}</div>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-8 lg:p-4 lg:pt-10">
        <div className="text-xl font-extrabold text-white drop-shadow lg:text-2xl">{title}</div>
        <div className="text-sm text-white/80">{sub}</div>
      </div>
    </button>
  );
}

function Stat({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-20 text-white/70">{label}</span>
      <div className="h-2 flex-1 bg-white/10">
        <div className="h-full bg-gradient-to-l from-teal-300 to-amber-300 transition-all duration-500" style={{ width: `${Math.round(Math.min(1, v) * 100)}%` }} />
      </div>
    </div>
  );
}

function Garage({ game }: { game: Game }) {
  const [sel, setSel] = useState(game.player.spec.id);
  const [, force] = useState(0);
  const spec = CARS.find((c) => c.id === sel)!;
  const owned = game.profile.owned.includes(sel);
  const paint = game.profile.paints[sel] ?? 0;
  useEffect(() => {
    game.garageView = true;
    return () => {
      game.garageView = false;
      game.restoreCar();
    };
  }, [game]);
  return (
    <div className="scroll-thin anim-fadeUp flex max-h-[calc(100vh-130px)] flex-col gap-2 overflow-y-auto pl-1 pb-2">
      <div className="grid grid-cols-4 gap-1.5">
        {CARS.map((c) => (
          <button
            data-nav
            key={c.id}
            onClick={() => {
              game.audio.ui("select");
              setSel(c.id);
              game.selectCar(c.id);
            }}
            className={cn("cut-sm px-2 py-1.5 text-right transition", sel === c.id ? "bg-teal-300 text-night" : "bg-white/10 text-white hover:bg-white/20")}
          >
            <div className="truncate text-sm font-extrabold lg:text-base">{c.name}</div>
            <div className="truncate text-[11px] opacity-70">{game.profile.owned.includes(c.id) ? c.tag : `🔒 ${fmtNum(c.price)} رصيد`}</div>
          </button>
        ))}
      </div>
      <div className="cut glass p-3 lg:p-4">
        <div className="mb-1 flex items-baseline justify-between">
          <div className="text-2xl font-extrabold text-white">{spec.name}</div>
          <div className="text-sm text-amber-300">{spec.tag}</div>
        </div>
        <p className="mb-2 text-sm text-white/70">{spec.description}</p>
        <div className="space-y-1.5">
          <Stat label="السرعة" v={spec.topSpeed / 105} />
          <Stat label="التسارع" v={spec.accel / 14.5} />
          <Stat label="التماسك" v={spec.grip / 1.6} />
          <Stat label="الطرق الوعرة" v={spec.offroad} />
        </div>
        <div className="mt-3 text-sm text-white/70">الطلاء: {PAINTS[paint].name}</div>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {PAINTS.map((p, i) => (
            <button
              data-nav
              key={p.name}
              title={p.name}
              aria-label={p.name}
              onClick={() => {
                game.audio.ui("select");
                game.setPaint(i);
                force((n) => n + 1);
              }}
              className={cn("h-7 w-7 rounded-full border-2 transition hover:scale-110", i === paint ? "border-white ring-2 ring-teal-300" : "border-white/25")}
              style={{ background: `radial-gradient(circle at 35% 30%, #ffffff55, ${hex(p.color)} 45%, ${hex(p.color)})` }}
            />
          ))}
        </div>
        <div className="mt-3">
          {owned ? (
            <Btn
              game={game}
              variant="primary"
              className="w-full"
              onClick={() => {
                game.selectCar(sel);
                game.freeRoam();
              }}
            >
              🚗 انطلق بهذه السيارة
            </Btn>
          ) : (
            <Btn
              game={game}
              variant="amber"
              className="w-full"
              disabled={game.profile.credits < spec.price}
              onClick={() => {
                game.buyCar(sel);
                force((n) => n + 1);
              }}
            >
              {game.profile.credits >= spec.price ? `شراء مقابل ${fmtNum(spec.price)}` : `تحتاج ${fmtNum(spec.price - game.profile.credits)} رصيد إضافي`}
            </Btn>
          )}
        </div>
      </div>
      <div className="text-xs text-white/50">اسحب بالفأرة لتدوير السيارة • العجلة للتقريب</div>
    </div>
  );
}

function Events({ game }: { game: Game }) {
  return (
    <div className="scroll-thin anim-fadeUp flex max-h-[68vh] flex-col gap-2 overflow-y-auto pl-1">
      {EVENTS.map((e, i) => {
        const best = game.profile.best[e.id];
        const car = CARS.find((c) => c.id === e.recommended)!;
        return (
          <button
            data-nav
            key={e.id}
            onPointerEnter={() => game.audio.ui("hover")}
            onClick={() => {
              game.audio.ui("start");
              game.startEvent(e.id);
            }}
            className="anim-slideIn cut glass group flex items-center gap-4 p-4 text-right transition hover:bg-teal-400/20"
            style={{ animationDelay: `${i * 0.05}s` }}
          >
            <div className="text-4xl">{e.icon}</div>
            <div className="flex-1">
              <div className="text-xl font-extrabold text-white group-hover:text-teal-200">{e.name}</div>
              <div className="text-sm text-white/65">{e.subtitle}</div>
              <div className="mt-1 text-xs text-white/50">
                المقترحة: {car.name} • {e.opponents} منافسين
              </div>
            </div>
            <div className="text-left">
              <div className="text-lg font-extrabold text-amber-300" dir="ltr">
                {fmtNum(e.reward)} CR
              </div>
              <div className="text-xs text-white/55" dir="ltr">
                {best ? `★ ${fmtTime(best)}` : "—"}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function About() {
  return (
    <div className="scroll-thin anim-fadeUp cut glass max-h-[68vh] overflow-y-auto p-5 text-sm leading-7 text-white/80">
      <p className="mb-3">
        <b className="text-white">سراب</b> لعبة قيادة مفتوحة أصلية. عالمها وشخصياتها وشعارها ومقدمتها من تصميم خاص، وهي غير مرتبطة بأي لعبة أو شركة أو علامة تجارية.
      </p>
      <div className="font-extrabold text-teal-200">الأصول المستعملة وتراخيصها</div>
      <ul className="list-inside list-disc" dir="ltr" style={{ textAlign: "left" }}>
        <li>“Car Concept” model — Khronos Group / Eric Chadwick, CC-BY 4.0 (logos removed, optimised), based on a CC0 model by Unity Fan.</li>
        <li>“RobotExpressive” mascot — Tomás Laulhé, CC0 (recoloured).</li>
        <li>HDRI skies and PBR textures — Poly Haven, CC0.</li>
        <li>Engine, wind, crash, horn, crowd and firework sounds — OpenGameArt.org, CC0.</li>
        <li>Music: “Unsolicited Trailer Music”, “Electronic Outlaw”, “Virtual Rush”, “Hyperflight Racing” — OpenGameArt.org, CC0.</li>
        <li>Fonts: Tajawal and Reem Kufi — SIL Open Font License.</li>
        <li>Engine: three.js (MIT).</li>
      </ul>
      <div className="mt-4 font-extrabold text-teal-200">التحكم</div>
      <Controls />
    </div>
  );
}

export function MainMenu({ game, onReplayIntro }: { game: Game; onReplayIntro: () => void }) {
  const [tab, setTab] = useState<Tab>("adventure");
  const profile = game.profile;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const i = TABS.findIndex(([t]) => t === tab);
      if (e.code === "KeyE" || e.code === "PageDown") {
        setTab(TABS[(i + 1) % TABS.length][0]);
        game.audio.ui("select");
      } else if (e.code === "KeyQ" || e.code === "PageUp") {
        setTab(TABS[(i + TABS.length - 1) % TABS.length][0]);
        game.audio.ui("select");
      } else if (e.code === "Escape") {
        game.audio.ui("back");
        game.toTitle();
      } else if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        const items = Array.from(document.querySelectorAll<HTMLElement>("#menu-root [data-nav]:not([disabled])"));
        if (!items.length) return;
        const cur = items.indexOf(document.activeElement as HTMLElement);
        if ((document.activeElement as HTMLInputElement)?.type === "range" && (e.code === "ArrowLeft" || e.code === "ArrowRight")) return;
        const dir = e.code === "ArrowDown" || e.code === "ArrowLeft" ? 1 : -1;
        const next = items[cur < 0 ? 0 : (cur + dir + items.length) % items.length];
        next.focus();
        game.audio.ui("hover");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [tab, game]);

  useEffect(
    () =>
      game.on((type, data) => {
        if (type !== "action" || game.input.lastDevice !== "gamepad") return;
        if (data === "confirm") (document.activeElement as HTMLElement | null)?.click?.();
      }),
    [game],
  );

  return (
    <div id="menu-root" dir="rtl" className="pointer-events-none absolute inset-0 z-30 flex flex-col text-white">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#060a17]/90 via-[#060a17]/35 to-transparent" />
      <header className="pointer-events-auto relative flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-8">
        <div className="flex items-center gap-2">
          <Emblem size={46} />
          <Wordmark className="text-3xl lg:text-4xl" />
        </div>
        <nav className="flex flex-1 flex-wrap justify-center gap-0.5 lg:gap-1">
          <span className="hidden items-center lg:flex">
            <KeyCap>Q</KeyCap>
          </span>
          {TABS.map(([t, label]) => (
            <button
              key={t}
              onPointerEnter={() => game.audio.ui("hover")}
              onClick={() => {
                game.audio.ui("select");
                setTab(t);
              }}
              className={cn("cut-slant px-3 py-1.5 text-sm font-extrabold transition lg:px-6 lg:py-2 lg:text-base", tab === t ? "bg-amber-400 text-night" : "bg-black/35 text-white/80 hover:bg-white/15")}
            >
              {label}
            </button>
          ))}
          <span className="hidden items-center lg:flex">
            <KeyCap>E</KeyCap>
          </span>
        </nav>
        <div className="cut-sm glass flex items-center gap-3 px-3 py-1.5 lg:gap-4 lg:px-4">
          <div className="text-center">
            <div className="text-[10px] text-white/55">المستوى</div>
            <div className="text-xl font-extrabold text-teal-200">{levelOf(profile.xp)}</div>
          </div>
          <div className="h-8 w-px bg-white/20" />
          <div className="text-center">
            <div className="text-[10px] text-white/55">الرصيد</div>
            <div className="text-xl font-extrabold text-amber-300" dir="ltr">
              {fmtNum(profile.credits)}
            </div>
          </div>
          <div className="h-8 w-px bg-white/20" />
          <div className="text-center">
            <div className="text-[10px] text-white/55">النجوم</div>
            <div className="text-xl font-extrabold text-white" dir="ltr">
              {profile.stars.length}/{STARS.length}
            </div>
          </div>
        </div>
      </header>

      <main className="relative flex flex-1 justify-start overflow-hidden px-4 pb-4 sm:px-8">
        <div key={tab} className="pointer-events-auto mt-1 w-full max-w-[min(560px,52vw)] self-start max-md:max-w-full">
          {tab === "adventure" && (
            <div className="anim-fadeUp grid grid-cols-2 gap-3">
              <Tile game={game} title="القيادة الحرة" sub="عالم مفتوح: ساحل، واحة، كثبان، قمم" icon="🗺️" className="col-span-2 h-[24vh] min-h-28" accent="linear-gradient(135deg,#0f6e78,#0b1530 70%)" onClick={() => game.freeRoam()} />
              <Tile game={game} title="جائزة المهرجان" sub="سباق حلبة • 3 لفات" icon="🏁" className="h-[17vh] min-h-24" accent="linear-gradient(135deg,#b4531a,#2a1030)" onClick={() => game.startEvent("gp")} />
              <Tile game={game} title="غارة الكثبان" sub="طرق وعرة وقفزات" icon="🏜️" className="h-[17vh] min-h-24" accent="linear-gradient(135deg,#a87422,#3a1c10)" onClick={() => game.startEvent("dunes")} />
              <Tile game={game} title="ليلة الأضواء" sub="سباق ليلي بالألعاب النارية" icon="🎆" className="h-[14vh] min-h-20" accent="linear-gradient(135deg,#3b2a8f,#070b18)" onClick={() => game.startEvent("neon")} />
              <Tile game={game} title="المقدمة السينمائية" sub="شاهدها من جديد" icon="🎬" className="h-[14vh] min-h-20" accent="linear-gradient(135deg,#7a1f45,#14081c)" onClick={onReplayIntro} />
            </div>
          )}
          {tab === "events" && <Events game={game} />}
          {tab === "garage" && <Garage game={game} />}
          {tab === "settings" && (
            <div className="scroll-thin anim-fadeUp cut glass max-h-[70vh] overflow-y-auto p-5">
              <SettingsPanel game={game} />
            </div>
          )}
          {tab === "about" && <About />}
        </div>
      </main>
      <footer className="relative flex gap-4 px-4 pb-3 text-xs text-white/55 sm:px-8">
        <span>
          <KeyCap>Enter</KeyCap> اختيار
        </span>
        <span>
          <KeyCap>Esc</KeyCap> رجوع
        </span>
        <span>
          <KeyCap>↑↓</KeyCap> تنقل
        </span>
      </footer>
    </div>
  );
}
