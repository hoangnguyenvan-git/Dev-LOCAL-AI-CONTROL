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
} from "../lib/types";
import { RingGauge } from "./RingGauge";

interface AccountCardProps {
  status: AccountStatus;
  settings: AppSettings;
  nowUnix: number;
  isRecommended: boolean;
  onRescan: (accountId: string) => void;
  onManualEntry: (account: Account) => void;
  onEdit: (account: Account) => void;
  onViewHistory: (accountId: string) => void;
}

export function AccountCard({
  status,
  settings,
  nowUnix,
  isRecommended,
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
      transition={{ duration: 0.25 }}
      className={`glass-panel glass-panel-hover relative flex flex-col justify-between rounded-3xl p-5 ${
        isRecommended
          ? "ring-1 ring-cyan-400/60 shadow-[0_0_32px_-12px_rgba(34,211,238,0.45)]"
          : ""
      }`}
    >
      {/* Top accent bar */}
      <div
        className="absolute inset-x-6 top-0 h-[2px] rounded-full opacity-80"
        style={{
          background: `linear-gradient(90deg, transparent, ${account.color}, transparent)`,
        }}
      />

      {/* Header */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full shadow-sm"
              style={{
                backgroundColor: account.color,
                boxShadow: `0 0 10px ${account.color}`,
              }}
            />
            <h3 className="truncate text-base font-semibold text-slate-100">
              {account.label}
            </h3>
            {isRecommended && (
              <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-cyan-200 uppercase">
                Tối ưu nhất
              </span>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`rounded-md border px-1.5 py-0.5 font-medium ${
                isCodex
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                  : "border-violet-500/30 bg-violet-500/10 text-violet-300"
              }`}
            >
              {isCodex ? "Codex" : "Antigravity"}
            </span>

            {planType && (
              <span className="rounded-md border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 font-mono-tabular text-[10px] text-slate-300 uppercase">
                {planType}
              </span>
            )}

            <span
              className={`rounded-md border px-1.5 py-0.5 ${
                isManual
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
              }`}
            >
              {isManual ? STRINGS.badges.manualSource : STRINGS.badges.codexHome}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onEdit(account)}
          title={STRINGS.actions.edit}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-slate-400 transition hover:border-cyan-500/40 hover:text-cyan-200"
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
        />
        <RingGauge
          title={STRINGS.windows.weekly}
          windowState={ww}
          settings={settings}
        />
      </div>

      {/* Path & Stale Indicator */}
      <div className="mt-4 space-y-1.5 rounded-2xl border border-slate-800/70 bg-slate-950/45 px-3 py-2.5 text-xs">
        {account.path && (
          <div className="flex items-center gap-1.5 text-slate-400">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate font-mono-tabular text-[11px]" title={account.path}>
              {account.path}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2" title={STRINGS.badges.staleHint}>
          <div className="flex items-center gap-1.5">
            {stale.isStale ? (
              <Clock className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span className={stale.isStale ? "text-amber-300/90" : "text-slate-300"}>
              {stale.label}
            </span>
          </div>
          {!isManual && stale.isStale && (
            <span className="text-[10px] text-slate-500">Chờ phiên mới</span>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="mt-4 flex items-center gap-2">
        {account.source === "codex_home" ? (
          <button
            type="button"
            onClick={() => onRescan(account.id)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {STRINGS.actions.rescanOne}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onManualEntry(account)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/15 px-3 py-2 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25"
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
            className="rounded-xl border border-slate-700/80 bg-slate-900/70 px-2.5 py-2 text-xs text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            <PenSquare className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onViewHistory(account.id)}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
        >
          <History className="h-3.5 w-3.5" />
          {STRINGS.actions.viewHistory}
        </button>
      </div>
    </motion.article>
  );
}
