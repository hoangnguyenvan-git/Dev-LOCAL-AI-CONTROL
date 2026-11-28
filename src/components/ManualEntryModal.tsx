import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { STRINGS } from "../lib/i18n";
import {
  formatDisplayPercent,
  type Account,
  type AccountStatus,
  type DisplayMode,
} from "../lib/types";

interface ManualEntryModalProps {
  account: Account | null;
  currentStatus: AccountStatus | null;
  displayMode: DisplayMode;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

function toLocalDateTimeInput(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

export function ManualEntryModal({
  account,
  currentStatus,
  displayMode,
  onClose,
  onSaved,
}: ManualEntryModalProps) {
  const [inputMode, setInputMode] = useState<DisplayMode>(displayMode);
  const [pct5h, setPct5h] = useState("100");
  const [reset5hStr, setReset5hStr] = useState("");
  const [pctWeekly, setPctWeekly] = useState("100");
  const [resetWeeklyStr, setResetWeeklyStr] = useState("");
  const [planType, setPlanType] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    const now = Math.floor(Date.now() / 1000);
    setInputMode(displayMode);

    const w5 = currentStatus?.window5h;
    const w5Active = w5 && w5.resetsAt > now;
    const initialUsed5h = w5Active ? w5.usedPercent : 0;
    setPct5h(String(formatDisplayPercent(initialUsed5h, displayMode)));
    setReset5hStr(toLocalDateTimeInput(w5Active ? w5.resetsAt : now + 5 * 3600));

    const ww = currentStatus?.windowWeekly;
    const wwActive = ww && ww.resetsAt > now;
    const initialUsedWeekly = wwActive ? ww.usedPercent : 0;
    setPctWeekly(String(formatDisplayPercent(initialUsedWeekly, displayMode)));
    setResetWeeklyStr(toLocalDateTimeInput(wwActive ? ww.resetsAt : now + 7 * 86400));

    setPlanType(w5?.planType ?? ww?.planType ?? "");
    setError(null);
  }, [account, currentStatus, displayMode]);

  useEffect(() => {
    if (!account) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [account, onClose]);

  const handleToggleInputMode = (nextMode: DisplayMode) => {
    if (nextMode === inputMode) return;
    const n5 = Number(pct5h);
    const nw = Number(pctWeekly);
    if (!Number.isNaN(n5)) {
      setPct5h(String(Math.min(100, Math.max(0, 100 - n5))));
    }
    if (!Number.isNaN(nw)) {
      setPctWeekly(String(Math.min(100, Math.max(0, 100 - nw))));
    }
    setInputMode(nextMode);
  };

  const setQuickReset5h = (hours: number) => {
    const now = Math.floor(Date.now() / 1000);
    setReset5hStr(toLocalDateTimeInput(now + hours * 3600));
  };

  const setQuickResetWeekly = (days: number) => {
    const now = Math.floor(Date.now() / 1000);
    setResetWeeklyStr(toLocalDateTimeInput(now + days * 86400));
  };

  const parseLocalInputToUnix = (val: string): number | null => {
    if (!val) return null;
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!account) return;
    const v5 = Number(pct5h);
    const vw = Number(pctWeekly);
    const r5 = parseLocalInputToUnix(reset5hStr);
    const rw = parseLocalInputToUnix(resetWeeklyStr);

    if (
      Number.isNaN(v5) ||
      Number.isNaN(vw) ||
      v5 < 0 ||
      v5 > 100 ||
      vw < 0 ||
      vw > 100 ||
      !r5 ||
      !rw
    ) {
      setError("Vui lòng nhập phần trăm hợp lệ (0–100) và thời điểm reset.");
      return;
    }

    const used5h = inputMode === "remaining" ? 100 - v5 : v5;
    const usedWeekly = inputMode === "remaining" ? 100 - vw : vw;

    setSubmitting(true);
    setError(null);
    try {
      await api.addManualSnapshot({
        accountId: account.id,
        used5h: Math.min(100, Math.max(0, used5h)),
        resetsAt5h: r5,
        usedWeekly: Math.min(100, Math.max(0, usedWeekly)),
        resetsAtWeekly: rw,
        planType: planType.trim() ? planType.trim() : null,
      });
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
      {account && (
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
            className="soft-card w-full max-w-md rounded-3xl p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Nhập quota thủ công
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {account.label} ·{" "}
                  <span className="font-medium text-amber-600 dark:text-amber-400">
                    {STRINGS.badges.manualSource}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng hộp thoại"
                className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Input Mode Toggle */}
            <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-slate-700/70 dark:bg-slate-800/60">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nhập số theo:
              </span>
              <div className="flex items-center rounded-full bg-slate-200/80 p-0.5 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => handleToggleInputMode("remaining")}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    inputMode === "remaining"
                      ? "bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  % Còn lại
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleInputMode("used")}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    inputMode === "used"
                      ? "bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  % Đã dùng
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/90 p-3.5 dark:border-slate-700/70 dark:bg-slate-800/50">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-600 dark:text-sky-400">
                    {STRINGS.windows.fiveHour}
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 3, 5].map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setQuickReset5h(h)}
                        className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25 dark:hover:text-sky-200"
                      >
                        +{h}h
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {inputMode === "remaining" ? "% còn lại" : "% đã dùng"}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      autoFocus
                      value={pct5h}
                      onChange={(e) => setPct5h(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Thời điểm reset
                    </label>
                    <input
                      type="datetime-local"
                      value={reset5hStr}
                      onChange={(e) => setReset5hStr(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:[color-scheme:dark] dark:focus:border-indigo-400"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/90 p-3.5 dark:border-slate-700/70 dark:bg-slate-800/50">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-violet-600 dark:text-violet-400">
                    {STRINGS.windows.weekly}
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 3, 7].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setQuickResetWeekly(d)}
                        className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25 dark:hover:text-violet-200"
                      >
                        +{d}d
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {inputMode === "remaining" ? "% còn lại" : "% đã dùng"}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={pctWeekly}
                      onChange={(e) => setPctWeekly(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-violet-400 focus:ring-2 focus:ring-violet-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-violet-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Thời điểm reset
                    </label>
                    <input
                      type="datetime-local"
                      value={resetWeeklyStr}
                      onChange={(e) => setResetWeeklyStr(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-violet-400 focus:ring-2 focus:ring-violet-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:[color-scheme:dark] dark:focus:border-violet-400"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Gói tài khoản (tùy chọn, vd: pro / plus)
                </label>
                <input
                  type="text"
                  value={planType}
                  onChange={(e) => setPlanType(e.target.value)}
                  placeholder="pro / plus / ultra"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                />
              </div>

              {error && (
                <div className="select-text rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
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
                  {submitting ? "Đang lưu..." : "Lưu snapshot"}
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
