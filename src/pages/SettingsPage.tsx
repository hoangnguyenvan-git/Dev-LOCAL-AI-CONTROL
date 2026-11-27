import { useEffect, useState, type FormEvent } from "react";
import { Check, Download, Edit3, Plus, RefreshCw, ScanSearch, ShieldCheck } from "lucide-react";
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
}

export function SettingsPage({
  statuses,
  settings,
  updater,
  onAddAccount,
  onAutoDiscover,
  onEditAccount,
  onSaved,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    try {
      await api.setSettings(draft);
      await onSaved();
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Accounts List */}
      <section className="soft-card rounded-3xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {STRINGS.settings.accountsSection}
            </h2>
            <p className="text-xs text-slate-500">
              Quản lý thư mục CODEX_HOME hoặc tài khoản nhập tay
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAutoDiscover}
              className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <ScanSearch className="h-3.5 w-3.5" />
              {STRINGS.actions.autoDiscover}
            </button>
            <button
              type="button"
              onClick={onAddAccount}
              className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#60A5FA] to-[#818CF8] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-105"
            >
              <Plus className="h-3.5 w-3.5" />
              {STRINGS.actions.addAccount}
            </button>
          </div>
        </div>

        {statuses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
            Chưa có tài khoản nào. Nhấn <strong>{STRINGS.actions.autoDiscover}</strong> hoặc{" "}
            <strong>{STRINGS.actions.addAccount}</strong> để thêm.
          </div>
        ) : (
          <div className="space-y-2.5">
            {statuses.map(({ account }) => (
              <div
                key={account.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: account.color }}
                    />
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {account.label}
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 uppercase">
                      {account.provider}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono-tabular text-xs text-slate-500">
                    {account.path ?? "Nhập thủ công (manual)"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onEditAccount(account)}
                  className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:border-indigo-300 hover:text-indigo-600"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-800">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Ứng dụng hoạt động 100% offline, chỉ đọc file <code className="font-semibold text-emerald-700">sessions/*.jsonl</code> và không bao giờ mở <code className="font-semibold text-emerald-700">auth.json</code> hay gửi dữ liệu ra ngoài.
          </span>
        </div>
      </section>

      {/* Thresholds & Preferences */}
      <section className="soft-card rounded-3xl p-5">
        <h2 className="mb-1 text-base font-bold text-slate-900">
          {STRINGS.settings.thresholdsSection}
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Tùy chỉnh ngưỡng đổi màu vòng đo và cảnh báo hệ thống
        </p>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {STRINGS.settings.redThreshold}
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.warnRedThreshold}
                onChange={(e) =>
                  setDraft({ ...draft, warnRedThreshold: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {STRINGS.settings.notify1}
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.notifyThreshold1}
                onChange={(e) =>
                  setDraft({ ...draft, notifyThreshold1: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {STRINGS.settings.notify2}
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.notifyThreshold2}
                onChange={(e) =>
                  setDraft({ ...draft, notifyThreshold2: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {STRINGS.settings.themeAccent}
              </label>
              <select
                value={draft.accentTheme}
                onChange={(e) =>
                  setDraft({ ...draft, accentTheme: e.target.value as AccentTheme })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              >
                <option value="cyan">Periwinkle Sky</option>
                <option value="violet">Pastel Violet</option>
                <option value="emerald">Mint Fresh</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs font-medium text-slate-700">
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

          <div className="flex items-center justify-between pt-2">
            {savedBanner ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                <Check className="h-4 w-4" />
                {STRINGS.settings.saveSuccess}
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-gradient-to-r from-[#60A5FA] via-[#818CF8] to-[#A78BFA] px-6 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 hover:brightness-105 disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : STRINGS.actions.save}
            </button>
          </div>
        </form>
      </section>

      {/* Auto-Updater */}
      <section className="soft-card rounded-3xl p-5 lg:col-span-2">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cập nhật ứng dụng
            </h2>
            <p className="text-xs text-slate-500">
              Phiên bản hiện tại: <span className="font-mono-tabular font-semibold text-indigo-600">v0.1.2</span> · Chỉ kết nối GitHub Releases của repo khi kiểm tra cập nhật.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void updater.checkForUpdates(false)}
              disabled={updater.status === "checking" || updater.status === "downloading"}
              className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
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
                className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#60A5FA] to-[#818CF8] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Tải & Cập nhật v{updater.availableUpdate.version}
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs font-medium text-slate-700">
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
              <span className="font-semibold text-emerald-600">
                Bạn đang dùng phiên bản mới nhất.
              </span>
            )}
            {updater.status === "available" && updater.availableUpdate && (
              <span className="font-semibold text-indigo-600">
                Có bản mới v{updater.availableUpdate.version} sẵn sàng cài đặt.
              </span>
            )}
            {updater.status === "downloading" && (
              <span className="font-mono-tabular font-semibold text-indigo-600">
                Đang tải bản cập nhật ({updater.progressPercent}%)...
              </span>
            )}
            {updater.status === "error" && updater.errorMessage && (
              <span className="text-rose-600">
                Không thể kiểm tra cập nhật: {updater.errorMessage}
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
