import { motion } from "framer-motion";
import { ArrowRight, Clock, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import {
  formatCountdown,
  formatDisplayPercent,
  getEffectiveWindow,
  getStatusTier,
  type AccountStatus,
  type AppSettings,
  type DisplayMode,
  type SnapshotRecord,
} from "../lib/types";

interface DashboardSidePanelProps {
  statuses: AccountStatus[];
  settings: AppSettings;
  displayMode: DisplayMode;
  nowUnix: number;
  onViewHistory: (accountId: string) => void;
}

interface MiniChartPoint {
  timeLabel: string;
  used5h: number | null;
  usedWeekly: number | null;
}

const TIER_BADGE = {
  safe: {
    label: "An toàn",
    pill: "border-emerald-200 bg-emerald-50 text-emerald-700",
    bar: "from-sky-400 to-emerald-400",
  },
  amber: {
    label: "Cảnh báo",
    pill: "border-amber-200 bg-amber-50 text-amber-700",
    bar: "from-amber-400 to-orange-400",
  },
  red: {
    label: "Cao",
    pill: "border-rose-200 bg-rose-50 text-rose-700",
    bar: "from-rose-400 to-red-500",
  },
} as const;

export function DashboardSidePanel({
  statuses,
  settings,
  displayMode,
  nowUnix,
  onViewHistory,
}: DashboardSidePanelProps) {
  const primaryAccount = statuses[0]?.account ?? null;
  const primaryAccountId = primaryAccount?.id ?? null;

  const [records, setRecords] = useState<SnapshotRecord[]>([]);

  useEffect(() => {
    if (!primaryAccountId) {
      setRecords([]);
      return;
    }
    let cancelled = false;
    void api.getHistory(primaryAccountId, undefined, 60).then((res) => {
      if (!cancelled) setRecords(res);
    });
    return () => {
      cancelled = true;
    };
  }, [primaryAccountId, statuses]);

  const chartData = useMemo<MiniChartPoint[]>(() => {
    const byTime = new Map<string, MiniChartPoint>();
    for (const r of records) {
      const d = new Date(r.capturedAt);
      const timeLabel = Number.isNaN(d.getTime())
        ? r.capturedAt
        : d.toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
          });

      const existing = byTime.get(r.capturedAt) ?? {
        timeLabel,
        used5h: null,
        usedWeekly: null,
      };
      if (r.window === "5h") existing.used5h = r.usedPercent;
      if (r.window === "weekly") existing.usedWeekly = r.usedPercent;
      byTime.set(r.capturedAt, existing);
    }
    return Array.from(byTime.values());
  }, [records]);

  const upcomingResets = useMemo(() => {
    const rows = statuses.flatMap((st) => {
      const w5 = getEffectiveWindow(st.window5h, nowUnix);
      const ww = getEffectiveWindow(st.windowWeekly, nowUnix);
      const items = [];
      if (w5.hasData) {
        items.push({
          key: `${st.account.id}-5h`,
          accountLabel: st.account.label,
          windowLabel: "5h",
          windowState: w5,
        });
      }
      if (ww.hasData) {
        items.push({
          key: `${st.account.id}-weekly`,
          accountLabel: st.account.label,
          windowLabel: "Tuần",
          windowState: ww,
        });
      }
      return items;
    });

    rows.sort((a, b) => {
      if (a.windowState.isEstimatedReset !== b.windowState.isEstimatedReset) {
        return a.windowState.isEstimatedReset ? 1 : -1;
      }
      return a.windowState.remainingSeconds - b.windowState.remainingSeconds;
    });

    return rows.slice(0, 6);
  }, [statuses, nowUnix]);

  return (
    <div className="flex flex-col gap-5">
      {/* Card 1: Quick Usage Chart */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="soft-card rounded-3xl p-5"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="rounded-2xl bg-indigo-100 p-2.5 text-indigo-600">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Biểu đồ xu hướng gần đây
              </h3>
              <p className="text-xs text-slate-500">
                {primaryAccount ? primaryAccount.label : "Chưa có tài khoản"}
              </p>
            </div>
          </div>

          {primaryAccount && (
            <button
              type="button"
              onClick={() => onViewHistory(primaryAccount.id)}
              className="flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-100"
            >
              Chi tiết
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {chartData.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-xs text-slate-500">
            Chưa có điểm dữ liệu lịch sử. Biểu đồ sẽ tự cập nhật khi có snapshot mới.
          </div>
        ) : (
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="miniGrad5h" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="miniGradWeekly" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                <XAxis dataKey="timeLabel" stroke="#64748b" fontSize={11} tickMargin={6} />
                <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} unit="%" />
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
                <Area
                  type="monotone"
                  dataKey="used5h"
                  name="5h (%)"
                  stroke="#0EA5E9"
                  strokeWidth={2}
                  fill="url(#miniGrad5h)"
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="usedWeekly"
                  name="Tuần (%)"
                  stroke="#8B5CF6"
                  strokeWidth={2}
                  fill="url(#miniGradWeekly)"
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </motion.section>

      {/* Card 2: Upcoming Resets & Quota Health */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.05 }}
        className="soft-card rounded-3xl p-5"
      >
        <div className="mb-4 flex items-center gap-2.5">
          <div className="rounded-2xl bg-sky-100 p-2.5 text-sky-600">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Lịch Reset & Sức khỏe Quota
            </h3>
            <p className="text-xs text-slate-500">
              Sắp xếp theo cửa sổ sắp reset gần nhất
            </p>
          </div>
        </div>

        {upcomingResets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            Chưa có cửa sổ quota nào đang hoạt động.
          </div>
        ) : (
          <div className="space-y-3">
            {upcomingResets.map((item) => {
              const usedPct = Math.min(100, Math.max(0, item.windowState.usedPercent));
              const shownPct = formatDisplayPercent(usedPct, displayMode);
              const tier = getStatusTier(usedPct, settings);
              const badge = TIER_BADGE[tier];

              return (
                <div
                  key={item.key}
                  className="rounded-2xl border border-slate-200/75 bg-[#F8FAFF] p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-xs font-bold text-slate-800">
                        {item.accountLabel}
                      </span>
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                        {item.windowLabel}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.pill}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${shownPct}%` }}
                      transition={{ duration: 0.55, ease: "easeOut" }}
                      className={`relative h-full overflow-hidden rounded-full bg-gradient-to-r ${badge.bar}`}
                    >
                      <span className="animate-bar-stripes absolute inset-0 rounded-full opacity-50" />
                      <span className="animate-bar-shimmer pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                    </motion.div>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="font-mono-tabular font-semibold text-slate-700">
                      {displayMode === "remaining" ? "Còn lại" : "Đã dùng"}{" "}
                      {shownPct.toFixed(shownPct % 1 === 0 ? 0 : 1)}%
                    </span>
                    <span className="font-mono-tabular font-semibold text-indigo-600">
                      {item.windowState.isEstimatedReset
                        ? "Đã reset (ước tính)"
                        : `Reset sau ${formatCountdown(item.windowState.remainingSeconds)}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>
    </div>
  );
}
