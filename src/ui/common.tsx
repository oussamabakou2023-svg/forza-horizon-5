import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../utils/cn";
import type { Game } from "../game/game";

export function Emblem({ size = 64, className }: { size?: number; className?: string }) {
  const pts = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 48 : 36.7;
    return `${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`;
  }).join(" ");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden>
      <defs>
        <linearGradient id="emb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd27a" />
          <stop offset="1" stopColor="#ff6a1a" />
        </linearGradient>
      </defs>
      <polygon points={pts} fill="url(#emb)" />
      <polygon points={pts} fill="#0b1530" transform="translate(50 50) scale(0.78) translate(-50 -50)" />
      <path d="M36 46a14 14 0 0 1 28 0z" fill="#ffb347" />
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${30 + i * 3.4} ${51 + i * 6.4}H${70 - i * 3.4}`} stroke="#18d0c6" strokeWidth="3" strokeLinecap="round" />
      ))}
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("brand-text font-kufi font-bold leading-[1.25] pb-1", className)}>سراب</span>;
}

export function Btn({
  children,
  className,
  variant = "ghost",
  game,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "amber" | "danger"; game?: Game | null; children: ReactNode }) {
  return (
    <button
      data-nav
      {...rest}
      onPointerEnter={() => game?.audio.ui("hover")}
      onClick={(e) => {
        game?.audio.ui("select");
        onClick?.(e);
        if (e.detail > 0) (e.currentTarget as HTMLButtonElement).blur();
      }}
      className={cn(
        "cut-sm relative px-5 py-2.5 text-base font-extrabold transition-all duration-150 disabled:opacity-40",
        variant === "primary" && "bg-gradient-to-l from-teal-300 to-teal-500 text-night hover:brightness-110 hover:-translate-y-0.5",
        variant === "amber" && "bg-gradient-to-l from-amber-300 to-orange-500 text-night hover:brightness-110 hover:-translate-y-0.5",
        variant === "ghost" && "bg-white/10 text-white hover:bg-white/20 hover:text-teal-200",
        variant === "danger" && "bg-red-500/20 text-red-200 hover:bg-red-500/40",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Stars({ n, of = 3 }: { n: number; of?: number }) {
  return (
    <span className="tracking-wider text-amber-300" dir="ltr">
      {"★".repeat(n)}
      <span className="text-white/25">{"★".repeat(of - n)}</span>
    </span>
  );
}

export const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(2).padStart(5, "0")}`;
};

export const fmtNum = (n: number) => n.toLocaleString("en-US");

export function KeyCap({ children }: { children: ReactNode }) {
  return (
    <kbd dir="ltr" className="inline-flex min-w-6 items-center justify-center rounded border border-white/30 bg-white/10 px-1.5 text-xs font-bold text-white">
      {children}
    </kbd>
  );
}
