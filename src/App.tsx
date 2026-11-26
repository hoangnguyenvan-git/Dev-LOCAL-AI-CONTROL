import { MotionConfig } from "framer-motion";
import {
  Activity,
  BarChart3,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ScanSearch,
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
  const [discovering, setDiscovering] = useState(false);
  const [discoveryNotice, setDiscoveryNotice] = useState<string | null>(null);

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

  const handleAutoDiscover = async () => {
    setDiscovering(true);
    setDiscoveryNotice(null);
    try {
      const added = await api.autoDiscoverCodexAccounts();
      await refresh();
      if (added.length > 0) {
        setDiscoveryNotice(
          `Đã tự động phát hiện và thêm ${added.length} tài khoản Codex mới.`,
        );
      } else {
        setDiscoveryNotice(
          "Không tìm thấy thư mục .codex mới nào chưa được thêm trên máy.",
        );
      }
      window.setTimeout(() => setDiscoveryNotice(null), 4000);
    } finally {
      setDiscovering(false);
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
      <div className="bg-pastel-canvas relative min-h-screen overflow-hidden text-slate-800">
        <div className="relative mx-auto flex max-w-[1680px] flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8 xl:px-10">
          {/* Top Navigation Header */}
          <header className="soft-card flex flex-col justify-between gap-4 rounded-3xl px-5 py-4 md:flex-row md:items-center">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#60A5FA] via-[#818CF8] to-[#A78BFA] text-white shadow-md shadow-indigo-500/25">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  {STRINGS.appName}
                </h1>
                <p className="text-xs text-slate-500">{STRINGS.appSubtitle}</p>
              </div>
            </div>

            <nav className="flex flex-wrap items-center gap-1 rounded-2xl bg-slate-100/90 p-1.5">
              <button
                type="button"
                onClick={() => setTab("dashboard")}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                  tab === "dashboard"
                    ? "bg-white text-indigo-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <LayoutDashboard className="h-4 w-4" />
                {STRINGS.nav.dashboard}
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                  tab === "history"
                    ? "bg-white text-indigo-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                {STRINGS.nav.history}
              </button>
              <button
                type="button"
                onClick={() => setTab("settings")}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                  tab === "settings"
                    ? "bg-white text-indigo-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Settings className="h-4 w-4" />
                {STRINGS.nav.settings}
              </button>
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoDiscover}
                disabled={discovering}
                title="Tự động quét các thư mục .codex trên máy (chỉ đọc sessions/)"
                className="flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/80 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
              >
                <ScanSearch className={`h-4 w-4 ${discovering ? "animate-pulse" : ""}`} />
                {STRINGS.actions.autoDiscover}
              </button>
              <button
                type="button"
                onClick={handleRescanAll}
                disabled={scanning}
                className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${scanning ? "animate-spin" : ""}`} />
                {STRINGS.actions.rescanAll}
              </button>
              <button
                type="button"
                onClick={handleOpenAdd}
                className="flex items-center gap-2 rounded-full bg-gradient-to-r from-[#60A5FA] via-[#818CF8] to-[#A78BFA] px-4 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:brightness-105"
              >
                <Plus className="h-4 w-4" />
                {STRINGS.actions.addAccount}
              </button>
            </div>
          </header>

          {discoveryNotice && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/90 px-4 py-3 text-sm font-medium text-indigo-700 shadow-xs">
              {discoveryNotice}
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              Lỗi kết nối backend: {error}
            </div>
          )}

          {loading ? (
            <div className="soft-card flex h-64 items-center justify-center rounded-3xl text-sm text-slate-500">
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
                  onAutoDiscover={handleAutoDiscover}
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
                  onAutoDiscover={handleAutoDiscover}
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
