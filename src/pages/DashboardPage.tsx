import { Cpu, Database, Layers, TrendingDown } from "lucide-react";
import { AccountCard } from "../components/AccountCard";
import { BestAccountBanner } from "../components/BestAccountBanner";
import { STRINGS } from "../lib/i18n";
import {
  getEffectiveWindow,
  pickBestAccount,
  type Account,
  type AccountStatus,
  type AppSettings,
} from "../lib/types";

interface DashboardPageProps {
  statuses: AccountStatus[];
  settings: AppSettings;
  nowUnix: number;
  onRescan: (accountId: string) => void;
  onAddAccount: () => void;
  onEditAccount: (account: Account) => void;
  onManualEntry: (account: Account) => void;
  onViewHistory: (accountId: string) => void;
}

export function DashboardPage({
  statuses,
  settings,
  nowUnix,
  onRescan,
  onAddAccount,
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

  return (
    <div className="space-y-6">
      <BestAccountBanner
        statuses={statuses}
        bestChoice={bestChoice}
        nowUnix={nowUnix}
        onAddAccount={onAddAccount}
      />

      {/* Quick Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass-panel flex items-center gap-3 rounded-2xl px-4 py-3">
          <div className="rounded-xl bg-cyan-500/15 p-2 text-cyan-300">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {STRINGS.dashboard.totalAccounts}
            </div>
            <div className="font-mono-tabular text-lg font-bold text-white">
              {statuses.length}
            </div>
          </div>
        </div>

        <div className="glass-panel flex items-center gap-3 rounded-2xl px-4 py-3">
          <div className="rounded-xl bg-emerald-500/15 p-2 text-emerald-300">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {STRINGS.dashboard.activeCodex}
            </div>
            <div className="font-mono-tabular text-lg font-bold text-white">
              {codexCount}
            </div>
          </div>
        </div>

        <div className="glass-panel flex items-center gap-3 rounded-2xl px-4 py-3">
          <div className="rounded-xl bg-violet-500/15 p-2 text-violet-300">
            <Database className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {STRINGS.dashboard.manualAccounts}
            </div>
            <div className="font-mono-tabular text-lg font-bold text-white">
              {manualCount}
            </div>
          </div>
        </div>

        <div className="glass-panel flex items-center gap-3 rounded-2xl px-4 py-3">
          <div className="rounded-xl bg-sky-500/15 p-2 text-sky-300">
            <TrendingDown className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {STRINGS.dashboard.lowestWeekly}
            </div>
            <div className="font-mono-tabular text-lg font-bold text-cyan-200">
              {typeof lowestWeekly === "number"
                ? `${lowestWeekly.toFixed(lowestWeekly % 1 === 0 ? 0 : 1)}%`
                : "--"}
            </div>
          </div>
        </div>
      </div>

      {/* Account Grid */}
      {statuses.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {statuses.map((st) => (
            <AccountCard
              key={st.account.id}
              status={st}
              settings={settings}
              nowUnix={nowUnix}
              isRecommended={bestChoice?.status.account.id === st.account.id}
              onRescan={onRescan}
              onManualEntry={onManualEntry}
              onEdit={onEditAccount}
              onViewHistory={onViewHistory}
            />
          ))}
        </div>
      )}
    </div>
  );
}
