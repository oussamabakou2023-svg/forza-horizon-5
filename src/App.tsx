import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type Mode } from "./game/game";
import type { RaceResult } from "./game/gameplay";
import { IntroOverlay, Loading, TitleScreen } from "./ui/screens";
import { MainMenu } from "./ui/Menu";
import { Hud } from "./ui/Hud";
import { MapScreen, PauseMenu, PhotoHint, Results, TouchControls } from "./ui/Overlays";

type Caption = { text: string; sub: string; index: number; last: boolean };

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const fade = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [mode, setMode] = useState<Mode>("loading");
  const [progress, setProgress] = useState({ p: 0, label: "تشغيل المحرك" });
  const [caption, setCaption] = useState<Caption | null>(null);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [, setProfileTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [touch, setTouch] = useState(() => window.matchMedia?.("(pointer: coarse)").matches ?? false);

  useEffect(() => {
    let g: Game;
    try {
      g = new Game(host.current!);
    } catch (e) {
      console.error(e);
      setError("تعذّر تشغيل WebGL. الرجاء تفعيل تسريع العتاد أو استعمال متصفح حديث.");
      return;
    }
    const off = g.on((type, data) => {
      if (type === "mode") setMode(data as Mode);
      else if (type === "caption") setCaption(data as Caption);
      else if (type === "results") setResult(data as RaceResult);
      else if (type === "profile") setProfileTick((n) => n + 1);
      else if (type === "cinematicEnd") {
        setCaption(null);
        g.toTitle();
      } else if (type === "frame" && fade.current) {
        fade.current.style.opacity = String(g.hud.fade);
      }
    });
    setGame(g);
    (window as unknown as { __sarab: Game }).__sarab = g;
    g.load((p, label) => setProgress({ p, label })).catch((e) => {
      console.error(e);
      setError(`حدث خطأ أثناء التحميل: ${String(e?.message ?? e)}`);
    });
    const onTouch = () => setTouch(true);
    window.addEventListener("touchstart", onTouch, { once: true });
    return () => {
      off();
      window.removeEventListener("touchstart", onTouch);
      g.dispose();
    };
  }, []);

  const onStart = useCallback(
    (intro: boolean) => {
      if (game && game.mode === "ready") {
        game.audio.ctx?.resume();
        void game.start(intro);
      }
    },
    [game],
  );
  const toMenu = useCallback(() => {
    if (!game || game.mode !== "title") return;
    game.audio.ui("start");
    game.toMenu();
  }, [game]);
  const replay = useCallback(() => game?.playIntro(), [game]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <div ref={host} className="absolute inset-0" />
      <div ref={fade} className="pointer-events-none absolute inset-0 z-10 bg-black" style={{ opacity: 0 }} />
      {(mode === "loading" || mode === "ready") && !error && <Loading progress={progress.p} label={progress.label} ready={mode === "ready"} onStart={onStart} />}
      {game && mode === "intro" && <IntroOverlay game={game} caption={caption} />}
      {game && mode === "title" && <TitleScreen onContinue={toMenu} />}
      {game && mode === "menu" && <MainMenu game={game} onReplayIntro={replay} />}
      {game && (mode === "drive" || mode === "paused") && <Hud game={game} touch={touch} />}
      {game && mode === "drive" && touch && <TouchControls game={game} />}
      {game && mode === "paused" && <PauseMenu game={game} />}
      {game && mode === "map" && <MapScreen game={game} />}
      {game && mode === "results" && result && <Results game={game} result={result} />}
      {game && mode === "photo" && <PhotoHint game={game} />}
      {error && (
        <div dir="rtl" className="absolute inset-0 z-50 flex items-center justify-center bg-[#070b18] p-8 text-center text-lg text-white">
          {error}
        </div>
      )}
    </div>
  );
}
