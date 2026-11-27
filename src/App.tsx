import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  Download,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ScanSearch,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AccountModal } from "./components/AccountModal";
import { ManualEntryModal } from "./components/ManualEntryModal";
import { useAutoUpdater } from "./hooks/useAutoUpdater";
import { useQuotaMonitor } from "./hooks/useQuotaMonitor";
import { api } from "./lib/api";
import { STRINGS } from "./lib/i18n";
import type { Account, DisplayMode } from "./lib/types";
import { DashboardPage } from "./pages/DashboardPage";
import { HistoryPage } from "./pages/HistoryPage";
import { SettingsPage } from "./pages/SettingsPage";

type TabId = "dashboard" | "history" | "settings";

export function App() {
  const { statuses, settings, loading, error, nowUnix, refresh } =
    useQuotaMonitor();
  const updater = useAutoUpdater();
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
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    try {
      return localStorage.getItem("quota_pulse_display_mode") === "used"
        ? "used"
        : "remaining";
    } catch {
      return "remaining";
    }
  });

  const handleDisplayModeChange = (mode: DisplayMode) => {
    setDisplayMode(mode);
    try {
      localStorage.setItem("quota_pulse_display_mode", mode);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let timer: number | undefined;
    void api
      .onAccountsAutoAdded((labels) => {
        if (labels.length > 0) {
          setDiscoveryNotice(
            `Đã tự động thêm ${labels.length} tài khoản Codex mới: ${labels.join(", ")}`,
          );
          if (timer) window.clearTimeout(timer);
          timer = window.setTimeout(() => setDiscoveryNotice(null), 6000);
          void refresh();
        }
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      if (unlisten) unlisten();
      if (timer) window.clearTimeout(timer);
    };
  }, [refresh]);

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
        {/* Drifting ambient pastel aurora orbs */}
        <div className="animate-aurora-1 pointer-events-none fixed -top-24 -left-24 h-96 w-96 rounded-full bg-sky-300/35 blur-3xl" />
        <div className="animate-aurora-2 pointer-events-none fixed top-12 -right-24 h-[28rem] w-[28rem] rounded-full bg-violet-300/35 blur-3xl" />
        <div className="animate-aurora-3 pointer-events-none fixed -bottom-28 left-1/3 h-96 w-96 rounded-full bg-emerald-200/35 blur-3xl" />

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
                className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                  tab === "dashboard"
                    ? "text-indigo-600"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {tab === "dashboard" && (
                  <motion.span
                    layoutId="activeNavTab"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-white shadow-sm"
                  />
                )}
                <LayoutDashboard className="relative z-10 h-4 w-4" />
                <span className="relative z-10">{STRINGS.nav.dashboard}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                  tab === "history"
                    ? "text-indigo-600"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {tab === "history" && (
                  <motion.span
                    layoutId="activeNavTab"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-white shadow-sm"
                  />
                )}
                <BarChart3 className="relative z-10 h-4 w-4" />
                <span className="relative z-10">{STRINGS.nav.history}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("settings")}
                className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                  tab === "settings"
                    ? "text-indigo-600"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {tab === "settings" && (
                  <motion.span
                    layoutId="activeNavTab"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-white shadow-sm"
                  />
                )}
                <Settings className="relative z-10 h-4 w-4" />
                <span className="relative z-10">{STRINGS.nav.settings}</span>
              </button>
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center rounded-full bg-slate-100/90 p-1"
                title="Chuyển đổi hiển thị % còn lại hoặc % đã dùng"
              >
                <button
                  type="button"
                  onClick={() => handleDisplayModeChange("remaining")}
                  className={`relative rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    displayMode === "remaining"
                      ? "text-indigo-600"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {displayMode === "remaining" && (
                    <motion.span
                      layoutId="activeDisplayMode"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">Còn lại</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDisplayModeChange("used")}
                  className={`relative rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    displayMode === "used"
                      ? "text-indigo-600"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {displayMode === "used" && (
                    <motion.span
                      layoutId="activeDisplayMode"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">Đã dùng</span>
                </button>
              </div>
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

          {updater.availableUpdate && (
            <div className="soft-card flex flex-col justify-between gap-3 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/95 via-white to-sky-50/95 px-5 py-3.5 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-indigo-900">
                  <Download className="h-4 w-4 text-indigo-600" />
                  <span>
                    Đã có phiên bản mới{" "}
                    <span className="font-mono-tabular text-indigo-600">
                      v{updater.availableUpdate.version}
                    </span>
                  </span>
                </div>
                {updater.status === "downloading" ? (
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-48 overflow-hidden rounded-full bg-indigo-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#60A5FA] to-[#8B5CF6] transition-all"
                        style={{ width: `${updater.progressPercent}%` }}
                      />
                    </div>
                    <span className="font-mono-tabular text-xs font-semibold text-indigo-700">
                      Đang tải {updater.progressPercent}%...
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    Bấm để tự động tải, cài đặt và khởi động lại Quota Pulse.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void updater.installUpdate()}
                disabled={updater.status === "downloading"}
                className="flex shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#60A5FA] via-[#818CF8] to-[#A78BFA] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {updater.status === "downloading"
                  ? "Đang cập nhật..."
                  : "Tải & Cập nhật ngay"}
              </button>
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
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  {tab === "dashboard" && (
                    <DashboardPage
                      statuses={statuses}
                      settings={settings}
                      displayMode={displayMode}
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
                      updater={updater}
                      onAddAccount={handleOpenAdd}
                      onAutoDiscover={handleAutoDiscover}
                      onEditAccount={handleOpenEdit}
                      onSaved={refresh}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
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
