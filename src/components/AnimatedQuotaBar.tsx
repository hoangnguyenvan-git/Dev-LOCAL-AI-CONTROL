import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect } from "react";
import { STRINGS } from "../lib/i18n";
import {
  formatDisplayPercent,
  getStatusTier,
  type AppSettings,
  type DisplayMode,
  type EffectiveWindowState,
} from "../lib/types";

interface AnimatedQuotaBarProps {
  label: string;
  windowState: EffectiveWindowState;
  windowSeconds: number;
  settings: AppSettings;
  displayMode: DisplayMode;
  compact?: boolean;
}

const TIER_STYLES = {
  safe: {
    text: "text-emerald-600 dark:text-emerald-400",
    fill: "from-sky-400 via-cyan-400 to-emerald-400",
    capRing: "ring-emerald-400",
    capPulse: "bg-emerald-400",
    trackGlow: "",
  },
  amber: {
    text: "text-amber-600 dark:text-amber-400",
    fill: "from-amber-300 to-orange-500",
    capRing: "ring-amber-400",
    capPulse: "bg-amber-400",
    trackGlow: "",
  },
  red: {
    text: "text-rose-600 dark:text-rose-400",
    fill: "from-rose-400 to-red-500",
    capRing: "ring-rose-400",
    capPulse: "bg-rose-400",
    trackGlow: "shadow-[0_0_14px_-2px_rgba(244,63,94,0.45)]",
  },
} as const;

export function AnimatedQuotaBar({
  label,
  windowState,
  windowSeconds,
  settings,
  displayMode,
  compact = false,
}: AnimatedQuotaBarProps) {
  const shouldReduceMotion = useReducedMotion();

  const usedPct = windowState.hasData
    ? Math.min(100, Math.max(0, windowState.usedPercent))
    : 0;
  const shownPct = windowState.hasData
    ? formatDisplayPercent(usedPct, displayMode)
    : 0;
  const tier = getStatusTier(usedPct, settings);
  const style = TIER_STYLES[tier];
  const decimals = shownPct % 1 === 0 ? 0 : 1;

  const mv = useSpring(0, { stiffness: 90, damping: 18 });
  const width = useTransform(mv, (v) => `${Math.min(100, Math.max(0, v))}%`);
  const pctText = useTransform(mv, (v) => `${Math.max(0, v).toFixed(decimals)}%`);

  useEffect(() => {
    const target = windowState.hasData ? shownPct : 0;
    if (shouldReduceMotion) {
      mv.jump(target);
    } else {
      mv.set(target);
    }
  }, [mv, shownPct, windowState.hasData, shouldReduceMotion]);

  const amberTick =
    displayMode === "remaining"
      ? 100 - settings.warnAmberThreshold
      : settings.warnAmberThreshold;
  const redTick =
    displayMode === "remaining"
      ? 100 - settings.warnRedThreshold
      : settings.warnRedThreshold;

  const elapsedPct =
    windowState.hasData && !windowState.isEstimatedReset && windowSeconds > 0
      ? Math.min(
          100,
          Math.max(0, 100 * (1 - windowState.remainingSeconds / windowSeconds)),
        )
      : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {label}
        </span>
        {windowState.hasData ? (
          <div className="flex items-baseline gap-1">
            <motion.span className={`font-mono-tabular text-sm font-bold ${style.text}`}>
              {pctText}
            </motion.span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {displayMode === "remaining" ? "còn lại" : "đã dùng"}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">Chưa có log</span>
        )}
      </div>

      {!windowState.hasData ? (
        <div
          className={`w-full rounded-full border border-dashed border-slate-300 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/50 ${
            compact ? "h-2" : "h-3"
          }`}
        />
      ) : (
        <div
          className={`relative w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-700/80 ${
            compact ? "h-2" : "h-3"
          } ${style.trackGlow}`}
        >
          {/* Threshold markers */}
          {amberTick > 2 && amberTick < 98 && (
            <span
              className="pointer-events-none absolute top-0 z-10 h-full w-px bg-white/90 dark:bg-slate-900/80"
              style={{ left: `${amberTick}%` }}
            />
          )}
          {redTick > 2 && redTick < 98 && (
            <span
              className="pointer-events-none absolute top-0 z-10 h-full w-px bg-white/90 dark:bg-slate-900/80"
              style={{ left: `${redTick}%` }}
            />
          )}

          <motion.div
            style={{ width }}
            className={`relative h-full rounded-full bg-gradient-to-r ${style.fill}`}
          >
            <span className="animate-bar-stripes absolute inset-0 rounded-full opacity-60" />
            <span className="animate-bar-shimmer pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/50 to-transparent" />

            {shownPct > 2 && (
              <span className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2">
                <span
                  className={`animate-cap-pulse absolute inset-0 rounded-full ${style.capPulse}`}
                />
                <span
                  className={`relative block h-3 w-3 rounded-full bg-white ring-2 ${style.capRing}`}
                />
              </span>
            )}
          </motion.div>
        </div>
      )}

      {!compact && windowState.hasData && windowState.isEstimatedReset && (
        <div>
          <span className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
            {STRINGS.badges.estimatedReset}
          </span>
        </div>
      )}

      {!compact && windowState.hasData && !windowState.isEstimatedReset && (
        <div className="space-y-1 pt-0.5">
          <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-700/80">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${elapsedPct}%` }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.5, ease: "easeOut" }
              }
              className="h-full rounded-full bg-slate-400/80 dark:bg-slate-500"
            />
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Thời gian đã trôi {elapsedPct.toFixed(0)}%
            </span>
            <span
              className={`font-semibold ${
                usedPct > elapsedPct + 10
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {usedPct > elapsedPct + 10 ? "Dùng nhanh hơn nhịp" : "Đúng nhịp"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
