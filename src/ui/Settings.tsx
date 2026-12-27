import { useState } from "react";
import type { Game } from "../game/game";
import { PRESETS, type PresetName } from "../game/config";
import { CAM_LABELS, CAM_MODES } from "../game/camera";
import type { Quality } from "../game/fx/postfx";
import { cn } from "../utils/cn";
import { Btn } from "./common";

const QUALITY: [Quality | "auto", string][] = [
  ["auto", "تلقائي"],
  ["low", "منخفض"],
  ["medium", "متوسط"],
  ["high", "عالٍ"],
  ["ultra", "خرافي"],
];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-3">
      <div className="text-base font-extrabold text-white/90">{label}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children, game }: { on: boolean; onClick: () => void; children: React.ReactNode; game: Game }) {
  return (
    <button
      data-nav
      onPointerEnter={() => game.audio.ui("hover")}
      onClick={() => {
        game.audio.ui("select");
        onClick();
      }}
      className={cn("cut-sm px-3.5 py-1.5 text-sm font-bold transition", on ? "bg-teal-300 text-night" : "bg-white/10 text-white hover:bg-white/20")}
    >
      {children}
    </button>
  );
}

export function SettingsPanel({ game, inRace }: { game: Game; inRace?: boolean }) {
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);
  const s = game.profile.settings;
  return (
    <div>
      <Row label="جودة الرسوم">
        {QUALITY.map(([q, l]) => (
          <Chip
            game={game}
            key={q}
            on={s.quality === q}
            onClick={() => {
              game.setQuality(q);
              refresh();
            }}
          >
            {l}
          </Chip>
        ))}
      </Row>
      {!inRace && (
        <Row label="وقت اليوم">
          {(Object.keys(PRESETS) as PresetName[]).map((p) => (
            <Chip
              game={game}
              key={p}
              on={s.preset === p}
              onClick={() => {
                game.setTimeOfDay(p);
                refresh();
              }}
            >
              {PRESETS[p].label}
            </Chip>
          ))}
        </Row>
      )}
      <Row label="كاميرا القيادة">
        {CAM_MODES.map((m) => (
          <Chip
            game={game}
            key={m}
            on={s.camera === m}
            onClick={() => {
              game.setCamera(m);
              refresh();
            }}
          >
            {CAM_LABELS[m]}
          </Chip>
        ))}
      </Row>
      <Row label="حركة المرور">
        <Chip
          game={game}
          on={s.traffic}
          onClick={() => {
            game.setTraffic(true);
            refresh();
          }}
        >
          مفعّلة
        </Chip>
        <Chip
          game={game}
          on={!s.traffic}
          onClick={() => {
            game.setTraffic(false);
            refresh();
          }}
        >
          معطّلة
        </Chip>
      </Row>
      <Row label="الموسيقى">
        <input
          data-nav
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.music}
          onChange={(e) => {
            game.setVolumes(+e.target.value, s.sfx);
            refresh();
          }}
          className="w-52"
          dir="ltr"
        />
      </Row>
      <Row label="المؤثرات">
        <input
          data-nav
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.sfx}
          onChange={(e) => {
            game.setVolumes(s.music, +e.target.value);
            refresh();
          }}
          className="w-52"
          dir="ltr"
        />
      </Row>
      <Row label="الشاشة">
        <Btn
          game={game}
          className="py-1.5 text-sm"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void document.documentElement.requestFullscreen?.().catch(() => {});
          }}
        >
          ⛶ ملء الشاشة
        </Btn>
      </Row>
    </div>
  );
}

export function Controls() {
  const rows: [string, string][] = [
    ["W / ↑", "تسارع"],
    ["S / ↓", "فرملة / رجوع"],
    ["A D / ← →", "التوجيه"],
    ["مسافة", "فرملة اليد (انجراف)"],
    ["Shift", "نيترو"],
    ["C", "تغيير الكاميرا"],
    ["R", "إعادة السيارة للطريق"],
    ["M", "خريطة العالم"],
    ["Q", "محطة الراديو"],
    ["H", "البوق"],
    ["F", "وضع التصوير"],
    ["Esc", "إيقاف مؤقت"],
  ];
  return (
    <div>
      <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-white/10 py-1.5 text-sm">
            <span className="text-white/75">{v}</span>
            <span dir="ltr" className="font-bold text-teal-200">
              {k}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3 text-xs text-white/55">🎮 يد التحكم: RT تسارع • LT فرملة • A انجراف • B/X نيترو • Y كاميرا • LB راديو • Start إيقاف</div>
    </div>
  );
}
