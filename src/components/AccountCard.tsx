import { motion } from "framer-motion";
import {
  Activity,
  Clock,
  CloudDownload,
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
  index: number;
  settings: AppSettings;
  displayMode: DisplayMode;
  nowUnix: number;
  isRecommended: boolean;
  isFocused: boolean;
  isScanning: boolean;
  onFocusChart: () => void;
  onRescan: (accountId: string) => void;
  onManualEntry: (account: Account) => void;
  onEdit: (account: Account) => void;
  onViewHistory: (accountId: string) => void;
}

export function AccountCard({
  status,
  index,
  settings,
  displayMode,
  nowUnix,
  isRecommended,
  isFocused,
  isScanning,
  onFocusChart,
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
  const syncedFromPeer =
    status.window5h?.sourceFile?.startsWith("sync:") ||
    status.windowWeekly?.sourceFile?.startsWith("sync:");

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.28,
        delay: Math.min(index * 0.05, 0.2),
        ease: [0.22, 1, 0.36, 1],
      }}
      onClick={onFocusChart}
      className={`soft-card soft-card-hover relative flex cursor-pointer flex-col justify-between rounded-3xl p-5 ${
        isRecommended ? "animate-halo-pulse" : ""
      } ${
        isFocused && !isRecommended
          ? "ring-2 ring-sky-400/55 dark:ring-sky-400/45"
          : ""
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
      <div className="mb-3.5 flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-full shadow-xs"
              style={{
                backgroundColor: account.color,
              }}
            />
            <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
              {account.label}
            </h3>
            {isRecommended && (
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200">
                Tối ưu nhất
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium ${
                isCodex
                  ? "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                  : "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300"
              }`}
            >
              {isCodex ? "Codex" : "Antigravity"}
            </span>

            {planType && (
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono-tabular font-medium text-slate-700 uppercase dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {planType}
              </span>
            )}

            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium ${
                isManual
                  ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
              }`}
            >
              {isManual ? STRINGS.badges.manualSource : STRINGS.badges.codexHome}
            </span>

            {account.autoLabel && (
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                Tên tự động · bấm bút để đổi
              </span>
            )}

            {syncedFromPeer && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                title="Số liệu mới nhất được đồng bộ từ máy khác"
              >
                <CloudDownload className="h-3 w-3" />
                Đồng bộ
              </span>
            )}
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={(e) => {
            e.stopPropagation();
            onEdit(account);
          }}
          title={STRINGS.actions.edit}
          aria-label={`Chỉnh sửa ${account.label}`}
          className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400 dark:hover:border-indigo-400 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
        >
          <Edit3 className="h-4 w-4" />
        </motion.button>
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
      <div className="mt-3.5 space-y-3 rounded-2xl border border-slate-200/75 bg-white/75 p-3.5 dark:border-slate-700/65 dark:bg-slate-800/45">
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
      <div className="mt-3.5 space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-2.5 text-xs dark:border-slate-700/70 dark:bg-slate-800/55">
        {account.path && (
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span
              className="select-text truncate font-mono-tabular text-[11px]"
              title={account.path}
            >
              {account.path}
            </span>
          </div>
        )}

        <div
          className="flex items-center justify-between gap-2"
          title={STRINGS.badges.staleHint}
        >
          <div className="flex items-center gap-2">
            {stale.isStale ? (
              <Clock className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
            )}
            <span
              className={
                stale.isStale
                  ? "font-medium text-amber-700 dark:text-amber-300"
                  : "text-slate-600 dark:text-slate-300"
              }
            >
              {stale.label}
            </span>
          </div>
          {!isManual && stale.isStale && (
            <span className="text-[11px] text-slate-400 dark:text-slate-400">
              Chờ phiên mới
            </span>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div
        className="mt-3.5 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {account.source === "codex_home" ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={isScanning}
            onClick={() => onRescan(account.id)}
            className="accent-gradient-bg flex flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition hover:brightness-105 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? "animate-spin" : ""}`} />
            {isScanning ? "Đang quét..." : STRINGS.actions.rescanOne}
          </motion.button>
        ) : (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => onManualEntry(account)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-violet-500/20 transition hover:brightness-105"
          >
            <PenSquare className="h-3.5 w-3.5" />
            {STRINGS.actions.manualEntry}
          </motion.button>
        )}

        {account.source === "codex_home" && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => onManualEntry(account)}
            title="Ghi đè hoặc nhập tay snapshot"
            aria-label={`Nhập tay snapshot cho ${account.label}`}
            className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-400 dark:hover:bg-slate-700 dark:hover:text-indigo-300"
          >
            <PenSquare className="h-3.5 w-3.5" />
          </motion.button>
        )}

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => onViewHistory(account.id)}
          className="flex items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-400 dark:hover:bg-slate-700 dark:hover:text-indigo-300"
        >
          <History className="h-3.5 w-3.5" />
          {STRINGS.actions.viewHistory}
        </motion.button>
      </div>
    </motion.article>
  );
}
