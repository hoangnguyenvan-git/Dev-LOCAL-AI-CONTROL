import { motion } from "framer-motion";
import { AlertTriangle, Plus, Sparkles } from "lucide-react";
import { STRINGS } from "../lib/i18n";
import {
  formatCountdown,
  getEffectiveWindow,
  type AccountStatus,
  type BestAccountChoice,
} from "../lib/types";

interface BestAccountBannerProps {
  statuses: AccountStatus[];
  bestChoice: BestAccountChoice | null;
  nowUnix: number;
  onAddAccount: () => void;
}

export function BestAccountBanner({
  statuses,
  bestChoice,
  nowUnix,
  onAddAccount,
}: BestAccountBannerProps) {
  if (statuses.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel flex flex-col items-start justify-between gap-4 rounded-3xl border border-cyan-500/25 p-6 sm:flex-row sm:items-center"
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-cyan-300">
            <Sparkles className="h-5 w-5" />
            <h2 className="text-base font-semibold">{STRINGS.banner.noAccountsTitle}</h2>
          </div>
          <p className="max-w-2xl text-sm text-slate-400">
            {STRINGS.banner.noAccountsDesc}
          </p>
        </div>
        <button
          type="button"
          onClick={onAddAccount}
          className="flex shrink-0 items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_0_24px_-6px_rgba(34,211,238,0.65)] transition hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          {STRINGS.actions.addAccount}
        </button>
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
        className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-rose-500/35 p-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-rose-200">
              {STRINGS.banner.allExhaustedTitle}
            </h2>
            <p className="text-xs text-slate-400">{STRINGS.banner.allExhaustedDesc}</p>
          </div>
        </div>
        {typeof nextResetSeconds === "number" && (
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 px-4 py-2 text-right">
            <div className="text-[10px] text-slate-400 uppercase">Reset gần nhất</div>
            <div className="font-mono-tabular text-sm font-semibold text-cyan-300">
              {formatCountdown(nextResetSeconds)}
            </div>
          </div>
        )}
      </motion.div>
    );
  }

  const { status, weeklyUsed, fiveHourUsed } = bestChoice;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel relative overflow-hidden rounded-3xl border border-cyan-400/35 p-5"
    >
      <div className="pointer-events-none absolute -top-16 right-0 h-44 w-44 rounded-full bg-cyan-500/15 blur-3xl" />
      <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-300 shadow-[0_0_20px_-6px_rgba(34,211,238,0.7)]">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-medium tracking-wide text-cyan-300 uppercase">
              {STRINGS.banner.recommendedTitle}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
              <span className="text-xl font-bold text-white">
                {status.account.label}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-0.5 text-[11px] text-slate-300">
                {status.account.provider === "codex" ? "Codex" : "Antigravity"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {STRINGS.banner.recommendedRule}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-2xl border border-slate-800/90 bg-slate-950/65 px-4 py-2.5 text-center">
            <div className="text-[10px] text-slate-400 uppercase">Tuần đã dùng</div>
            <div className="font-mono-tabular text-lg font-bold text-emerald-300">
              {weeklyUsed.toFixed(weeklyUsed % 1 === 0 ? 0 : 1)}%
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800/90 bg-slate-950/65 px-4 py-2.5 text-center">
            <div className="text-[10px] text-slate-400 uppercase">5h đã dùng</div>
            <div className="font-mono-tabular text-lg font-bold text-cyan-300">
              {fiveHourUsed.toFixed(fiveHourUsed % 1 === 0 ? 0 : 1)}%
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
