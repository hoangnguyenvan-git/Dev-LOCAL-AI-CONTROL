import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Download,
  LayoutDashboard,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AccountModal } from "./components/AccountModal";
import { ManualEntryModal } from "./components/ManualEntryModal";
import { useAutoUpdater } from "./hooks/useAutoUpdater";
import { useQuotaMonitor } from "./hooks/useQuotaMonitor";
import { api } from "./lib/api";
import { STRINGS } from "./lib/i18n";
import type { Account, ColorMode, DisplayMode } from "./lib/types";
import { DashboardPage } from "./pages/DashboardPage";
import { HistoryPage } from "./pages/HistoryPage";
import { SettingsPage } from "./pages/SettingsPage";

type TabId = "dashboard" | "history" | "settings";

interface ToastNotice {
  id: number;
  text: string;
  tone: "info" | "error";
}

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
  const [scanningTarget, setScanningTarget] = useState<"all" | string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    try {
      return localStorage.getItem("quota_pulse_display_mode") === "used"
        ? "used"
        : "remaining";
    } catch {
      return "remaining";
    }
  });

  const [colorMode, setColorMode] = useState<ColorMode>(() => {
    try {
      return localStorage.getItem("quota_pulse_color_mode") === "dark"
        ? "dark"
        : "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", colorMode === "dark");
    document.documentElement.style.colorScheme = colorMode;
    try {
      localStorage.setItem("quota_pulse_color_mode", colorMode);
    } catch {
      // ignore storage errors
    }
  }, [colorMode]);

  const showToast = useCallback((text: string, tone: "info" | "error" = "info") => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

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
    void api
      .onAccountsAutoAdded((labels) => {
        if (labels.length > 0) {
          showToast(
            `Đã tự động thêm ${labels.length} tài khoản Codex mới: ${labels.join(", ")}`,
          );
          void refresh();
        }
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      if (unlisten) unlisten();
    };
  }, [refresh, showToast]);

  const handleOpenAdd = () => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  };

  const handleOpenEdit = (account: Account) => {
    setEditingAccount(account);
    setAccountModalOpen(true);
  };

  const handleRescanAll = useCallback(async () => {
    if (scanningTarget !== null) return;
    setScanningTarget("all");
    try {
      const count = await api.rescanAll();
      await refresh();
      if (count > 0) {
        showToast(`Đã cập nhật ${count} bản ghi mới.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setScanningTarget(null);
    }
  }, [scanningTarget, refresh, showToast]);

  const handleAutoDiscover = async () => {
    try {
      const added = await api.autoDiscoverCodexAccounts();
      await refresh();
      if (added.length > 0) {
        showToast(`Đã tự động phát hiện và thêm ${added.length} tài khoản Codex mới.`);
      } else {
        showToast("Không tìm thấy thư mục .codex mới nào chưa được thêm trên máy.");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const handleRescanOne = async (accountId: string) => {
    if (scanningTarget !== null) return;
    setScanningTarget(accountId);
    try {
      await api.rescanAccount(accountId);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setScanningTarget(null);
    }
  };

  const handleViewHistory = (accountId: string) => {
    setSelectedHistoryAccount(accountId);
    setTab("history");
  };

  // Global desktop shortcut: Ctrl+R rescans logs (+ syncs if configured)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") {
        e.preventDefault();
        void handleRescanAll();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRescanAll]);

  const manualStatus = manualAccount
    ? (statuses.find((s) => s.account.id === manualAccount.id) ?? null)
    : null;

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-accent={settings.accentTheme}
        className="bg-pastel-canvas relative min-h-screen overflow-hidden text-slate-800 transition-colors duration-300 dark:text-slate-100"
      >
        {/* Drifting ambient pastel aurora orbs */}
        <div className="animate-aurora-1 pointer-events-none fixed -top-24 -left-24 h-96 w-96 rounded-full bg-sky-300/35 blur-3xl dark:bg-sky-500/15" />
        <div className="animate-aurora-2 pointer-events-none fixed top-12 -right-24 h-[28rem] w-[28rem] rounded-full bg-violet-300/35 blur-3xl dark:bg-violet-500/15" />
        <div className="animate-aurora-3 pointer-events-none fixed -bottom-28 left-1/3 h-96 w-96 rounded-full bg-emerald-200/35 blur-3xl dark:bg-emerald-500/12" />

        <div className="relative mx-auto flex max-w-[1680px] flex-col gap-5 px-4 py-4 sm:px-6 lg:px-8">
          {/* Compact Single-Row Top Navigation Header */}
          <header className="soft-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
            <div className="flex items-center gap-3">
              <motion.div
                whileHover={{ rotate: 8, scale: 1.04 }}
                transition={{ type: "spring", stiffness: 360, damping: 20 }}
                className="accent-gradient-bg flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-md shadow-indigo-500/20"
              >
                <Activity className="h-4 w-4" />
              </motion.div>
              <div className="leading-tight">
                <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  {STRINGS.appName}
                </h1>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  100% Offline · Local Monitor
                </p>
              </div>
            </div>

            <nav className="flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setTab("dashboard")}
                className={`relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  tab === "dashboard"
                    ? "text-[var(--accent-text)]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                {tab === "dashboard" && (
                  <motion.span
                    layoutId="activeNavTab"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white shadow-xs dark:bg-slate-700/90"
                  />
                )}
                <LayoutDashboard className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{STRINGS.nav.dashboard}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className={`relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  tab === "history"
                    ? "text-[var(--accent-text)]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                {tab === "history" && (
                  <motion.span
                    layoutId="activeNavTab"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white shadow-xs dark:bg-slate-700/90"
                  />
                )}
                <BarChart3 className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{STRINGS.nav.history}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("settings")}
                className={`relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  tab === "settings"
                    ? "text-[var(--accent-text)]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                {tab === "settings" && (
                  <motion.span
                    layoutId="activeNavTab"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white shadow-xs dark:bg-slate-700/90"
                  />
                )}
                <Settings className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{STRINGS.nav.settings}</span>
              </button>
            </nav>

            <div className="flex items-center gap-2">
              <div
                className="flex items-center rounded-full bg-slate-100/90 p-0.5 dark:bg-slate-800/80"
                title="Chuyển đổi hiển thị % còn lại hoặc % đã dùng"
              >
                <button
                  type="button"
                  onClick={() => handleDisplayModeChange("remaining")}
                  className={`relative rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    displayMode === "remaining"
                      ? "text-[var(--accent-text)]"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  {displayMode === "remaining" && (
                    <motion.span
                      layoutId="activeDisplayMode"
                      transition={{ type: "spring", stiffness: 440, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white shadow-xs dark:bg-slate-700"
                    />
                  )}
                  <span className="relative z-10">Còn lại</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDisplayModeChange("used")}
                  className={`relative rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    displayMode === "used"
                      ? "text-[var(--accent-text)]"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  {displayMode === "used" && (
                    <motion.span
                      layoutId="activeDisplayMode"
                      transition={{ type: "spring", stiffness: 440, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white shadow-xs dark:bg-slate-700"
                    />
                  )}
                  <span className="relative z-10">Đã dùng</span>
                </button>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => setColorMode((m) => (m === "light" ? "dark" : "light"))}
                title={colorMode === "light" ? "Chuyển sang giao diện Tối" : "Chuyển sang giao diện Sáng"}
                aria-label="Chuyển đổi chế độ Sáng hoặc Tối"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-xs transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:border-sky-400 dark:hover:bg-slate-700/80 dark:hover:text-amber-200"
              >
                {colorMode === "light" ? (
                  <Moon className="h-4 w-4" />
                ) : (
                  <Sun className="h-4 w-4" />
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleRescanAll}
                disabled={scanningTarget !== null}
                title="Quét lại log toàn bộ tài khoản (Ctrl+R)"
                className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-400 dark:hover:bg-slate-700/80 dark:hover:text-indigo-300"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${scanningTarget === "all" ? "animate-spin" : ""}`}
                />
                Quét lại
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleOpenAdd}
                className="accent-gradient-bg flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-105"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm
              </motion.button>
            </div>
          </header>

          {updater.availableUpdate && (
            <div className="soft-card flex flex-col justify-between gap-3 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/95 via-white to-sky-50/95 px-5 py-3.5 sm:flex-row sm:items-center dark:border-indigo-500/35 dark:from-indigo-950/75 dark:via-slate-900 dark:to-sky-950/70">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-indigo-900 dark:text-indigo-100">
                  <Download className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
                  <span>
                    Đã có phiên bản mới{" "}
                    <span className="font-mono-tabular text-indigo-600 dark:text-sky-300">
                      v{updater.availableUpdate.version}
                    </span>
                  </span>
                </div>
                {updater.status === "downloading" ? (
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-48 overflow-hidden rounded-full bg-indigo-100 dark:bg-slate-800">
                      <div
                        className="accent-gradient-bg h-full rounded-full transition-all"
                        style={{ width: `${updater.progressPercent}%` }}
                      />
                    </div>
                    <span className="font-mono-tabular text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                      Đang tải {updater.progressPercent}%...
                    </span>
                  </div>
                ) : (
                  <>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Bấm để tự động tải, cài đặt và khởi động lại Quota Pulse.
                    </p>
                    {updater.availableUpdate.body?.trim() && (
                      <div className="mt-1.5 max-h-24 overflow-y-auto whitespace-pre-line rounded-xl border border-indigo-200/70 bg-white/70 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-indigo-500/25 dark:bg-slate-900/60 dark:text-slate-200">
                        {updater.availableUpdate.body.trim()}
                      </div>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => void updater.installUpdate()}
                disabled={updater.status === "downloading"}
                className="accent-gradient-bg flex shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {updater.status === "downloading"
                  ? "Đang cập nhật..."
                  : "Tải & Cập nhật ngay"}
              </button>
            </div>
          )}
          {error && (
            <div className="select-text rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200">
              Lỗi kết nối backend: {error}
            </div>
          )}

          {loading ? (
            <div className="soft-card flex h-64 items-center justify-center rounded-3xl text-sm text-slate-500 dark:text-slate-400">
              Đang khởi tạo dữ liệu từ SQLite...
            </div>
          ) : (
            <main>
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                >
                  {tab === "dashboard" && (
                    <DashboardPage
                      statuses={statuses}
                      settings={settings}
                      displayMode={displayMode}
                      colorMode={colorMode}
                      scanningTarget={scanningTarget}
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
                      settings={settings}
                      displayMode={displayMode}
                      colorMode={colorMode}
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
                      onNotify={showToast}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          )}
        </div>

        {/* Floating Toast Notification (zero layout shift) */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className={`fixed right-5 bottom-5 z-50 flex max-w-sm items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-lg backdrop-blur-md ${
                toast.tone === "error"
                  ? "border-rose-200 bg-rose-50/95 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/90 dark:text-rose-200"
                  : "border-indigo-200 bg-white/95 text-slate-800 dark:border-indigo-500/35 dark:bg-slate-900/95 dark:text-slate-100"
              }`}
            >
              <CheckCircle2
                className={`h-4 w-4 shrink-0 ${
                  toast.tone === "error"
                    ? "text-rose-500"
                    : "text-emerald-500"
                }`}
              />
              <span>{toast.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AccountModal
          open={accountModalOpen}
          editing={editingAccount}
          onClose={() => setAccountModalOpen(false)}
          onSaved={refresh}
        />

        <ManualEntryModal
          account={manualAccount}
          currentStatus={manualStatus}
          displayMode={displayMode}
          onClose={() => setManualAccount(null)}
          onSaved={refresh}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
