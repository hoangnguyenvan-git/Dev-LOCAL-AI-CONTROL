import { useEffect, useState } from "react";
import { AccountCard } from "../components/AccountCard";
import { BestAccountBanner } from "../components/BestAccountBanner";
import { DashboardSidePanel } from "../components/DashboardSidePanel";
import { pickBestAccount, type Account, type AccountStatus, type AppSettings, type ColorMode, type DisplayMode } from "../lib/types";

interface DashboardPageProps {
  statuses: AccountStatus[];
  settings: AppSettings;
  displayMode: DisplayMode;
  colorMode: ColorMode;
  scanningTarget: "all" | string | null;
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
  colorMode,
  scanningTarget,
  nowUnix,
  onRescan,
  onAddAccount,
  onAutoDiscover,
  onEditAccount,
  onManualEntry,
  onViewHistory,
}: DashboardPageProps) {
  const bestChoice = pickBestAccount(statuses, nowUnix);
  const recommendedId = bestChoice?.status.account.id ?? statuses[0]?.account.id ?? null;
  const [chartAccountId, setChartAccountId] = useState<string | null>(recommendedId);

  useEffect(() => {
    if (!chartAccountId || !statuses.some((s) => s.account.id === chartAccountId)) {
      setChartAccountId(recommendedId);
    }
  }, [chartAccountId, recommendedId, statuses]);

  return (
    <div className="space-y-5">
      <BestAccountBanner
        statuses={statuses}
        bestChoice={bestChoice}
        settings={settings}
        accentTheme={settings.accentTheme}
        displayMode={displayMode}
        nowUnix={nowUnix}
        onAddAccount={onAddAccount}
        onAutoDiscover={onAutoDiscover}
      />

      {/* Bento Dashboard Grid (active from lg: 1024px so 1200px default window shows 2 columns) */}
      {statuses.length > 0 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div
              className={`grid grid-cols-1 gap-4 ${
                statuses.length >= 2 ? "md:grid-cols-2" : ""
              }`}
            >
              {statuses.map((st, idx) => (
                <AccountCard
                  key={st.account.id}
                  status={st}
                  index={idx}
                  settings={settings}
                  displayMode={displayMode}
                  nowUnix={nowUnix}
                  isRecommended={bestChoice?.status.account.id === st.account.id}
                  isFocused={chartAccountId === st.account.id}
                  isScanning={scanningTarget === st.account.id}
                  onFocusChart={() => setChartAccountId(st.account.id)}
                  onRescan={onRescan}
                  onManualEntry={onManualEntry}
                  onEdit={onEditAccount}
                  onViewHistory={onViewHistory}
                />
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <DashboardSidePanel
              statuses={statuses}
              settings={settings}
              displayMode={displayMode}
              colorMode={colorMode}
              focusedAccountId={chartAccountId}
              onSelectChartAccount={setChartAccountId}
              nowUnix={nowUnix}
              onViewHistory={onViewHistory}
            />
          </div>
        </div>
      )}
    </div>
  );
}
