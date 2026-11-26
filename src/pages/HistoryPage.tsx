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
      <div className="glass-panel flex flex-col justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-white">{STRINGS.history.title}</h2>
          <p className="text-xs text-slate-400">{STRINGS.history.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">{STRINGS.history.selectAccount}:</label>
          <select
            value={activeId ?? ""}
            onChange={(e) => onSelectAccount(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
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

      <div className="glass-panel rounded-3xl p-5">
        {loading ? (
          <div className="flex h-80 items-center justify-center text-sm text-slate-400">
            Đang tải dữ liệu lịch sử...
          </div>
        ) : chartData.length === 0 ? (
          <div className="flex h-80 items-center justify-center text-sm text-slate-400">
            {STRINGS.history.noData}
          </div>
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                <defs>
                  <linearGradient id="grad5h" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradWeekly" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.12)" />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#94a3b8"
                  fontSize={11}
                  tickMargin={8}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#94a3b8"
                  fontSize={11}
                  unit="%"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(9, 14, 28, 0.94)",
                    borderColor: "rgba(34, 211, 238, 0.35)",
                    borderRadius: "14px",
                    fontSize: "12px",
                  }}
                />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="used5h"
                  name="Cửa sổ 5h (%)"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  fill="url(#grad5h)"
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="usedWeekly"
                  name="Cửa sổ Tuần (%)"
                  stroke="#8b5cf6"
                  strokeWidth={2}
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
