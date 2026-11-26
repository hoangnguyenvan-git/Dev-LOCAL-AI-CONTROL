import { MotionConfig } from "framer-motion";
import {
  Activity,
  BarChart3,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Settings,
} from "lucide-react";
import { useState } from "react";
import { AccountModal } from "./components/AccountModal";
import { ManualEntryModal } from "./components/ManualEntryModal";
import { useQuotaMonitor } from "./hooks/useQuotaMonitor";
import { api } from "./lib/api";
import { STRINGS } from "./lib/i18n";
import type { Account } from "./lib/types";
import { DashboardPage } from "./pages/DashboardPage";
import { HistoryPage } from "./pages/HistoryPage";
import { SettingsPage } from "./pages/SettingsPage";

type TabId = "dashboard" | "history" | "settings";

const ACCENT_GLOW = {
  cyan: "from-cyan-500/20 via-sky-500/5 to-transparent",
  violet: "from-violet-500/20 via-fuchsia-500/5 to-transparent",
  emerald: "from-emerald-500/20 via-teal-500/5 to-transparent",
} as const;

export function App() {
  const { statuses, settings, loading, error, nowUnix, refresh } =
    useQuotaMonitor();
  const [tab, setTab] = useState<TabId>("dashboard");
  const [selectedHistoryAccount, setSelectedHistoryAccount] = useState<string | null>(
    null,
  );
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [manualAccount, setManualAccount] = useState<Account | null>(null);
  const [scanning, setScanning] = useState(false);

  const handleOpenAdd = () => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  };

  const handleOpenEdit = (account: Account) => {
    setEditingAccount(account);
    setAccountModalOpen(true);
  };

  const handleRescanAll = async () => {
    setScanning(true);
    try {
      await api.rescanAll();
      await refresh();
    } finally {
      setScanning(false);
    }
  };

  const handleRescanOne = async (accountId: string) => {
    setScanning(true);
    try {
      await api.rescanAccount(accountId);
      await refresh();
    } finally {
      setScanning(false);
    }
  };

  const handleViewHistory = (accountId: string) => {
    setSelectedHistoryAccount(accountId);
    setTab("history");
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="bg-cyber-grid relative min-h-screen overflow-hidden bg-[#060913] text-slate-100">
        {/* Ambient corner glow */}
        <div
          className={`pointer-events-none fixed inset-x-0 top-0 h-96 bg-gradient-to-b ${
            ACCENT_GLOW[settings.accentTheme] ?? ACCENT_GLOW.cyan
          }`}
        />

        <div className="relative mx-auto flex max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8">
          {/* Top Navigation Header */}
          <header className="glass-panel flex flex-col justify-between gap-4 rounded-3xl px-5 py-4 md:flex-row md:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-500 text-slate-950 shadow-[0_0_24px_-4px_rgba(34,211,238,0.7)]">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-white">
                  {STRINGS.appName}
                </h1>
                <p className="text-[11px] text-slate-400">{STRINGS.appSubtitle}</p>
              </div>
            </div>

            <nav className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800/90 bg-slate-950/70 p-1">
              <button
                type="button"
                onClick={() => setTab("dashboard")}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  tab === "dashboard"
                    ? "bg-cyan-500/20 text-cyan-200 shadow-inner"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                {STRINGS.nav.dashboard}
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  tab === "history"
                    ? "bg-cyan-500/20 text-cyan-200 shadow-inner"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                {STRINGS.nav.history}
              </button>
              <button
                type="button"
                onClick={() => setTab("settings")}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  tab === "settings"
                    ? "bg-cyan-500/20 text-cyan-200 shadow-inner"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                {STRINGS.nav.settings}
              </button>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRescanAll}
                disabled={scanning}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
                {STRINGS.actions.rescanAll}
              </button>
              <button
                type="button"
                onClick={handleOpenAdd}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-violet-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-[0_0_20px_-6px_rgba(34,211,238,0.65)] transition hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" />
                {STRINGS.actions.addAccount}
              </button>
            </div>
          </header>

          {error && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              Lỗi kết nối backend: {error}
            </div>
          )}

          {loading ? (
            <div className="glass-panel flex h-64 items-center justify-center rounded-3xl text-sm text-slate-400">
              Đang khởi tạo dữ liệu từ SQLite...
            </div>
          ) : (
            <main>
              {tab === "dashboard" && (
                <DashboardPage
                  statuses={statuses}
                  settings={settings}
                  nowUnix={nowUnix}
                  onRescan={handleRescanOne}
                  onAddAccount={handleOpenAdd}
                  onEditAccount={handleOpenEdit}
                  onManualEntry={(acc) => setManualAccount(acc)}
                  onViewHistory={handleViewHistory}
                />
              )}
              {tab === "history" && (
                <HistoryPage
                  statuses={statuses}
                  selectedAccountId={selectedHistoryAccount}
                  onSelectAccount={setSelectedHistoryAccount}
                />
              )}
              {tab === "settings" && (
                <SettingsPage
                  statuses={statuses}
                  settings={settings}
                  onAddAccount={handleOpenAdd}
                  onEditAccount={handleOpenEdit}
                  onSaved={refresh}
                />
              )}
            </main>
          )}
        </div>

        <AccountModal
          open={accountModalOpen}
          editing={editingAccount}
          onClose={() => setAccountModalOpen(false)}
          onSaved={refresh}
        />

        <ManualEntryModal
          account={manualAccount}
          onClose={() => setManualAccount(null)}
          onSaved={refresh}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
