import { motion } from "framer-motion";
import {
  Activity,
  Clock,
  Edit3,
  FolderOpen,
  History,
  PenSquare,
  RefreshCw,
} from "lucide-react";
import { STRINGS } from "../lib/i18n";
import {
  formatStaleAge,
  getEffectiveWindow,
  type Account,
  type AccountStatus,
  type AppSettings,
  type DisplayMode,
} from "../lib/types";
import { AnimatedQuotaBar } from "./AnimatedQuotaBar";
import { RingGauge } from "./RingGauge";

interface AccountCardProps {
  status: AccountStatus;
  settings: AppSettings;
  displayMode: DisplayMode;
  nowUnix: number;
  isRecommended: boolean;
  index?: number;
  onRescan: (accountId: string) => void;
  onManualEntry: (account: Account) => void;
  onEdit: (account: Account) => void;
  onViewHistory: (accountId: string) => void;
}

export function AccountCard({
  status,
  settings,
  displayMode,
  nowUnix,
  isRecommended,
  index,
  onRescan,
  onManualEntry,
  onEdit,
  onViewHistory,
}: AccountCardProps) {
  const { account } = status;
  const w5 = getEffectiveWindow(status.window5h, nowUnix);
  const ww = getEffectiveWindow(status.windowWeekly, nowUnix);
  const planType = w5.planType ?? ww.planType;
  const stale = formatStaleAge(status.lastUpdated, nowUnix);

  const isCodex = account.provider === "codex";
  const isManual = account.source === "manual";

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: (index ?? 0) * 0.06, type: "spring" }}
      className={`soft-card soft-card-hover relative flex flex-col justify-between rounded-3xl p-5 ${
        isRecommended ? "ring-2 ring-indigo-400/70" : ""
      }`}
    >
      {/* Top accent bar */}
      <div
        className="absolute inset-x-8 top-0 h-[3px] rounded-full opacity-90"
        style={{
          background: `linear-gradient(90deg, transparent, ${account.color}, transparent)`,
        }}
      />

      {/* Header */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-full"
              style={{
                backgroundColor: account.color,
              }}
            />
            <h3 className="truncate text-lg font-bold text-slate-900">
              {account.label}
            </h3>
            {isRecommended && (
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                Tối ưu nhất
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium ${
                isCodex
                  ? "border-sky-200 bg-sky-50 text-sky-700"
                  : "border-violet-200 bg-violet-50 text-violet-700"
              }`}
            >
              {isCodex ? "Codex" : "Antigravity"}
            </span>

            {planType && (
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono-tabular text-xs font-medium text-slate-700 uppercase">
                {planType}
              </span>
            )}

            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium ${
                isManual
                  ? "border-amber-200 bg-amber-50 text-amber-700"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              {isManual ? STRINGS.badges.manualSource : STRINGS.badges.codexHome}
            </span>

            {account.autoLabel && (
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-500">
                Tên tự động · bấm bút để đổi
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onEdit(account)}
          title={STRINGS.actions.edit}
          className="rounded-2xl border border-slate-200 bg-slate-50 p-2 text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-600"
        >
          <Edit3 className="h-4 w-4" />
        </button>
      </div>

      {/* Ring Gauges */}
      <div className="grid grid-cols-2 gap-3">
        <RingGauge
          title={STRINGS.windows.fiveHour}
          windowState={w5}
          settings={settings}
          displayMode={displayMode}
        />
        <RingGauge
          title={STRINGS.windows.weekly}
          windowState={ww}
          settings={settings}
          displayMode={displayMode}
        />
      </div>

      {/* Animated Quota Bars */}
      <div className="mt-4 space-y-3.5 rounded-2xl border border-slate-200/70 bg-white/70 p-3.5">
        <AnimatedQuotaBar
          label={STRINGS.windows.fiveHour}
          windowState={w5}
          windowSeconds={18000}
          settings={settings}
          displayMode={displayMode}
        />
        <AnimatedQuotaBar
          label={STRINGS.windows.weekly}
          windowState={ww}
          windowSeconds={604800}
          settings={settings}
          displayMode={displayMode}
        />
      </div>

      {/* Path & Stale Indicator */}
      <div className="mt-4 space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-3 text-xs">
        {account.path && (
          <div className="flex items-center gap-2 text-slate-600">
            <FolderOpen className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate font-mono-tabular text-xs" title={account.path}>
              {account.path}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2" title={STRINGS.badges.staleHint}>
          <div className="flex items-center gap-2">
            {stale.isStale ? (
              <Clock className="h-4 w-4 text-amber-500" />
            ) : (
              <Activity className="h-4 w-4 text-emerald-500" />
            )}
            <span className={stale.isStale ? "font-medium text-amber-700" : "text-slate-600"}>
              {stale.label}
            </span>
          </div>
          {!isManual && stale.isStale && (
            <span className="text-xs text-slate-400">Chờ phiên mới</span>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="mt-4 flex items-center gap-2">
        {account.source === "codex_home" ? (
          <button
            type="button"
            onClick={() => onRescan(account.id)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#60A5FA] to-[#818CF8] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition hover:brightness-105"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {STRINGS.actions.rescanOne}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onManualEntry(account)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#A78BFA] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-violet-500/20 transition hover:brightness-105"
          >
            <PenSquare className="h-3.5 w-3.5" />
            {STRINGS.actions.manualEntry}
          </button>
        )}

        {account.source === "codex_home" && (
          <button
            type="button"
            onClick={() => onManualEntry(account)}
            title="Ghi đè hoặc nhập tay snapshot"
            className="rounded-full border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600"
          >
            <PenSquare className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onViewHistory(account.id)}
          className="flex items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600"
        >
          <History className="h-3.5 w-3.5" />
          {STRINGS.actions.viewHistory}
        </button>
      </div>
    </motion.article>
  );
}
