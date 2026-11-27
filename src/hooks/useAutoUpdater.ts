import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useRef, useState } from "react";

export type UpdaterStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "error";

const AUTO_CHECK_KEY = "quota_pulse_auto_check_updates";

export interface AutoUpdaterState {
  status: UpdaterStatus;
  availableUpdate: Update | null;
  progressPercent: number;
  errorMessage: string | null;
  autoCheckUpdates: boolean;
  setAutoCheckUpdates: (enabled: boolean) => void;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  installUpdate: () => Promise<void>;
}

export function useAutoUpdater(): AutoUpdaterState {
  const [status, setStatus] = useState<UpdaterStatus>("idle");
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [progressPercent, setProgressPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [autoCheckUpdates, setAutoCheckUpdatesState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTO_CHECK_KEY) !== "false";
    } catch {
      return true;
    }
  });

  const didAutoCheckRef = useRef(false);

  const setAutoCheckUpdates = useCallback((enabled: boolean) => {
    setAutoCheckUpdatesState(enabled);
    try {
      localStorage.setItem(AUTO_CHECK_KEY, enabled ? "true" : "false");
    } catch {
      // ignore storage errors
    }
  }, []);

  const checkForUpdates = useCallback(async (silent = false) => {
    if (!silent) {
      setStatus("checking");
      setErrorMessage(null);
    }

    try {
      const update = await check();
      if (update) {
        setAvailableUpdate(update);
        setStatus("available");
      } else {
        setAvailableUpdate(null);
        if (!silent) {
          setStatus("up-to-date");
        }
      }
    } catch (err) {
      if (!silent) {
        setStatus("error");
        setErrorMessage(err instanceof Error ? err.message : String(err));
      }
    }
  }, []);

  const installUpdate = useCallback(async () => {
    if (!availableUpdate) return;
    setStatus("downloading");
    setProgressPercent(0);
    setErrorMessage(null);

    let totalBytes = 0;
    let downloadedBytes = 0;

    try {
      await availableUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          totalBytes = event.data.contentLength ?? 0;
          downloadedBytes = 0;
        } else if (event.event === "Progress") {
          downloadedBytes += event.data.chunkLength;
          if (totalBytes > 0) {
            setProgressPercent(
              Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)),
            );
          }
        } else if (event.event === "Finished") {
          setProgressPercent(100);
        }
      });
      await relaunch();
    } catch (err) {
      setStatus("error");
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  }, [availableUpdate]);

  useEffect(() => {
    if (didAutoCheckRef.current) return;
    didAutoCheckRef.current = true;
    if (autoCheckUpdates) {
      void checkForUpdates(true);
    }
  }, [autoCheckUpdates, checkForUpdates]);

  return {
    status,
    availableUpdate,
    progressPercent,
    errorMessage,
    autoCheckUpdates,
    setAutoCheckUpdates,
    checkForUpdates,
    installUpdate,
  };
}
