import { useEffect, useState, type FormEvent } from "react";
import { FolderOpen, Trash2, X } from "lucide-react";
import { api } from "../lib/api";
import { STRINGS } from "../lib/i18n";
import type {
  Account,
  AccountInput,
  ProviderType,
  SourceType,
} from "../lib/types";

interface AccountModalProps {
  open: boolean;
  editing: Account | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const COLOR_PRESETS = [
  "#22d3ee",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
  "#f43f5e",
  "#38bdf8",
];

export function AccountModal({
  open,
  editing,
  onClose,
  onSaved,
}: AccountModalProps) {
  const [label, setLabel] = useState("");
  const [provider, setProvider] = useState<ProviderType>("codex");
  const [source, setSource] = useState<SourceType>("codex_home");
  const [path, setPath] = useState("");
  const [color, setColor] = useState(COLOR_PRESETS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setLabel(editing.label);
      setProvider(editing.provider);
      setSource(editing.source);
      setPath(editing.path ?? "");
      setColor(editing.color);
    } else {
      setLabel("");
      setProvider("codex");
      setSource("codex_home");
      setPath("C:\\Users\\hoang\\.codex");
      setColor(COLOR_PRESETS[0]);
    }
    setError(null);
  }, [open, editing]);

  if (!open) return null;

  const handleProviderChange = (next: ProviderType) => {
    setProvider(next);
    if (next === "antigravity") {
      setSource("manual");
      setPath("");
    } else {
      setSource("codex_home");
      if (!path) setPath("C:\\Users\\hoang\\.codex");
    }
  };

  const handlePickFolder = async () => {
    const picked = await api.pickCodexFolder();
    if (picked) {
      setPath(picked);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      setError("Vui lòng nhập tên gợi nhớ cho tài khoản.");
      return;
    }
    if (source === "codex_home" && !path.trim()) {
      setError("Vui lòng chọn hoặc nhập đường dẫn thư mục CODEX_HOME.");
      return;
    }

    setSubmitting(true);
    setError(null);
    const payload: AccountInput = {
      label: label.trim(),
      provider,
      source,
      path: source === "codex_home" ? path.trim() : null,
      color,
    };

    try {
      if (editing) {
        await api.updateAccount(editing.id, payload);
      } else {
        await api.addAccount(payload);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    setSubmitting(true);
    try {
      await api.deleteAccount(editing.id);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm">
      <div className="soft-card w-full max-w-lg rounded-3xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {editing ? "Chỉnh sửa tài khoản" : STRINGS.actions.addAccount}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Tên gợi nhớ
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ví dụ: Codex Chính / Codex Acc 2 / Antigravity"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Nền tảng
              </label>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value as ProviderType)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              >
                <option value="codex">Codex</option>
                <option value="antigravity">Antigravity</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Nguồn dữ liệu
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as SourceType)}
                disabled={provider === "antigravity"}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none disabled:opacity-60"
              >
                <option value="codex_home">Thư mục CODEX_HOME (chỉ đọc)</option>
                <option value="manual">Nhập tay (manual)</option>
              </select>
            </div>
          </div>

          {source === "codex_home" && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Thư mục CODEX_HOME (chứa thư mục con <code className="text-indigo-600">sessions</code>)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  placeholder="C:\Users\hoang\.codex"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono-tabular text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handlePickFolder}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600"
                >
                  <FolderOpen className="h-4 w-4" />
                  {STRINGS.actions.pickFolder}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                App chỉ đọc file trong <code className="font-semibold text-slate-700">sessions/</code>, tuyệt đối không đụng <code className="font-semibold text-slate-700">auth.json</code>.
              </p>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Màu nhận diện thẻ
            </label>
            <div className="flex items-center gap-2.5">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full border-2 transition ${
                    color === c ? "scale-110 border-slate-900 shadow-sm" : "border-transparent opacity-75 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            {editing ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting}
                className="flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {STRINGS.actions.delete}
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                {STRINGS.actions.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-gradient-to-r from-[#60A5FA] via-[#818CF8] to-[#A78BFA] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-105 disabled:opacity-50"
              >
                {submitting ? "Đang lưu..." : STRINGS.actions.save}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
