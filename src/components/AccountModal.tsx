import { AnimatePresence, motion } from "framer-motion";
import { FolderOpen, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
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
  const [confirmingDelete, setConfirmingDelete] = useState(false);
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
      setPath("");
      setColor(COLOR_PRESETS[0]);
    }
    setConfirmingDelete(false);
    setError(null);
  }, [open, editing]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleProviderChange = (next: ProviderType) => {
    setProvider(next);
    if (next === "antigravity") {
      setSource("manual");
      setPath("");
    } else {
      setSource("codex_home");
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
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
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
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm dark:bg-slate-950/70"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="soft-card w-full max-w-lg rounded-3xl p-6"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editing ? "Chỉnh sửa tài khoản" : STRINGS.actions.addAccount}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng hộp thoại"
                className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tên gợi nhớ
                </label>
                <input
                  type="text"
                  autoFocus
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Ví dụ: Codex Chính / Codex Acc 2 / Antigravity"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nền tảng
                  </label>
                  <select
                    value={provider}
                    onChange={(e) => handleProviderChange(e.target.value as ProviderType)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                  >
                    <option value="codex" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      Codex
                    </option>
                    <option value="antigravity" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      Antigravity
                    </option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nguồn dữ liệu
                  </label>
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value as SourceType)}
                    disabled={provider === "antigravity"}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                  >
                    <option value="codex_home" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      Thư mục CODEX_HOME (chỉ đọc)
                    </option>
                    <option value="manual" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                      Nhập tay (manual)
                    </option>
                  </select>
                </div>
              </div>

              {source === "codex_home" && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Thư mục CODEX_HOME (chứa thư mục con{" "}
                    <code className="text-indigo-600 dark:text-indigo-400">sessions</code>)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={path}
                      onChange={(e) => setPath(e.target.value)}
                      placeholder="Ví dụ: C:\Users\<tên-máy>\.codex"
                      className="select-text flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono-tabular text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handlePickFolder}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-400 dark:hover:bg-slate-700 dark:hover:text-indigo-300"
                    >
                      <FolderOpen className="h-4 w-4" />
                      {STRINGS.actions.pickFolder}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    App chỉ đọc file trong{" "}
                    <code className="font-semibold text-slate-700 dark:text-slate-200">
                      sessions/
                    </code>
                    , tuyệt đối không đụng{" "}
                    <code className="font-semibold text-slate-700 dark:text-slate-200">
                      auth.json
                    </code>
                    .
                  </p>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Màu nhận diện thẻ
                </label>
                <div className="flex items-center gap-2.5">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Chọn màu ${c}`}
                      onClick={() => setColor(c)}
                      className={`h-7 w-7 rounded-full border-2 transition ${
                        color === c
                          ? "scale-110 border-slate-900 shadow-sm dark:border-white"
                          : "border-transparent opacity-75 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {error && (
                <div className="select-text rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {editing ? (
                  <div className="flex items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={handleDelete}
                      disabled={submitting}
                      className={`flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                        confirmingDelete
                          ? "border-rose-600 bg-rose-600 text-white hover:bg-rose-700"
                          : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25 dark:hover:text-rose-200"
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {confirmingDelete ? "Chắc chắn xóa?" : STRINGS.actions.delete}
                    </motion.button>
                    {confirmingDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        Thôi
                      </button>
                    )}
                  </div>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                  >
                    {STRINGS.actions.cancel}
                  </button>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.97 }}
                    disabled={submitting}
                    className="accent-gradient-bg rounded-full px-5 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-105 disabled:opacity-50"
                  >
                    {submitting ? "Đang lưu..." : STRINGS.actions.save}
                  </motion.button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
