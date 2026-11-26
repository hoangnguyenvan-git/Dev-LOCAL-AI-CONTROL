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
  onAutoDiscover: () => void;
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

  return (
    <div className="space-y-6">
      <BestAccountBanner
        statuses={statuses}
        bestChoice={bestChoice}
        accentTheme={settings.accentTheme}
        nowUnix={nowUnix}
        onAddAccount={onAddAccount}
        onAutoDiscover={onAutoDiscover}
      />

      {/* Quick Telemetry Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="soft-card flex items-center gap-3.5 rounded-3xl px-5 py-4">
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
        </div>

        <div className="soft-card flex items-center gap-3.5 rounded-3xl px-5 py-4">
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
        </div>

        <div className="soft-card flex items-center gap-3.5 rounded-3xl px-5 py-4">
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
        </div>

        <div className="soft-card flex items-center gap-3.5 rounded-3xl px-5 py-4">
          <div className="rounded-2xl bg-indigo-100 p-3 text-indigo-600">
            <TrendingDown className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              {STRINGS.dashboard.lowestWeekly}
            </div>
            <div className="font-mono-tabular text-2xl font-bold text-indigo-600">
              {typeof lowestWeekly === "number"
                ? `${lowestWeekly.toFixed(lowestWeekly % 1 === 0 ? 0 : 1)}%`
                : "--"}
            </div>
          </div>
        </div>
      </div>

      {/* Account Grid */}
      {statuses.length > 0 && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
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
