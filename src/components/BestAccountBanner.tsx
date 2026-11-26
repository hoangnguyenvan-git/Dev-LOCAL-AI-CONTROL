import { motion } from "framer-motion";
import { AlertTriangle, Plus, ScanSearch, Sparkles } from "lucide-react";
import { STRINGS } from "../lib/i18n";
import {
  formatCountdown,
  formatDisplayPercent,
  getEffectiveWindow,
  type AccentTheme,
  type AccountStatus,
  type BestAccountChoice,
  type DisplayMode,
} from "../lib/types";

interface BestAccountBannerProps {
  statuses: AccountStatus[];
  bestChoice: BestAccountChoice | null;
  accentTheme: AccentTheme;
  displayMode: DisplayMode;
  nowUnix: number;
  onAddAccount: () => void;
  onAutoDiscover: () => void;
}

const HERO_GRADIENTS: Record<AccentTheme, string> = {
  cyan: "from-[#60A5FA] via-[#818CF8] to-[#A78BFA]",
  violet: "from-[#8B5CF6] via-[#6366F1] to-[#38BDF8]",
  emerald: "from-[#34D399] via-[#38BDF8] to-[#818CF8]",
};

export function BestAccountBanner({
  statuses,
  bestChoice,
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
          <div className="flex items-center gap-2 text-indigo-600">
            <Sparkles className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900">
              {STRINGS.banner.noAccountsTitle}
            </h2>
          </div>
          <p className="max-w-2xl text-sm text-slate-500">
            {STRINGS.banner.noAccountsDesc}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onAutoDiscover}
            className="flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
          >
            <ScanSearch className="h-4 w-4" />
            {STRINGS.actions.autoDiscover}
          </button>
          <button
            type="button"
            onClick={onAddAccount}
            className="flex items-center gap-2 rounded-full bg-gradient-to-r from-[#60A5FA] via-[#818CF8] to-[#A78BFA] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:brightness-105"
          >
            <Plus className="h-4 w-4" />
            {STRINGS.actions.addAccount}
          </button>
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
        className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-rose-200 bg-gradient-to-r from-rose-50 to-orange-50 p-5 shadow-sm"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-rose-900">
              {STRINGS.banner.allExhaustedTitle}
            </h2>
            <p className="text-sm text-rose-700/80">{STRINGS.banner.allExhaustedDesc}</p>
          </div>
        </div>
        {typeof nextResetSeconds === "number" && (
          <div className="rounded-2xl bg-white px-5 py-2.5 text-right shadow-xs">
            <div className="text-xs font-medium text-slate-500 uppercase">
              Reset gần nhất
            </div>
            <div className="font-mono-tabular text-base font-bold text-rose-600">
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

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`animate-gradient-flow relative overflow-hidden rounded-3xl bg-gradient-to-r ${gradient} p-6 text-white shadow-lg shadow-indigo-500/20`}
    >
      {/* Decorative soft bubbles inspired by pastel UI */}
      <div className="animate-float-slow pointer-events-none absolute -top-12 -right-8 h-44 w-44 rounded-full bg-white/15" />
      <div className="animate-float-delayed pointer-events-none absolute -bottom-16 right-28 h-36 w-36 rounded-full bg-white/10" />

      <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-white backdrop-blur-sm">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold tracking-wider text-white/85 uppercase">
                {STRINGS.banner.recommendedTitle}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-80" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
                </span>
                Live · Đang theo dõi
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
            <p className="mt-1 text-sm text-white/85">
              {STRINGS.banner.recommendedRule}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <motion.div
            whileHover={{ scale: 1.03 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className="rounded-2xl bg-white/95 px-5 py-3 text-center shadow-sm"
          >
            <div className="text-xs font-semibold text-slate-500 uppercase">
              {displayMode === "remaining" ? "Tuần còn lại" : "Tuần đã dùng"}
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-emerald-600">
              {shownWeekly.toFixed(shownWeekly % 1 === 0 ? 0 : 1)}%
            </div>
          </motion.div>
          <motion.div
            whileHover={{ scale: 1.03 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className="rounded-2xl bg-white/95 px-5 py-3 text-center shadow-sm"
          >
            <div className="text-xs font-semibold text-slate-500 uppercase">
              {displayMode === "remaining" ? "5h còn lại" : "5h đã dùng"}
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-indigo-600">
              {shown5h.toFixed(shown5h % 1 === 0 ? 0 : 1)}%
            </div>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
