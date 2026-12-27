import { clamp } from "./math";
import type { Controls } from "./vehicles/physics";

export type Action = "camera" | "reset" | "map" | "pause" | "horn" | "radio" | "confirm" | "back" | "photo";

export class Input {
  keys = new Set<string>();
  touch = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  private steerKb = 0;
  private padPrev: boolean[] = [];
  onAction: ((a: Action) => void) | null = null;
  lastDevice: "keyboard" | "gamepad" | "touch" = "keyboard";

  private down = (e: KeyboardEvent) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(e.code)) e.preventDefault();
    this.lastDevice = "keyboard";
    if (!e.repeat) {
      const map: Record<string, Action> = {
        KeyC: "camera",
        KeyR: "reset",
        KeyM: "map",
        Escape: "pause",
        KeyP: "pause",
        KeyH: "horn",
        KeyQ: "radio",
        KeyF: "photo",
        Enter: "confirm",
        NumpadEnter: "confirm",
        Backspace: "back",
      };
      const a = map[e.code];
      if (a) this.onAction?.(a);
    }
    this.keys.add(e.code);
  };
  private up = (e: KeyboardEvent) => this.keys.delete(e.code);
  private blur = () => this.keys.clear();

  constructor() {
    window.addEventListener("keydown", this.down);
    window.addEventListener("keyup", this.up);
    window.addEventListener("blur", this.blur);
  }

  dispose() {
    window.removeEventListener("keydown", this.down);
    window.removeEventListener("keyup", this.up);
    window.removeEventListener("blur", this.blur);
  }

  pressed(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  private gamepad(): Controls | null {
    const pads = navigator.getGamepads?.() ?? [];
    const p = Array.from(pads).find((g) => g && g.connected);
    if (!p) return null;
    const btn = (i: number) => p.buttons[i]?.pressed ?? false;
    const val = (i: number) => p.buttons[i]?.value ?? 0;
    const actions: [number, Action][] = [
      [3, "camera"],
      [9, "pause"],
      [8, "map"],
      [4, "radio"],
      [10, "horn"],
      [0, "confirm"],
      [1, "back"],
      [13, "reset"],
    ];
    for (const [i, a] of actions) {
      const now = btn(i);
      if (now && !this.padPrev[i]) this.onAction?.(a);
      this.padPrev[i] = now;
    }
    let ax = p.axes[0] ?? 0;
    ax = Math.abs(ax) < 0.1 ? 0 : (ax - Math.sign(ax) * 0.1) / 0.9;
    const c: Controls = {
      throttle: val(7),
      brake: val(6),
      steer: Math.sign(ax) * Math.pow(Math.abs(ax), 1.4),
      handbrake: btn(0),
      boost: btn(1) || btn(2) || btn(5),
    };
    if (c.throttle > 0.05 || c.brake > 0.05 || Math.abs(c.steer) > 0.05) this.lastDevice = "gamepad";
    return c;
  }

  read(dt: number): Controls {
    const left = this.pressed("ArrowLeft", "KeyA");
    const right = this.pressed("ArrowRight", "KeyD");
    const target = (right ? 1 : 0) - (left ? 1 : 0);
    const rate = target === 0 ? 7 : Math.sign(target) !== Math.sign(this.steerKb) ? 9 : 3.8;
    this.steerKb += clamp(target - this.steerKb, -rate * dt, rate * dt);
    let c: Controls = {
      throttle: this.pressed("ArrowUp", "KeyW") ? 1 : 0,
      brake: this.pressed("ArrowDown", "KeyS") ? 1 : 0,
      steer: this.steerKb,
      handbrake: this.pressed("Space"),
      boost: this.pressed("ShiftLeft", "ShiftRight", "KeyN", "KeyE"),
    };
    const t = this.touch;
    if (t.throttle || t.brake || t.steer || t.handbrake || t.boost) {
      this.lastDevice = "touch";
      c = {
        throttle: Math.max(c.throttle, t.throttle),
        brake: Math.max(c.brake, t.brake),
        steer: clamp(c.steer + t.steer, -1, 1),
        handbrake: c.handbrake || t.handbrake,
        boost: c.boost || t.boost,
      };
    }
    const g = this.gamepad();
    if (g) {
      c = {
        throttle: Math.max(c.throttle, g.throttle),
        brake: Math.max(c.brake, g.brake),
        steer: Math.abs(g.steer) > Math.abs(c.steer) ? g.steer : c.steer,
        handbrake: c.handbrake || g.handbrake,
        boost: c.boost || g.boost,
      };
    }
    return c;
  }
}
