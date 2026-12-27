import { useEffect, useState } from "react";
import { Emblem, KeyCap, Wordmark } from "./common";
import type { Game } from "../game/game";

const TIPS = [
  "استعمل فرملة اليد (مسافة) لبدء الانجراف ثم ابقِ على الوقود.",
  "الانجراف والقفز وتفادي السيارات يملأ خزان النيترو.",
  "اجمع النجوم الثمانية المنتشرة في الصحراء والجبال والساحل.",
  "اضغط C لتغيير الكاميرا، بما فيها منظر داخل المقصورة.",
  "مركبة الضبّ باغي هي الأفضل فوق الكثبان.",
  "اضغط F لوضع التصوير والتقط أجمل اللقطات.",
];

export function Loading({ progress, label, ready, onStart }: { progress: number; label: string; ready: boolean; onStart: (intro: boolean) => void }) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3200);
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const key = (e: KeyboardEvent) => {
      if (e.code === "Tab") return;
      e.preventDefault();
      onStart(true);
    };
    let pad = 0;
    const poll = () => {
      const p = Array.from(navigator.getGamepads?.() ?? []).find(Boolean);
      if (p && p.buttons.some((b) => b.pressed)) onStart(true);
      else pad = requestAnimationFrame(poll);
    };
    const t = setTimeout(() => {
      window.addEventListener("keydown", key);
      pad = requestAnimationFrame(poll);
    }, 150);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", key);
      cancelAnimationFrame(pad);
    };
  }, [ready, onStart]);

  return (
    <div
      dir="rtl"
      className={`absolute inset-0 z-50 flex flex-col items-center justify-center text-white transition-colors duration-700 ${ready ? "bg-black/45" : "bg-[#070b18]"}`}
      onClick={() => ready && onStart(true)}
    >
      <div className="pattern pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(0,0,0,0.75)_100%)]" />
      <div className="relative flex flex-col items-center px-6 text-center">
        <Emblem size={104} className={ready ? "" : "anim-spin-slow"} />
        <Wordmark className="mt-2 text-7xl sm:text-8xl" />
        <div className="text-lg font-medium tracking-wide text-sand/90">مهرجان الطريق المفتوح</div>
        {!ready ? (
          <div className="mt-10 w-[min(520px,80vw)]">
            <div className="h-1.5 w-full overflow-hidden bg-white/10">
              <div className="h-full bg-gradient-to-l from-teal-300 via-amber-300 to-orange-500 transition-[width] duration-300" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <div className="mt-3 flex justify-between text-sm text-white/60">
              <span>{label}…</span>
              <span dir="ltr">{Math.round(progress * 100)}%</span>
            </div>
            <div key={tip} className="anim-fadeUp mt-8 min-h-12 text-base text-white/80">
              💡 {TIPS[tip]}
            </div>
          </div>
        ) : (
          <div className="anim-fadeUp mt-10 flex flex-col items-center gap-4">
            <button
              className="cut bg-gradient-to-l from-amber-300 to-orange-500 px-12 py-4 text-2xl font-extrabold text-night shadow-[0_0_40px_rgba(255,140,40,0.45)] transition hover:scale-105"
              onClick={(e) => {
                e.stopPropagation();
                onStart(true);
              }}
            >
              اضغط للدخول
            </button>
            <div className="anim-pulse-soft text-sm text-white/70">أو اضغط أي زر — يُنصح بسماعات الرأس 🎧</div>
            <button
              className="mt-2 text-sm text-white/50 underline-offset-4 hover:text-teal-200 hover:underline"
              onClick={(e) => {
                e.stopPropagation();
                onStart(false);
              }}
            >
              تخطي المقدمة السينمائية
            </button>
          </div>
        )}
      </div>
      <div className="absolute bottom-4 text-xs text-white/35">لعبة أصلية مستقلة • أصول مرخّصة للاستخدام الحر (التفاصيل في «حول اللعبة»)</div>
    </div>
  );
}

export function IntroOverlay({ game, caption }: { game: Game; caption: { text: string; sub: string; index: number; last: boolean } | null }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "Enter" || e.code === "Escape" || e.code === "Space") {
        e.preventDefault();
        game.skipIntro();
      }
    };
    const t = setTimeout(() => window.addEventListener("keydown", key), 600);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", key);
    };
  }, [game]);
  return (
    <div dir="rtl" className="pointer-events-none absolute inset-0 z-30 text-white">
      <div className="absolute inset-x-0 top-0 h-[9vh] bg-black" />
      <div className="absolute inset-x-0 bottom-0 h-[9vh] bg-black" />
      {caption && !caption.last && (
        <div key={caption.index} className="anim-fadeUp absolute inset-x-0 bottom-[13vh] text-center">
          <div className="text-3xl font-extrabold drop-shadow-[0_3px_12px_rgba(0,0,0,0.8)] sm:text-5xl">{caption.text}</div>
          <div className="mx-auto mt-3 h-1 w-40 bg-gradient-to-l from-transparent via-amber-300 to-transparent" />
          {caption.sub && <div className="mt-2 text-lg text-sand">{caption.sub}</div>}
        </div>
      )}
      {caption?.last && (
        <div className="absolute inset-x-0 top-[12vh] flex flex-col items-center" style={{ animationDelay: "1.2s" }}>
          <div className="anim-title flex flex-col items-center" style={{ animationDelay: "1.2s" }}>
            <Emblem size={92} />
            <Wordmark className="text-8xl drop-shadow-[0_6px_30px_rgba(0,0,0,0.55)] sm:text-9xl" />
            <div className="text-2xl font-extrabold text-white drop-shadow-lg">مهرجان الطريق المفتوح</div>
          </div>
        </div>
      )}
      <button className="pointer-events-auto absolute bottom-[2.4vh] left-6 flex items-center gap-2 text-sm text-white/70 hover:text-white" onClick={() => game.skipIntro()}>
        <KeyCap>Enter</KeyCap> تخطي
      </button>
    </div>
  );
}

export function TitleScreen({ onContinue }: { onContinue: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "Enter" || e.code === "Space" || e.code === "NumpadEnter") {
        e.preventDefault();
        onContinue();
      }
    };
    let pad = 0;
    const poll = () => {
      const p = Array.from(navigator.getGamepads?.() ?? []).find(Boolean);
      if (p && (p.buttons[0]?.pressed || p.buttons[9]?.pressed)) onContinue();
      else pad = requestAnimationFrame(poll);
    };
    const t = setTimeout(() => {
      window.addEventListener("keydown", key);
      pad = requestAnimationFrame(poll);
    }, 500);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(pad);
      window.removeEventListener("keydown", key);
    };
  }, [onContinue]);
  return (
    <div dir="rtl" className="absolute inset-0 z-30 cursor-pointer text-white" onClick={onContinue}>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/70" />
      <div className="absolute inset-x-0 top-[7vh] flex flex-col items-center">
        <div className="anim-title flex flex-col items-center">
          <Emblem size={86} />
          <Wordmark className="text-8xl drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)] sm:text-9xl" />
          <div className="text-xl font-extrabold drop-shadow-lg sm:text-2xl">مهرجان الطريق المفتوح</div>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-[4vh] flex flex-col items-center gap-2">
        <div className="anim-pulse-soft cut bg-night/80 px-10 py-3 text-2xl font-extrabold">
          اضغط <span className="text-amber-300">Enter</span> للبدء
        </div>
      </div>
      <div className="absolute bottom-4 left-5 text-xs text-white/50" dir="ltr">
        SARAB v1.0 — an original open-road festival game
      </div>
    </div>
  );
}
