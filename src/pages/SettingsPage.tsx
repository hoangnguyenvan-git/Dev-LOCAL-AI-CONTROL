import { useEffect, useState, type FormEvent } from "react";
import { Check, Edit3, Plus, ShieldCheck } from "lucide-react";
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
  onAddAccount: () => void;
  onEditAccount: (account: Account) => void;
  onSaved: () => Promise<void>;
}

export function SettingsPage({
  statuses,
  settings,
  onAddAccount,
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
      <section className="glass-panel rounded-3xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              {STRINGS.settings.accountsSection}
            </h2>
            <p className="text-xs text-slate-400">
              Quản lý thư mục CODEX_HOME hoặc tài khoản nhập tay
            </p>
          </div>
          <button
            type="button"
            onClick={onAddAccount}
            className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            {STRINGS.actions.addAccount}
          </button>
        </div>

        {statuses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
            Chưa có tài khoản nào. Nhấn <strong>{STRINGS.actions.addAccount}</strong> để thêm.
          </div>
        ) : (
          <div className="space-y-2.5">
            {statuses.map(({ account }) => (
              <div
                key={account.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/55 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: account.color }}
                    />
                    <span className="truncate text-sm font-medium text-white">
                      {account.label}
                    </span>
                    <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 uppercase">
                      {account.provider}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono-tabular text-[11px] text-slate-400">
                    {account.path ?? "Nhập thủ công (manual)"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onEditAccount(account)}
                  className="rounded-xl border border-slate-700 p-2 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-200/90">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            Ứng dụng hoạt động 100% offline, chỉ đọc file <code className="text-emerald-300">sessions/*.jsonl</code> và không bao giờ mở <code className="text-emerald-300">auth.json</code> hay gửi dữ liệu ra ngoài.
          </span>
        </div>
      </section>

      {/* Thresholds & Preferences */}
      <section className="glass-panel rounded-3xl p-5">
        <h2 className="mb-1 text-base font-semibold text-white">
          {STRINGS.settings.thresholdsSection}
        </h2>
        <p className="mb-4 text-xs text-slate-400">
          Tùy chỉnh ngưỡng đổi màu vòng đo và cảnh báo hệ thống
        </p>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">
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
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono-tabular text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">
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
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono-tabular text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">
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
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono-tabular text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">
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
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono-tabular text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">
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
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono-tabular text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">
                {STRINGS.settings.themeAccent}
              </label>
              <select
                value={draft.accentTheme}
                onChange={(e) =>
                  setDraft({ ...draft, accentTheme: e.target.value as AccentTheme })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              >
                <option value="cyan">Neon Cyan</option>
                <option value="violet">Cyber Violet</option>
                <option value="emerald">Matrix Emerald</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={draft.notifyOnReset}
              onChange={(e) =>
                setDraft({ ...draft, notifyOnReset: e.target.checked })
              }
              className="h-4 w-4 accent-cyan-400"
            />
            {STRINGS.settings.notifyOnReset}
          </label>

          <div className="flex items-center justify-between pt-2">
            {savedBanner ? (
              <span className="flex items-center gap-1 text-xs text-emerald-300">
                <Check className="h-4 w-4" />
                {STRINGS.settings.saveSuccess}
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-cyan-400 to-violet-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:brightness-110 disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : STRINGS.actions.save}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
