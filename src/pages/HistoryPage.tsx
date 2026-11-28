import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import { STRINGS } from "../lib/i18n";
import {
  formatDisplayPercent,
  type AccountStatus,
  type AppSettings,
  type ColorMode,
  type DisplayMode,
  type SnapshotRecord,
} from "../lib/types";

type TimeRange = "24h" | "7d" | "all";

interface HistoryPageProps {
  statuses: AccountStatus[];
  settings: AppSettings;
  displayMode: DisplayMode;
  colorMode: ColorMode;
  selectedAccountId: string | null;
  onSelectAccount: (id: string) => void;
}

interface ChartPoint {
  timeLabel: string;
  capturedAt: string;
  val5h: number | null;
  valWeekly: number | null;
}

const RANGE_OPTIONS: { id: TimeRange; label: string }[] = [
  { id: "24h", label: "24 giờ" },
  { id: "7d", label: "7 ngày" },
  { id: "all", label: "Tất cả" },
];

export function HistoryPage({
  statuses,
  settings,
  displayMode,
  colorMode,
  selectedAccountId,
  onSelectAccount,
}: HistoryPageProps) {
  const activeId =
    selectedAccountId && statuses.some((s) => s.account.id === selectedAccountId)
      ? selectedAccountId
      : (statuses[0]?.account.id ?? null);

  const [records, setRecords] = useState<SnapshotRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [range, setRange] = useState<TimeRange>("7d");

  useEffect(() => {
    if (!activeId) {
      setRecords([]);
      return;
    }
    setLoading(true);
    void api
      .getHistory(activeId, undefined, 500)
      .then((res) => setRecords(res))
      .finally(() => setLoading(false));
  }, [activeId]);

  const chartData = useMemo<ChartPoint[]>(() => {
    const nowMs = Date.now();
    const cutoffMs =
      range === "24h"
        ? nowMs - 24 * 3600 * 1000
        : range === "7d"
          ? nowMs - 7 * 86400 * 1000
          : 0;

    const byTime = new Map<string, ChartPoint>();
    for (const r of records) {
      const ts = Date.parse(r.capturedAt);
      if (cutoffMs > 0 && !Number.isNaN(ts) && ts < cutoffMs) {
        continue;
      }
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
        val5h: null,
        valWeekly: null,
      };
      const val = Number(formatDisplayPercent(r.usedPercent, displayMode).toFixed(1));
      if (r.window === "5h") existing.val5h = val;
      if (r.window === "weekly") existing.valWeekly = val;
      byTime.set(r.capturedAt, existing);
    }
    return Array.from(byTime.values());
  }, [records, range, displayMode]);

  const amberLine = formatDisplayPercent(settings.warnAmberThreshold, displayMode);
  const redLine = formatDisplayPercent(settings.warnRedThreshold, displayMode);
  const axisStroke = colorMode === "dark" ? "#94a3b8" : "#64748b";

  return (
    <div className="space-y-5">
      <div className="soft-card flex flex-col justify-between gap-4 rounded-3xl p-5 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {STRINGS.history.title} ({displayMode === "remaining" ? "% Còn lại" : "% Đã dùng"})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {STRINGS.history.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Range Filter Pills */}
          <div className="flex items-center rounded-xl bg-slate-100/90 p-1 dark:bg-slate-800/80">
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`relative rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "text-indigo-600 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="historyRangePill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs dark:bg-slate-700"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {STRINGS.history.selectAccount}:
            </label>
            <select
              value={activeId ?? ""}
              onChange={(e) => onSelectAccount(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
            >
              {statuses.length === 0 && (
                <option value="" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  Chưa có tài khoản
                </option>
              )}
              {statuses.map((s) => (
                <option
                  key={s.account.id}
                  value={s.account.id}
                  className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                >
                  {s.account.label} ({s.account.provider})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="soft-card rounded-3xl p-5">
        {loading ? (
          <div className="flex h-80 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Đang tải dữ liệu lịch sử...
          </div>
        ) : chartData.length === 0 ? (
          <div className="flex h-80 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            {STRINGS.history.noData}
          </div>
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                <defs>
                  <linearGradient id="grad5h" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradWeekly" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" />
                <XAxis
                  dataKey="timeLabel"
                  stroke={axisStroke}
                  fontSize={12}
                  tickMargin={8}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke={axisStroke}
                  fontSize={12}
                  unit="%"
                />
                <ReferenceLine
                  y={amberLine}
                  stroke="#F59E0B"
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                />
                <ReferenceLine
                  y={redLine}
                  stroke="#EF4444"
                  strokeDasharray="4 4"
                  strokeOpacity={0.75}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(15, 23, 42, 0.94)",
                    borderColor: "rgba(129, 140, 248, 0.45)",
                    borderRadius: "14px",
                    fontSize: "12px",
                    color: "#f8fafc",
                    boxShadow: "0 10px 25px -10px rgba(15, 23, 42, 0.45)",
                  }}
                  labelStyle={{ color: "#e2e8f0", fontWeight: 600 }}
                />
                <Legend
                  wrapperStyle={{
                    color: colorMode === "dark" ? "#cbd5e1" : "#475569",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="val5h"
                  name={displayMode === "remaining" ? "Cửa sổ 5h còn lại (%)" : "Cửa sổ 5h đã dùng (%)"}
                  stroke="#0EA5E9"
                  strokeWidth={2.5}
                  fill="url(#grad5h)"
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="valWeekly"
                  name={displayMode === "remaining" ? "Cửa sổ Tuần còn lại (%)" : "Cửa sổ Tuần đã dùng (%)"}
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
