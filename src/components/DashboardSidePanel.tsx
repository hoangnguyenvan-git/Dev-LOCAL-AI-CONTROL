import { motion } from "framer-motion";
import { ArrowRight, CalendarDays, Clock, Timer, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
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
  type ColorMode,
  type DisplayMode,
  type EffectiveWindowState,
  type SnapshotRecord,
} from "../lib/types";

interface DashboardSidePanelProps {
  statuses: AccountStatus[];
  settings: AppSettings;
  displayMode: DisplayMode;
  colorMode: ColorMode;
  focusedAccountId: string | null;
  onSelectChartAccount: (accountId: string) => void;
  nowUnix: number;
  onViewHistory: (accountId: string) => void;
}

interface MiniChartPoint {
  timeLabel: string;
  val5h: number | null;
  valWeekly: number | null;
}

interface ResetRowItem {
  key: string;
  accountLabel: string;
  accountColor: string;
  windowState: EffectiveWindowState;
}

const TIER_BADGE = {
  safe: {
    label: "An toàn",
    pill: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
    bar: "from-sky-400 to-emerald-400",
  },
  amber: {
    label: "Cảnh báo",
    pill: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
    bar: "from-amber-400 to-orange-400",
  },
  red: {
    label: "Cao",
    pill: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300",
    bar: "from-rose-400 to-red-500",
  },
} as const;

