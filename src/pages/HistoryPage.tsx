import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import { STRINGS } from "../lib/i18n";
import type { AccountStatus, SnapshotRecord } from "../lib/types";

interface HistoryPageProps {
  statuses: AccountStatus[];
  selectedAccountId: string | null;
  onSelectAccount: (id: string) => void;
}

interface ChartPoint {
  timeLabel: string;
  capturedAt: string;
  used5h: number | null;
  usedWeekly: number | null;
}

export function HistoryPage({
  statuses,
  selectedAccountId,
  onSelectAccount,
}: HistoryPageProps) {
  const activeId =
    selectedAccountId && statuses.some((s) => s.account.id === selectedAccountId)
      ? selectedAccountId
      : (statuses[0]?.account.id ?? null);

  const [records, setRecords] = useState<SnapshotRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeId) {
      setRecords([]);
      return;
    }
    setLoading(true);
    void api
      .getHistory(activeId, undefined, 300)
      .then((res) => setRecords(res))
      .finally(() => setLoading(false));
  }, [activeId]);

  const chartData = useMemo<ChartPoint[]>(() => {
    const byTime = new Map<string, ChartPoint>();
    for (const r of records) {
      const d = new Date(r.capturedAt);
      const timeLabel = Number.isNaN(d.getTime())
        ? r.capturedAt
        : d.toLocaleString("vi-VN", {
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          });

      const existing = byTime.get(r.capturedAt) ?? {
        timeLabel,
        capturedAt: r.capturedAt,
        used5h: null,
        usedWeekly: null,
      };
      if (r.window === "5h") existing.used5h = r.usedPercent;
      if (r.window === "weekly") existing.usedWeekly = r.usedPercent;
      byTime.set(r.capturedAt, existing);
    }
    return Array.from(byTime.values());
  }, [records]);

  return (
    <div className="space-y-5">
      <div className="soft-card flex flex-col justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{STRINGS.history.title}</h2>
          <p className="text-xs text-slate-500">{STRINGS.history.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="text-xs font-medium text-slate-500">
            {STRINGS.history.selectAccount}:
          </label>
          <select
            value={activeId ?? ""}
            onChange={(e) => onSelectAccount(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 focus:border-indigo-400 focus:outline-none"
          >
            {statuses.length === 0 && <option value="">Chưa có tài khoản</option>}
            {statuses.map((s) => (
              <option key={s.account.id} value={s.account.id}>
                {s.account.label} ({s.account.provider})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="soft-card rounded-3xl p-5">
        {loading ? (
          <div className="flex h-80 items-center justify-center text-sm text-slate-500">
            Đang tải dữ liệu lịch sử...
          </div>
        ) : chartData.length === 0 ? (
          <div className="flex h-80 items-center justify-center text-sm text-slate-500">
            {STRINGS.history.noData}
          </div>
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                <defs>
                  <linearGradient id="grad5h" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradWeekly" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#64748b"
                  fontSize={12}
                  tickMargin={8}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#64748b"
                  fontSize={12}
                  unit="%"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(255, 255, 255, 0.96)",
                    borderColor: "rgba(199, 210, 254, 0.9)",
                    borderRadius: "14px",
                    fontSize: "12px",
                    color: "#0f172a",
                    boxShadow: "0 10px 25px -10px rgba(99, 102, 241, 0.25)",
                  }}
                />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="used5h"
                  name="Cửa sổ 5h (%)"
                  stroke="#0EA5E9"
                  strokeWidth={2.5}
                  fill="url(#grad5h)"
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="usedWeekly"
                  name="Cửa sổ Tuần (%)"
                  stroke="#8B5CF6"
                  strokeWidth={2.5}
                  fill="url(#gradWeekly)"
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
