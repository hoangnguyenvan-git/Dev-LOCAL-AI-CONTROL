import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect, useId } from "react";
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
  const decimals = shownPct % 1 === 0 ? 0 : 1;

  const angle = useSpring(0, { stiffness: 100, damping: 18 });
  const offset = useTransform(angle, (a) => circumference * (1 - a / 360));
  const cx = useTransform(angle, (a) => size / 2 + radius * Math.cos((a * Math.PI) / 180));
  const cy = useTransform(angle, (a) => size / 2 + radius * Math.sin((a * Math.PI) / 180));
  const pctText = useTransform(angle, (a) => `${Math.max(0, a / 3.6).toFixed(decimals)}%`);

  useEffect(() => {
    const targetAngle = windowState.hasData ? shownPct * 3.6 : 0;
    if (shouldReduceMotion) {
      angle.jump(targetAngle);
    } else {
      angle.set(targetAngle);
    }
  }, [angle, shownPct, windowState.hasData, shouldReduceMotion]);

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
            r={radius + 7}
            fill="none"
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth={1.5}
            strokeDasharray="2 6"
            className="animate-spin-slow"
          />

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
              style={{ strokeDashoffset: offset }}
              className={`animate-ring-breathe ${palette.glow}`}
            />
          )}

          {windowState.hasData && shownPct >= 1 && (
            <motion.circle
              cx={cx}
              cy={cy}
              r={stroke / 2 + 1.5}
              fill="white"
              stroke={palette.end}
              strokeWidth={2.5}
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {windowState.hasData ? (
            <motion.span
              className={`font-mono-tabular text-2xl font-bold tracking-tight ${palette.text}`}
            >
              {pctText}
            </motion.span>
          ) : (
            <span className="font-mono-tabular text-2xl font-bold tracking-tight text-slate-400 dark:text-slate-400">
              --
            </span>
          )}
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {displayMode === "remaining" ? "còn lại" : "đã dùng"}
          </span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-col items-center gap-0.5 text-center">
        {!windowState.hasData ? (
          <span className="font-mono-tabular text-xs text-slate-400 dark:text-slate-400">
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