export function DashboardSidePanel({
  statuses,
  settings,
  displayMode,
  colorMode,
  focusedAccountId,
  onSelectChartAccount,
  nowUnix,
  onViewHistory,
}: DashboardSidePanelProps) {
  const activeStatus =
    statuses.find((s) => s.account.id === focusedAccountId) ?? statuses[0] ?? null;
  const activeAccount = activeStatus?.account ?? null;
  const activeAccountId = activeAccount?.id ?? null;

  const [records, setRecords] = useState<SnapshotRecord[]>([]);

  useEffect(() => {
    if (!activeAccountId) {
      setRecords([]);
      return;
    }
    let cancelled = false;
    void api.getHistory(activeAccountId, undefined, 60).then((res) => {
      if (!cancelled) setRecords(res);
    });
    return () => {
      cancelled = true;
    };
  }, [activeAccountId, statuses]);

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
        val5h: null,
        valWeekly: null,
      };
      const val = Number(formatDisplayPercent(r.usedPercent, displayMode).toFixed(1));
      if (r.window === "5h") existing.val5h = val;
      if (r.window === "weekly") existing.valWeekly = val;
      byTime.set(r.capturedAt, existing);
    }
    return Array.from(byTime.values());
  }, [records, displayMode]);

  const { resets5h, resetsWeekly } = useMemo(() => {
    const list5h: ResetRowItem[] = [];
    const listWeekly: ResetRowItem[] = [];

    for (const st of statuses) {
      const w5 = getEffectiveWindow(st.window5h, nowUnix);
      if (w5.hasData) {
        list5h.push({
          key: `${st.account.id}-5h`,
          accountLabel: st.account.label,
          accountColor: st.account.color,
          windowState: w5,
        });
      }
      const ww = getEffectiveWindow(st.windowWeekly, nowUnix);
      if (ww.hasData) {
        listWeekly.push({
          key: `${st.account.id}-weekly`,
          accountLabel: st.account.label,
          accountColor: st.account.color,
          windowState: ww,
        });
      }
    }

    const sortByReset = (a: ResetRowItem, b: ResetRowItem) => {
      if (a.windowState.isEstimatedReset !== b.windowState.isEstimatedReset) {
        return a.windowState.isEstimatedReset ? 1 : -1;
      }
      return a.windowState.remainingSeconds - b.windowState.remainingSeconds;
    };

    list5h.sort(sortByReset);
    listWeekly.sort(sortByReset);

    return { resets5h: list5h, resetsWeekly: listWeekly };
  }, [statuses, nowUnix]);

  const warnThresholdLine = formatDisplayPercent(settings.warnRedThreshold, displayMode);
  const axisStroke = colorMode === "dark" ? "#94a3b8" : "#64748b";
  const gridStroke =
    colorMode === "dark" ? "rgba(148, 163, 184, 0.16)" : "rgba(148, 163, 184, 0.24)";

  const renderResetItem = (item: ResetRowItem) => {
    const usedPct = Math.min(100, Math.max(0, item.windowState.usedPercent));
    const shownPct = formatDisplayPercent(usedPct, displayMode);
    const tier = getStatusTier(usedPct, settings);
    const badge = TIER_BADGE[tier];

    return (
      <div
        key={item.key}
        className="rounded-2xl border border-slate-200/75 bg-[#F8FAFF] p-3 transition-colors dark:border-slate-700/65 dark:bg-slate-800/55"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.accountColor }}
            />
            <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
              {item.accountLabel}
            </span>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.pill}`}
          >
            {badge.label}
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700/80">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${shownPct}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className={`relative h-full overflow-hidden rounded-full bg-gradient-to-r ${badge.bar}`}
          >
            <span className="animate-bar-stripes absolute inset-0 rounded-full opacity-50" />
            <span className="animate-bar-shimmer pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
          </motion.div>
        </div>

        <div className="mt-1.5 flex items-center justify-between text-xs">
          <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
            {displayMode === "remaining" ? "Còn lại" : "Đã dùng"}{" "}
            {shownPct.toFixed(shownPct % 1 === 0 ? 0 : 1)}%
          </span>
          <span className="font-mono-tabular font-semibold text-indigo-600 dark:text-indigo-300">
            {item.windowState.isEstimatedReset
              ? "Đã reset (ước tính)"
              : `Reset sau ${formatCountdown(item.windowState.remainingSeconds)}`}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Card 1: Quick Usage Chart */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="soft-card rounded-3xl p-5"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="rounded-2xl bg-indigo-100 p-2.5 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Xu hướng ({displayMode === "remaining" ? "% Còn lại" : "% Đã dùng"})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeAccount ? activeAccount.label : "Chưa có tài khoản"}
              </p>
            </div>
          </div>

          {activeAccount && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => onViewHistory(activeAccount.id)}
              className="flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-200 dark:hover:bg-indigo-500/30"
            >
              Chi tiết
              <ArrowRight className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </div>

        {/* Quick account switcher pills */}
        {statuses.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {statuses.map((st) => {
              const selected = st.account.id === activeAccountId;
              return (
                <button
                  key={st.account.id}
                  type="button"
                  onClick={() => onSelectChartAccount(st.account.id)}
                  className={`relative flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    selected
                      ? "text-indigo-700 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="sideChartAccountPill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full border border-indigo-200 bg-indigo-50 dark:border-indigo-400/40 dark:bg-indigo-500/25"
                    />
                  )}
                  <span
                    className="relative z-10 h-2 w-2 rounded-full"
                    style={{ backgroundColor: st.account.color }}
                  />
                  <span className="relative z-10 max-w-[110px] truncate">
                    {st.account.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {chartData.length === 0 ? (
          <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400">
            Chưa có điểm dữ liệu lịch sử. Biểu đồ sẽ tự cập nhật khi có snapshot mới.
          </div>
        ) : (
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="miniGrad5h" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="miniGradWeekly" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="timeLabel" stroke={axisStroke} fontSize={11} tickMargin={6} />
                <YAxis domain={[0, 100]} stroke={axisStroke} fontSize={11} unit="%" />
                <ReferenceLine
                  y={warnThresholdLine}
                  stroke="#F43F5E"
                  strokeDasharray="4 4"
                  strokeOpacity={0.65}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(15, 23, 42, 0.94)",
                    borderColor: "rgba(129, 140, 248, 0.45)",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "#f8fafc",
                    boxShadow: "0 10px 25px -10px rgba(15, 23, 42, 0.45)",
                  }}
                  labelStyle={{ color: "#e2e8f0", fontWeight: 600 }}
                />
                <Area
                  type="monotone"
                  dataKey="val5h"
                  name={displayMode === "remaining" ? "5h còn lại (%)" : "5h đã dùng (%)"}
                  stroke="#0EA5E9"
                  strokeWidth={2.2}
                  fill="url(#miniGrad5h)"
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="valWeekly"
                  name={displayMode === "remaining" ? "Tuần còn lại (%)" : "Tuần đã dùng (%)"}
                  stroke="#8B5CF6"
                  strokeWidth={2.2}
                  fill="url(#miniGradWeekly)"
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </motion.section>

      {/* Card 2: Split Reset Schedule (5h vs Weekly cleanly separated) */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.05 }}
        className="soft-card rounded-3xl p-5"
      >
        <div className="mb-4 flex items-center gap-2.5">
          <div className="rounded-2xl bg-sky-100 p-2.5 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Lịch Reset & Sức khỏe Quota
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tách riêng cửa sổ 5 giờ và cửa sổ Tuần, xếp theo reset gần nhất
            </p>
          </div>
        </div>

        {resets5h.length === 0 && resetsWeekly.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400">
            Chưa có cửa sổ quota nào đang hoạt động.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Section 1: 5h Window */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                  <Timer className="h-3.5 w-3.5" />
                  <span>Cửa sổ 5 giờ</span>
                </div>
                <span className="rounded-full bg-sky-100 px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                  {resets5h.length} tài khoản
                </span>
              </div>
              {resets5h.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-400 dark:border-slate-700">
                  Chưa có dữ liệu cửa sổ 5 giờ.
                </div>
              ) : (
                <div className="space-y-2">{resets5h.map(renderResetItem)}</div>
              )}
            </div>

            <div className="border-t border-slate-200/80 dark:border-slate-700/70" />

            {/* Section 2: Weekly Window */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300">
                  <CalendarDays className="h-3.5 w-3.5" />
                  <span>Cửa sổ Tuần</span>
                </div>
                <span className="rounded-full bg-violet-100 px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                  {resetsWeekly.length} tài khoản
                </span>
              </div>
              {resetsWeekly.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-400 dark:border-slate-700">
                  Chưa có dữ liệu cửa sổ Tuần.
                </div>
              ) : (
                <div className="space-y-2">{resetsWeekly.map(renderResetItem)}</div>
              )}
            </div>
          </div>
        )}
      </motion.section>
    </div>
  );
}
