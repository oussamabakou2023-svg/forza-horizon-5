import type { PresetName } from "./config";
import type { Quality } from "./fx/postfx";
import type { CamMode } from "./camera";

export interface Profile {
  xp: number;
  credits: number;
  owned: string[];
  car: string;
  paints: Record<string, number>;
  stars: number[];
  boards: number[];
  best: Record<string, number>;
  traps: Record<string, number>;
  drifts: Record<string, number>;
  settings: {
    quality: Quality | "auto";
    preset: PresetName;
    music: number;
    sfx: number;
    traffic: boolean;
    camera: CamMode;
  };
}

const KEY = "sarab-save-v1";

export function defaultProfile(): Profile {
  return {
    xp: 0,
    credits: 9000,
    owned: ["shihab"],
    car: "shihab",
    paints: { shihab: 0, dhab: 1, saqr: 2, shihabR: 7 },
    stars: [],
    boards: [],
    best: {},
    traps: {},
    drifts: {},
    settings: { quality: "auto", preset: "sunset", music: 0.55, sfx: 0.85, traffic: true, camera: "chase" },
  };
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const d = defaultProfile();
      return { ...d, ...p, paints: { ...d.paints, ...p.paints }, settings: { ...d.settings, ...p.settings } };
    }
  } catch {
    /* storage unavailable */
  }
  return defaultProfile();
}

export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}

export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 1500)) + 1;
export const xpForLevel = (lv: number) => (lv - 1) * (lv - 1) * 1500;
