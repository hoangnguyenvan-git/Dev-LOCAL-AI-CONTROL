import { motion } from "framer-motion";
import {
  Check,
  Download,
  Edit3,
  FolderSync,
  Plus,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Unlink,
  Upload,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { AutoUpdaterState } from "../hooks/useAutoUpdater";
import { api } from "../lib/api";
import { STRINGS } from "../lib/i18n";
import type {
  AccentTheme,
  Account,
  AccountStatus,
  AppSettings,
} from "../lib/types";

interface SettingsPageProps {
  statuses: AccountStatus[];
  settings: AppSettings;
  updater: AutoUpdaterState;
  onAddAccount: () => void;
  onAutoDiscover: () => void;
  onEditAccount: (account: Account) => void;
  onSaved: () => Promise<void>;
  onNotify: (text: string, tone?: "info" | "error") => void;
}

export function SettingsPage({
  statuses,
  settings,
  updater,
  onAddAccount,
  onAutoDiscover,
  onEditAccount,
  onSaved,
  onNotify,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (
      draft.warnAmberThreshold < 1 ||
      draft.warnRedThreshold > 100 ||
      draft.warnAmberThreshold >= draft.warnRedThreshold
    ) {
      setFormError("Ngưỡng cảnh báo vàng phải nhỏ hơn ngưỡng nguy hiểm đỏ (1–100%).");
      return;
    }

    if (
      draft.notifyThreshold1 < 1 ||
      draft.notifyThreshold2 > 100 ||
      draft.notifyThreshold1 >= draft.notifyThreshold2
    ) {
      setFormError("Thông báo OS mức 1 phải nhỏ hơn mức 2 (1–100%).");
      return;
    }

    setSaving(true);
    setSavedBanner(false);
    try {
      await api.setSettings(draft);
      await onSaved();
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 2500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePickSyncFolder = async () => {
    const picked = await api.pickSyncFolder();
    if (!picked) return;
    const nextSettings = { ...draft, syncFolderPath: picked };
    setDraft(nextSettings);
    try {
      await api.setSettings(nextSettings);
      await onSaved();
      onNotify("Đã liên kết thư mục đồng bộ & chạy đồng bộ ban đầu.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const handleClearSyncFolder = async () => {
    const nextSettings = { ...draft, syncFolderPath: null };
    setDraft(nextSettings);
    try {
      await api.setSettings(nextSettings);
      await onSaved();
      onNotify("Đã bỏ liên kết thư mục đồng bộ.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await api.syncNow();
      await onSaved();
      onNotify(
        `Đồng bộ xong: đọc ${res.peerFilesRead} máy khác, thêm ${res.importedSnapshots} snapshot & ${res.importedAccounts} tài khoản.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleExportFile = async () => {
    const filePath = await api.pickExportFile();
    if (!filePath) return;
    try {
      const count = await api.exportSyncFile(filePath);
      onNotify(`Đã xuất ${count} snapshot ra file .json.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const handleImportFile = async () => {
    const filePath = await api.pickImportFile();
    if (!filePath) return;
    try {
      const res = await api.importSyncFile(filePath);
      await onSaved();
      onNotify(
        `Đã nhập ${res.importedSnapshots} snapshot mới (${res.importedAccounts} tài khoản mới).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const amberPct = Math.min(99, Math.max(1, draft.warnAmberThreshold));
  const redPct = Math.min(100, Math.max(amberPct + 1, draft.warnRedThreshold));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Left column: Accounts + Multi-PC Sync */}
      <div className="space-y-6">
        <section className="soft-card rounded-3xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {STRINGS.settings.accountsSection}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Quản lý thư mục CODEX_HOME hoặc tài khoản nhập tay
              </p>
            </div>
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onAutoDiscover}
                className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25 dark:hover:text-indigo-100"
              >
                <ScanSearch className="h-3.5 w-3.5" />
                {STRINGS.actions.autoDiscover}
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onAddAccount}
                className="accent-gradient-bg flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-105"
              >
                <Plus className="h-3.5 w-3.5" />
                {STRINGS.actions.addAccount}
              </motion.button>
            </div>
          </div>

          {statuses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400">
              Chưa có tài khoản nào. Nhấn <strong>{STRINGS.actions.autoDiscover}</strong> hoặc{" "}
              <strong>{STRINGS.actions.addAccount}</strong> để thêm.
            </div>
          ) : (
            <div className="space-y-2.5">
              {statuses.map(({ account }) => (
                <div
                  key={account.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-slate-700/70 dark:bg-slate-800/55"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: account.color }}
                      />
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {account.label}
                      </span>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 uppercase dark:bg-indigo-500/20 dark:text-indigo-200">
                        {account.provider}
                      </span>
                    </div>
                    <div className="select-text mt-1 truncate font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                      {account.path ?? "Nhập thủ công (manual)"}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Chỉnh sửa ${account.label}`}
                    onClick={() => onEditAccount(account)}
                    className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-400 dark:hover:bg-slate-700 dark:hover:text-indigo-300"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Ứng dụng hoạt động 100% offline, chỉ đọc file{" "}
              <code className="font-semibold text-emerald-700 dark:text-emerald-300">
                sessions/*.jsonl
              </code>{" "}
              và không bao giờ mở{" "}
              <code className="font-semibold text-emerald-700 dark:text-emerald-300">
                auth.json
              </code>{" "}
              hay gửi dữ liệu ra ngoài.
            </span>
          </div>
        </section>

        {/* Multi-PC Snapshot Sync Section */}
        <section className="soft-card rounded-3xl p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="rounded-2xl bg-sky-100 p-2.5 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300">
                <FolderSync className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Đồng bộ Snapshot 2 máy (Offline)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chọn thư mục OneDrive / Google Drive / Syncthing để tự gộp quota giữa PC công ty & máy nhà
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/85 p-3 dark:border-slate-700/70 dark:bg-slate-800/55">
              <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Thư mục đồng bộ chung
              </div>
              <div className="select-text truncate font-mono-tabular text-xs text-slate-800 dark:text-slate-200">
                {draft.syncFolderPath?.trim()
                  ? draft.syncFolderPath
                  : "Chưa liên kết thư mục đồng bộ"}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={handlePickSyncFolder}
                  className="flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25 dark:hover:text-sky-100"
                >
                  <FolderSync className="h-3.5 w-3.5" />
                  {draft.syncFolderPath ? "Đổi thư mục" : "Chọn thư mục sync"}
                </motion.button>

                {draft.syncFolderPath && (
                  <>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      disabled={syncing}
                      onClick={handleSyncNow}
                      className="accent-gradient-bg flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                      {syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
                    </motion.button>
                    <button
                      type="button"
                      onClick={handleClearSyncFolder}
                      className="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-rose-400/60 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      Bỏ liên kết
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/75 bg-slate-50/60 px-3.5 py-2.5 dark:border-slate-700/60 dark:bg-slate-800/40">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Hoặc chép tay qua file lẻ:
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportFile}
                  className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-400 dark:hover:bg-slate-700 dark:hover:text-indigo-300"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Xuất .json
                </button>
                <button
                  type="button"
                  onClick={handleImportFile}
                  className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-400 dark:hover:bg-slate-700 dark:hover:text-indigo-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  Nhập .json
                </button>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Mỗi máy chỉ ghi file riêng <code className="font-semibold text-slate-700 dark:text-slate-200">quota_pulse_node_*.json</code> (~vài KB, chỉ chứa % và giờ reset 10 ngày gần nhất — 0% auth/code), tránh hoàn toàn xung đột ghi đè.
            </p>
          </div>
        </section>
      </div>

      {/* Right column: Thresholds & Preferences */}
      <section className="soft-card h-fit rounded-3xl p-5">
        <h2 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
          {STRINGS.settings.thresholdsSection}
        </h2>
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          Tùy chỉnh ngưỡng đổi màu vòng đo và cảnh báo hệ thống
        </p>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {STRINGS.settings.amberThreshold}
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={draft.warnAmberThreshold}
                onChange={(e) =>
                  setDraft({ ...draft, warnAmberThreshold: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {STRINGS.settings.redThreshold}
              </label>
              <input
                type="number"
                min={2}
                max={100}
                value={draft.warnRedThreshold}
                onChange={(e) =>
                  setDraft({ ...draft, warnRedThreshold: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          {/* 3-Zone Visual Threshold Preview Bar */}
          <div className="rounded-2xl border border-slate-200/75 bg-slate-50/75 p-3 dark:border-slate-700/60 dark:bg-slate-800/45">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Minh họa vùng % đã dùng</span>
              <span className="font-mono-tabular">
                0% · {amberPct}% · {redPct}% · 100%
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full">
              <div
                className="bg-emerald-400 transition-all duration-300"
                style={{ width: `${amberPct}%` }}
              />
              <div
                className="bg-amber-400 transition-all duration-300"
                style={{ width: `${Math.max(0, redPct - amberPct)}%` }}
              />
              <div
                className="bg-rose-500 transition-all duration-300"
                style={{ width: `${Math.max(0, 100 - redPct)}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {STRINGS.settings.notify1}
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={draft.notifyThreshold1}
                onChange={(e) =>
                  setDraft({ ...draft, notifyThreshold1: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {STRINGS.settings.notify2}
              </label>
              <input
                type="number"
                min={2}
                max={100}
                value={draft.notifyThreshold2}
                onChange={(e) =>
                  setDraft({ ...draft, notifyThreshold2: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {STRINGS.settings.pollInterval}
              </label>
              <input
                type="number"
                min={5}
                max={300}
                value={draft.pollIntervalSecs}
                onChange={(e) =>
                  setDraft({ ...draft, pollIntervalSecs: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {STRINGS.settings.themeAccent}
              </label>
              <select
                value={draft.accentTheme}
                onChange={(e) =>
                  setDraft({ ...draft, accentTheme: e.target.value as AccentTheme })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
              >
                <option value="cyan" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  Periwinkle Sky
                </option>
                <option value="violet" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  Pastel Violet
                </option>
                <option value="emerald" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  Mint Fresh
                </option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
            <input
              type="checkbox"
              checked={draft.notifyOnReset}
              onChange={(e) =>
                setDraft({ ...draft, notifyOnReset: e.target.checked })
              }
              className="h-4 w-4 accent-indigo-500"
            />
            {STRINGS.settings.notifyOnReset}
          </label>

          {formError && (
            <div className="select-text rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            {savedBanner ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Check className="h-4 w-4" />
                {STRINGS.settings.saveSuccess}
              </span>
            ) : (
              <span />
            )}

            <motion.button
              type="submit"
              whileTap={{ scale: 0.97 }}
              disabled={saving}
              className="accent-gradient-bg rounded-full px-6 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 hover:brightness-105 disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : STRINGS.actions.save}
            </motion.button>
          </div>
        </form>
      </section>

      {/* Auto-Updater */}
      <section className="soft-card rounded-3xl p-5 lg:col-span-2">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Cập nhật ứng dụng
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Phiên bản hiện tại:{" "}
              <span className="font-mono-tabular font-semibold text-indigo-600 dark:text-sky-300">
                v0.1.10
              </span>{" "}
              · Chỉ kết nối GitHub Releases của repo khi kiểm tra cập nhật.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void updater.checkForUpdates(false)}
              disabled={updater.status === "checking" || updater.status === "downloading"}
              className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25 dark:hover:text-indigo-100"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${updater.status === "checking" ? "animate-spin" : ""}`}
              />
              {updater.status === "checking" ? "Đang kiểm tra..." : "Kiểm tra cập nhật ngay"}
            </button>

            {updater.availableUpdate && (
              <button
                type="button"
                onClick={() => void updater.installUpdate()}
                disabled={updater.status === "downloading"}
                className="accent-gradient-bg flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Tải & Cập nhật v{updater.availableUpdate.version}
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
            <input
              type="checkbox"
              checked={updater.autoCheckUpdates}
              onChange={(e) => updater.setAutoCheckUpdates(e.target.checked)}
              className="h-4 w-4 accent-indigo-500"
            />
            Tự kiểm tra cập nhật khi mở app
          </label>

          <div className="text-xs">
            {updater.status === "up-to-date" && (
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                Bạn đang dùng phiên bản mới nhất.
              </span>
            )}
            {updater.status === "available" && updater.availableUpdate && (
              <span className="font-semibold text-indigo-600 dark:text-sky-300">
                Có bản mới v{updater.availableUpdate.version} sẵn sàng cài đặt.
              </span>
            )}
            {updater.status === "downloading" && (
              <span className="font-mono-tabular font-semibold text-indigo-600 dark:text-sky-300">
                Đang tải bản cập nhật ({updater.progressPercent}%)...
              </span>
            )}
            {updater.status === "error" && updater.errorMessage && (
              <span className="text-rose-600 dark:text-rose-400">
                Không thể kiểm tra cập nhật: {updater.errorMessage}
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
