export type ProviderType = "codex" | "antigravity";
export type SourceType = "codex_home" | "manual";
export type WindowType = "5h" | "weekly";
export type AccentTheme = "cyan" | "violet" | "emerald";
export type DisplayMode = "remaining" | "used";
export type ColorMode = "light" | "dark";

export function formatDisplayPercent(usedPercent: number, mode: DisplayMode): number {
  const clamped = Math.min(100, Math.max(0, usedPercent));
  return mode === "remaining" ? Math.max(0, 100 - clamped) : clamped;
}

export interface Account {
  id: string;
  label: string;
  provider: ProviderType;
  source: SourceType;
  path: string | null;
  color: string;
  createdAt: string;
  weeklyAnchor?: number | null;
  planType?: string | null;
  lastSeenAt?: string | null;
  autoLabel?: boolean;
  codexAccountId?: string | null;
}

export interface SnapshotRecord {
  id: number;
  accountId: string;
  capturedAt: string;
  window: WindowType;
  usedPercent: number;
  resetsAt: number;
  planType: string | null;
  sourceFile: string | null;
}

export interface AccountStatus {
  account: Account;
  window5h: SnapshotRecord | null;
  windowWeekly: SnapshotRecord | null;
  lastUpdated: string | null;
}

export interface AppSettings {
  warnAmberThreshold: number;
  warnRedThreshold: number;
  notifyThreshold1: number;
  notifyThreshold2: number;
  notifyOnReset: boolean;
  accentTheme: AccentTheme;
  pollIntervalSecs: number;
  syncFolderPath?: string | null;
}

export interface SyncResult {
  importedSnapshots: number;
  importedAccounts: number;
  peerFilesRead: number;
  exported: boolean;
}

export interface AccountInput {
  label: string;
  provider: ProviderType;
  source: SourceType;
  path: string | null;
  color: string;
}

export interface ManualSnapshotInput {
  accountId: string;
  used5h: number | null;
  resetsAt5h: number | null;
  usedWeekly: number | null;
  resetsAtWeekly: number | null;
  planType: string | null;
}

export interface EffectiveWindowState {
  hasData: boolean;
  usedPercent: number;
  isEstimatedReset: boolean;
  resetsAt: number | null;
  remainingSeconds: number;
  planType: string | null;
}

export function getEffectiveWindow(
  snapshot: SnapshotRecord | null,
  nowUnix: number,
): EffectiveWindowState {
  if (!snapshot) {
    return {
      hasData: false,
      usedPercent: 0,
      isEstimatedReset: false,
      resetsAt: null,
      remainingSeconds: 0,
      planType: null,
    };
  }

  const isReset = nowUnix >= snapshot.resetsAt;
  return {
    hasData: true,
    usedPercent: isReset ? 0 : snapshot.usedPercent,
    isEstimatedReset: isReset,
    resetsAt: snapshot.resetsAt,
    remainingSeconds: Math.max(0, snapshot.resetsAt - nowUnix),
    planType: snapshot.planType,
  };
}

export function formatCountdown(totalSeconds: number): string {
  if (totalSeconds <= 0) return "00:00:00";
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  const pad = (n: number) => n.toString().padStart(2, "0");

  if (days > 0) {
    return `${days}d ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function formatStaleAge(isoTime: string | null, nowUnix: number): {
  label: string;
  isStale: boolean;
} {
  if (!isoTime) {
    return { label: "Chưa có dữ liệu", isStale: true };
  }
  const ts = Math.floor(Date.parse(isoTime) / 1000);
  if (Number.isNaN(ts)) {
    return { label: "Không rõ thời gian", isStale: true };
  }
  const diff = Math.max(0, nowUnix - ts);
  if (diff < 60) {
    return { label: `Cập nhật ${diff} giây trước`, isStale: false };
  }
  const mins = Math.floor(diff / 60);
  if (mins < 60) {
    return { label: `Cập nhật ${mins} phút trước`, isStale: mins >= 30 };
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return { label: `Cập nhật ${hours} giờ trước`, isStale: true };
  }
  const days = Math.floor(hours / 24);
  return { label: `Cập nhật ${days} ngày trước`, isStale: true };
}

export interface BestAccountChoice {
  status: AccountStatus;
  weeklyUsed: number;
  fiveHourUsed: number;
}

/**
 * Picks the best non-exhausted account: lowest weekly usage first,
 * breaking ties by lowest 5h usage.
 */
export function pickBestAccount(
  statuses: AccountStatus[],
  nowUnix: number,
): BestAccountChoice | null {
  const candidates = statuses
    .map((status) => {
      const w5 = getEffectiveWindow(status.window5h, nowUnix);
      const ww = getEffectiveWindow(status.windowWeekly, nowUnix);
      if (!w5.hasData && !ww.hasData) return null;

      const fiveHourUsed = w5.hasData ? w5.usedPercent : 0;
      const weeklyUsed = ww.hasData ? ww.usedPercent : 0;
      const isExhausted = fiveHourUsed >= 99.5 || weeklyUsed >= 99.5;
      if (isExhausted) return null;

      return { status, weeklyUsed, fiveHourUsed };
    })
    .filter((item): item is BestAccountChoice => item !== null);

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (Math.abs(a.weeklyUsed - b.weeklyUsed) > 0.01) {
      return a.weeklyUsed - b.weeklyUsed;
    }
    return a.fiveHourUsed - b.fiveHourUsed;
  });

  return candidates[0];
}

export function getStatusTier(
  percent: number,
  settings: AppSettings,
): "safe" | "amber" | "red" {
  if (percent >= settings.warnRedThreshold) return "red";
  if (percent >= settings.warnAmberThreshold) return "amber";
  return "safe";
}
