import { motion } from "framer-motion";
import { Cpu, Database, Layers, Plus, ScanSearch, TrendingDown } from "lucide-react";
import { AccountCard } from "../components/AccountCard";
import { BestAccountBanner } from "../components/BestAccountBanner";
import { DashboardSidePanel } from "../components/DashboardSidePanel";
import { STRINGS } from "../lib/i18n";
import {
  formatDisplayPercent,
  getEffectiveWindow,
  pickBestAccount,
  type Account,
  type AccountStatus,
  type AppSettings,
  type DisplayMode,
} from "../lib/types";

interface DashboardPageProps {
  statuses: AccountStatus[];
  settings: AppSettings;
  displayMode: DisplayMode;
  nowUnix: number;
  onRescan: (accountId: string) => void;
  onAddAccount: () => void;
  onAutoDiscover: () => void;
  onEditAccount: (account: Account) => void;
  onManualEntry: (account: Account) => void;
  onViewHistory: (accountId: string) => void;
}

export function DashboardPage({
  statuses,
  settings,
  displayMode,
  nowUnix,
  onRescan,
  onAddAccount,
  onAutoDiscover,
  onEditAccount,
  onManualEntry,
  onViewHistory,
}: DashboardPageProps) {
  const bestChoice = pickBestAccount(statuses, nowUnix);
  const codexCount = statuses.filter((s) => s.account.source === "codex_home").length;
  const manualCount = statuses.filter((s) => s.account.source === "manual").length;

  const lowestWeekly = statuses
    .map((s) => getEffectiveWindow(s.windowWeekly, nowUnix))
    .filter((w) => w.hasData)
    .map((w) => w.usedPercent)
    .sort((a, b) => a - b)[0];

  const weeklyKpiValue =
    typeof lowestWeekly === "number"
      ? formatDisplayPercent(lowestWeekly, displayMode)
      : null;

  return (
    <div className="space-y-6">
      <BestAccountBanner
        statuses={statuses}
        bestChoice={bestChoice}
        accentTheme={settings.accentTheme}
        displayMode={displayMode}
        nowUnix={nowUnix}
        onAddAccount={onAddAccount}
        onAutoDiscover={onAutoDiscover}
      />

      {/* Quick Telemetry Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.22, delay: 0 }}
          className="soft-card flex items-center gap-3.5 rounded-3xl border border-sky-100 px-5 py-4 transition hover:border-sky-300"
        >
          <div className="rounded-2xl bg-sky-100 p-3 text-sky-600">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              {STRINGS.dashboard.totalAccounts}
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-slate-900">
              {statuses.length}
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.22, delay: 0.04 }}
          className="soft-card flex items-center gap-3.5 rounded-3xl border border-emerald-100 px-5 py-4 transition hover:border-emerald-300"
        >
          <div className="rounded-2xl bg-emerald-100 p-3 text-emerald-600">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              {STRINGS.dashboard.activeCodex}
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-slate-900">
              {codexCount}
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.22, delay: 0.08 }}
          className="soft-card flex items-center gap-3.5 rounded-3xl border border-violet-100 px-5 py-4 transition hover:border-violet-300"
        >
          <div className="rounded-2xl bg-violet-100 p-3 text-violet-600">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              {STRINGS.dashboard.manualAccounts}
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-slate-900">
              {manualCount}
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.22, delay: 0.12 }}
          className="soft-card flex items-center gap-3.5 rounded-3xl border border-indigo-100 px-5 py-4 transition hover:border-indigo-300"
        >
          <div className="rounded-2xl bg-indigo-100 p-3 text-indigo-600">
            <TrendingDown className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              {displayMode === "remaining"
                ? "Tuần còn nhiều nhất"
                : STRINGS.dashboard.lowestWeekly}
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-indigo-600">
              {typeof weeklyKpiValue === "number"
                ? `${weeklyKpiValue.toFixed(weeklyKpiValue % 1 === 0 ? 0 : 1)}%`
                : "--"}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Bento Dashboard Grid */}
      {statuses.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-7">
            <div
              className={`grid grid-cols-1 gap-5 ${
                statuses.length >= 2 ? "md:grid-cols-2" : ""
              }`}
            >
              {statuses.map((st, idx) => (
                <AccountCard
                  key={st.account.id}
                  status={st}
                  settings={settings}
                  displayMode={displayMode}
                  nowUnix={nowUnix}
                  isRecommended={bestChoice?.status.account.id === st.account.id}
                  index={idx}
                  onRescan={onRescan}
                  onManualEntry={onManualEntry}
                  onEdit={onEditAccount}
                  onViewHistory={onViewHistory}
                />
              ))}
            </div>

            {statuses.length === 1 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-start justify-between gap-4 rounded-3xl border-2 border-dashed border-indigo-200/90 bg-white/70 p-5 backdrop-blur-sm sm:flex-row sm:items-center"
              >
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Thêm tài khoản khác để so sánh & tối ưu quota
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Theo dõi song song nhiều profile CODEX_HOME hoặc tài khoản Antigravity.
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onAutoDiscover}
                    className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                  >
                    <ScanSearch className="h-3.5 w-3.5" />
                    {STRINGS.actions.autoDiscover}
                  </button>
                  <button
                    type="button"
                    onClick={onAddAccount}
                    className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#60A5FA] to-[#818CF8] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {STRINGS.actions.addAccount}
                  </button>
                </div>
              </motion.div>
            )}
          </div>

          <div className="xl:col-span-5">
            <DashboardSidePanel
              statuses={statuses}
              settings={settings}
              displayMode={displayMode}
              nowUnix={nowUnix}
              onViewHistory={onViewHistory}
            />
          </div>
        </div>
      )}
    </div>
  );
}
