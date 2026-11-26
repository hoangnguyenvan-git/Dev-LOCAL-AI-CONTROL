import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { api } from "../lib/api";
import { STRINGS } from "../lib/i18n";
import type { Account } from "../lib/types";

interface ManualEntryModalProps {
  account: Account | null;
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
  onClose,
  onSaved,
}: ManualEntryModalProps) {
  const [used5h, setUsed5h] = useState("0");
  const [reset5hStr, setReset5hStr] = useState("");
  const [usedWeekly, setUsedWeekly] = useState("0");
  const [resetWeeklyStr, setResetWeeklyStr] = useState("");
  const [planType, setPlanType] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    const now = Math.floor(Date.now() / 1000);
    setUsed5h("0");
    setReset5hStr(toLocalDateTimeInput(now + 5 * 3600));
    setUsedWeekly("0");
    setResetWeeklyStr(toLocalDateTimeInput(now + 7 * 86400));
    setPlanType("");
    setError(null);
  }, [account]);

  if (!account) return null;

  const parseLocalInputToUnix = (val: string): number | null => {
    if (!val) return null;
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const u5 = Number(used5h);
    const uw = Number(usedWeekly);
    const r5 = parseLocalInputToUnix(reset5hStr);
    const rw = parseLocalInputToUnix(resetWeeklyStr);

    if (Number.isNaN(u5) || Number.isNaN(uw) || !r5 || !rw) {
      setError("Vui lòng nhập đầy đủ phần trăm (0–100) và thời điểm reset hợp lệ.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await api.addManualSnapshot({
        accountId: account.id,
        used5h: Math.min(100, Math.max(0, u5)),
        resetsAt5h: r5,
        usedWeekly: Math.min(100, Math.max(0, uw)),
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm">
      <div className="soft-card w-full max-w-md rounded-3xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Nhập quota thủ công
            </h2>
            <p className="text-xs text-slate-500">
              {account.label} ·{" "}
              <span className="font-medium text-amber-600">{STRINGS.badges.manualSource}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/90 p-3.5">
            <div className="mb-2 text-xs font-bold text-indigo-600">
              {STRINGS.windows.fiveHour}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">% đã dùng</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={used5h}
                  onChange={(e) => setUsed5h(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Thời điểm reset</label>
                <input
                  type="datetime-local"
                  value={reset5hStr}
                  onChange={(e) => setReset5hStr(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-indigo-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/90 p-3.5">
            <div className="mb-2 text-xs font-bold text-violet-600">
              {STRINGS.windows.weekly}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">% đã dùng</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={usedWeekly}
                  onChange={(e) => setUsedWeekly(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-violet-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Thời điểm reset</label>
                <input
                  type="datetime-local"
                  value={resetWeeklyStr}
                  onChange={(e) => setResetWeeklyStr(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-violet-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Gói tài khoản (tùy chọn, vd: pro / plus)
            </label>
            <input
              type="text"
              value={planType}
              onChange={(e) => setPlanType(e.target.value)}
              placeholder="pro / plus / ultra"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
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
              className="rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#60A5FA] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-105 disabled:opacity-50"
            >
              {submitting ? "Đang lưu..." : "Lưu snapshot"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
