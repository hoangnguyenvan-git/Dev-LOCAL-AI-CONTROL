import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { AccountStatus, AppSettings } from "../lib/types";

const DEFAULT_SETTINGS: AppSettings = {
  warnAmberThreshold: 60,
  warnRedThreshold: 85,
  notifyThreshold1: 80,
  notifyThreshold2: 90,
  notifyOnReset: true,
  accentTheme: "cyan",
  pollIntervalSecs: 30,
  syncFolderPath: null,
};

export function useQuotaMonitor() {
  const [statuses, setStatuses] = useState<AccountStatus[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowUnix, setNowUnix] = useState(() => Math.floor(Date.now() / 1000));

  const refresh = useCallback(async () => {
    try {
      const [latest, cfg] = await Promise.all([api.getLatest(), api.getSettings()]);
      setStatuses(latest);
      setSettings(cfg);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    let unlisten: (() => void) | undefined;
    void api.onSnapshotsUpdated(() => {
      void refresh();
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, [refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowUnix(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return {
    statuses,
    settings,
    loading,
    error,
    nowUnix,
    refresh,
  };
}
