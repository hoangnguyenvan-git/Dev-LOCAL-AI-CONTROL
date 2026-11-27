import { motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import { STRINGS } from "../lib/i18n";
import {
  formatCountdown,
  formatDisplayPercent,
  getStatusTier,
  type AppSettings,
  type DisplayMode,
  type EffectiveWindowState,
} from "../lib/types";

interface RingGaugeProps {
  title: string;
  windowState: EffectiveWindowState;
  settings: AppSettings;
  displayMode: DisplayMode;
}

const TIER_COLORS = {
  safe: {
    start: "#38BDF8",
    end: "#10B981",
    text: "text-emerald-600 dark:text-emerald-400",
    glow: "drop-shadow-[0_4px_10px_rgba(16,185,129,0.25)]",
  },
  amber: {
    start: "#FBBF24",
    end: "#F97316",
    text: "text-amber-600 dark:text-amber-400",
    glow: "drop-shadow-[0_4px_10px_rgba(245,158,11,0.25)]",
  },
  red: {
    start: "#FB7185",
    end: "#EF4444",
    text: "text-rose-600 dark:text-rose-400",
    glow: "drop-shadow-[0_4px_10px_rgba(244,63,94,0.28)]",
  },
} as const;

export function RingGauge({ title, windowState, settings, displayMode }: RingGaugeProps) {
  const gradId = useId();
  const shouldReduceMotion = useReducedMotion();

  const size = 120;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const usedPct = windowState.hasData ? Math.min(100, Math.max(0, windowState.usedPercent)) : 0;
  const shownPct = windowState.hasData ? formatDisplayPercent(usedPct, displayMode) : 0;
  const dashOffset = circumference - (shownPct / 100) * circumference;

  const tier = getStatusTier(usedPct, settings);
  const palette = TIER_COLORS[tier];

  return (
    <div className="flex flex-col items-center rounded-2xl border border-slate-200/75 bg-[#F7F9FF] px-3 py-3.5 dark:border-slate-700/65 dark:bg-slate-800/55">
      <span className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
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
            className="stroke-slate-300/60 dark:stroke-slate-700/80"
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
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: dashOffset }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 110, damping: 18 }
              }
              className={`animate-ring-breathe ${palette.glow}`}
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className={`font-mono-tabular text-2xl font-bold tracking-tight ${
              windowState.hasData ? palette.text : "text-slate-400 dark:text-slate-500"
            }`}
          >
            {windowState.hasData
              ? `${shownPct.toFixed(shownPct % 1 === 0 ? 0 : 1)}%`
              : "--"}
          </span>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {displayMode === "remaining" ? "còn lại" : "đã dùng"}
          </span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-col items-center gap-0.5 text-center">
        {!windowState.hasData ? (
          <span className="font-mono-tabular text-xs text-slate-400 dark:text-slate-500">
            Chưa có log
          </span>
        ) : windowState.isEstimatedReset ? (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
            {STRINGS.badges.estimatedReset}
          </span>
        ) : (
          <>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Reset sau</span>
            <span className="font-mono-tabular text-sm font-bold text-indigo-600 dark:text-indigo-300">
              {formatCountdown(windowState.remainingSeconds)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
