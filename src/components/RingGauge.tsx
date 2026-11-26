import { motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import { STRINGS } from "../lib/i18n";
import {
  formatCountdown,
  getStatusTier,
  type AppSettings,
  type EffectiveWindowState,
} from "../lib/types";

interface RingGaugeProps {
  title: string;
  windowState: EffectiveWindowState;
  settings: AppSettings;
}

const TIER_COLORS = {
  safe: {
    start: "#22d3ee",
    end: "#10b981",
    text: "text-emerald-300",
    glow: "drop-shadow-[0_0_10px_rgba(16,185,129,0.45)]",
  },
  amber: {
    start: "#fbbf24",
    end: "#f97316",
    text: "text-amber-300",
    glow: "drop-shadow-[0_0_10px_rgba(245,158,11,0.45)]",
  },
  red: {
    start: "#fb7185",
    end: "#ef4444",
    text: "text-rose-300",
    glow: "drop-shadow-[0_0_12px_rgba(244,63,94,0.5)]",
  },
} as const;

export function RingGauge({ title, windowState, settings }: RingGaugeProps) {
  const gradId = useId();
  const shouldReduceMotion = useReducedMotion();

  const size = 112;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const pct = windowState.hasData ? Math.min(100, Math.max(0, windowState.usedPercent)) : 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  const tier = getStatusTier(pct, settings);
  const palette = TIER_COLORS[tier];

  return (
    <div className="flex flex-col items-center rounded-2xl border border-slate-800/80 bg-slate-950/55 px-3 py-3.5">
      <span className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
        {title}
      </span>

      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90 overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={palette.start} />
              <stop offset="100%" stopColor={palette.end} />
            </linearGradient>
          </defs>

          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(51, 65, 85, 0.45)"
            strokeWidth={stroke}
          />

          {windowState.hasData && (
            <motion.circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={false}
              animate={{ strokeDashoffset: dashOffset }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 110, damping: 20 }
              }
              className={palette.glow}
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className={`font-mono-tabular text-xl font-bold tracking-tight ${
              windowState.hasData ? palette.text : "text-slate-500"
            }`}
          >
            {windowState.hasData ? `${pct.toFixed(pct % 1 === 0 ? 0 : 1)}%` : "--"}
          </span>
          <span className="text-[10px] text-slate-400">đã dùng</span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-col items-center gap-0.5 text-center">
        {!windowState.hasData ? (
          <span className="font-mono-tabular text-xs text-slate-500">Chưa có log</span>
        ) : windowState.isEstimatedReset ? (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
            {STRINGS.badges.estimatedReset}
          </span>
        ) : (
          <>
            <span className="text-[10px] text-slate-500">Reset sau</span>
            <span className="font-mono-tabular text-xs font-semibold text-cyan-200">
              {formatCountdown(windowState.remainingSeconds)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
