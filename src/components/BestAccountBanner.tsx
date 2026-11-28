import { motion } from "framer-motion";
import { AlertTriangle, Clock, Plus, ScanSearch, Sparkles } from "lucide-react";
import { STRINGS } from "../lib/i18n";
import {
  formatCountdown,
  formatDisplayPercent,
  getEffectiveWindow,
  getStatusTier,
  type AccentTheme,
  type AccountStatus,
  type AppSettings,
  type BestAccountChoice,
  type DisplayMode,
} from "../lib/types";

interface BestAccountBannerProps {
  statuses: AccountStatus[];
  bestChoice: BestAccountChoice | null;
  settings: AppSettings;
  accentTheme: AccentTheme;
  displayMode: DisplayMode;
  nowUnix: number;
  onAddAccount: () => void;
  onAutoDiscover: () => void;
}

const HERO_GRADIENTS: Record<AccentTheme, string> = {
  cyan: "from-[#2563EB] via-[#4F46E5] to-[#7C3AED]",
  violet: "from-[#7C3AED] via-[#9333EA] to-[#C026D3]",
  emerald: "from-[#059669] via-[#0284C7] to-[#4F46E5]",
};

const TIER_TEXT_COLOR = {
  safe: "text-emerald-600 dark:text-emerald-400",
  amber: "text-amber-600 dark:text-amber-400",
  red: "text-rose-600 dark:text-rose-400",
} as const;

export function BestAccountBanner({
  statuses,
  bestChoice,
  settings,
  accentTheme,
  displayMode,
  nowUnix,
  onAddAccount,
  onAutoDiscover,
}: BestAccountBannerProps) {
  if (statuses.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="soft-card flex flex-col items-start justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-center"
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <Sparkles className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {STRINGS.banner.noAccountsTitle}
            </h2>
          </div>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            {STRINGS.banner.noAccountsDesc}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={onAutoDiscover}
            className="flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:bg-indigo-900/60"
          >
            <ScanSearch className="h-4 w-4" />
            {STRINGS.actions.autoDiscover}
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={onAddAccount}
            className="accent-gradient-bg flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:brightness-105"
          >
            <Plus className="h-4 w-4" />
            {STRINGS.actions.addAccount}
          </motion.button>
        </div>
      </motion.div>
    );
  }

  if (!bestChoice) {
    const nextResetSeconds = statuses
      .flatMap((s) => [
        getEffectiveWindow(s.window5h, nowUnix),
        getEffectiveWindow(s.windowWeekly, nowUnix),
      ])
      .filter((w) => w.hasData && !w.isEstimatedReset)
      .map((w) => w.remainingSeconds)
      .sort((a, b) => a - b)[0];

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-rose-200 bg-gradient-to-r from-rose-50 to-orange-50 p-5 shadow-sm dark:border-rose-500/30 dark:from-rose-950/60 dark:to-orange-950/40"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-rose-900 dark:text-rose-100">
              {STRINGS.banner.allExhaustedTitle}
            </h2>
            <p className="text-sm text-rose-700/85 dark:text-rose-200/80">
              {STRINGS.banner.allExhaustedDesc}
            </p>
          </div>
        </div>
        {typeof nextResetSeconds === "number" && (
          <div className="rounded-2xl bg-white px-5 py-2.5 text-right shadow-xs dark:bg-slate-900/90">
            <div className="text-xs font-medium text-slate-500 uppercase dark:text-slate-400">
              Reset gần nhất
            </div>
            <div className="font-mono-tabular text-base font-bold text-rose-600 dark:text-rose-400">
              {formatCountdown(nextResetSeconds)}
            </div>
          </div>
        )}
      </motion.div>
    );
  }

  const { status, weeklyUsed, fiveHourUsed } = bestChoice;
  const gradient = HERO_GRADIENTS[accentTheme] ?? HERO_GRADIENTS.cyan;
  const shownWeekly = formatDisplayPercent(weeklyUsed, displayMode);
  const shown5h = formatDisplayPercent(fiveHourUsed, displayMode);

  const weeklyTier = getStatusTier(weeklyUsed, settings);
  const fiveHourTier = getStatusTier(fiveHourUsed, settings);

  const w5 = getEffectiveWindow(status.window5h, nowUnix);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`animate-gradient-flow relative overflow-hidden rounded-3xl bg-gradient-to-r ${gradient} px-6 py-5 text-white shadow-lg shadow-indigo-500/20`}
    >
      {/* Decorative soft bubbles */}
      <div className="animate-float-slow pointer-events-none absolute -top-12 -right-8 h-44 w-44 rounded-full bg-white/15" />
      <div className="animate-float-delayed pointer-events-none absolute -bottom-16 right-28 h-36 w-36 rounded-full bg-white/10" />

      <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-white backdrop-blur-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold tracking-wider text-white/90 uppercase">
                {STRINGS.banner.recommendedTitle}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-80" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
                </span>
                Live
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <span className="text-2xl font-bold tracking-tight text-white">
                {status.account.label}
              </span>
              <span className="rounded-full bg-white/25 px-3 py-0.5 text-xs font-semibold text-white backdrop-blur-xs">
                {status.account.provider === "codex" ? "Codex" : "Antigravity"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-white/85">
              {STRINGS.banner.recommendedRule}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <motion.div
            whileHover={{ scale: 1.03 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className="rounded-2xl bg-white/95 px-4 py-2.5 text-center shadow-sm dark:border dark:border-white/10 dark:bg-slate-900/92"
          >
            <div className="text-[11px] font-semibold text-slate-500 uppercase dark:text-slate-400">
              {displayMode === "remaining" ? "Tuần còn lại" : "Tuần đã dùng"}
            </div>
            <div
              className={`font-mono-tabular text-2xl font-bold ${TIER_TEXT_COLOR[weeklyTier]}`}
            >
              {shownWeekly.toFixed(shownWeekly % 1 === 0 ? 0 : 1)}%
            </div>
          </motion.div>

          <motion.div
            whileHover={{ scale: 1.03 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className="rounded-2xl bg-white/95 px-4 py-2.5 text-center shadow-sm dark:border dark:border-white/10 dark:bg-slate-900/92"
          >
            <div className="text-[11px] font-semibold text-slate-500 uppercase dark:text-slate-400">
              {displayMode === "remaining" ? "5h còn lại" : "5h đã dùng"}
            </div>
            <div
              className={`font-mono-tabular text-2xl font-bold ${TIER_TEXT_COLOR[fiveHourTier]}`}
            >
              {shown5h.toFixed(shown5h % 1 === 0 ? 0 : 1)}%
            </div>
          </motion.div>

          {w5.hasData && (
            <motion.div
              whileHover={{ scale: 1.03 }}
              transition={{ type: "spring", stiffness: 320, damping: 22 }}
              className="rounded-2xl bg-white/95 px-4 py-2.5 text-center shadow-sm dark:border dark:border-white/10 dark:bg-slate-900/92"
            >
              <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-500 uppercase dark:text-slate-400">
                <Clock className="h-3 w-3" />
                Reset 5h
              </div>
              <div className="font-mono-tabular text-lg font-bold text-indigo-600 dark:text-indigo-300">
                {w5.isEstimatedReset
                  ? "Đã reset"
                  : formatCountdown(w5.remainingSeconds)}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
