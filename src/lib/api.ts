import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  Account,
  AccountInput,
  AccountStatus,
  AppSettings,
  ManualSnapshotInput,
  SnapshotRecord,
  SyncResult,
  WindowType,
} from "./types";

export const api = {
  listAccounts: () => invoke<Account[]>("list_accounts"),
  addAccount: (input: AccountInput) => invoke<Account>("add_account", { input }),
  updateAccount: (id: string, input: AccountInput) =>
    invoke<Account>("update_account", { id, input }),
  deleteAccount: (id: string) => invoke<void>("delete_account", { id }),
  getLatest: () => invoke<AccountStatus[]>("get_latest"),
  getHistory: (accountId: string, window?: WindowType, limit = 200) =>
    invoke<SnapshotRecord[]>("get_history", { accountId, window: window ?? null, limit }),
  addManualSnapshot: (input: ManualSnapshotInput) =>
    invoke<void>("add_manual_snapshot", { input }),
  getSettings: () => invoke<AppSettings>("get_settings"),
  setSettings: (settings: AppSettings) => invoke<void>("set_settings", { settings }),
  rescanAccount: (accountId: string) => invoke<number>("rescan_account", { accountId }),
  rescanAll: () => invoke<number>("rescan_all"),
  autoDiscoverCodexAccounts: () => invoke<Account[]>("auto_discover_codex_accounts"),
  syncNow: () => invoke<SyncResult>("sync_now"),
  exportSyncFile: (filePath: string) => invoke<number>("export_sync_file", { filePath }),
  importSyncFile: (filePath: string) => invoke<SyncResult>("import_sync_file", { filePath }),
  pickCodexFolder: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Chọn thư mục CODEX_HOME (chứa thư mục con sessions)",
    });
    return typeof selected === "string" ? selected : null;
  },
  pickSyncFolder: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Chọn thư mục đồng bộ chung (OneDrive / Google Drive / Syncthing)",
    });
    return typeof selected === "string" ? selected : null;
  },
  pickExportFile: async (): Promise<string | null> => {
    const selected = await save({
      title: "Xuất snapshot Quota Pulse (.json)",
      defaultPath: "quota-pulse-snapshot.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    return typeof selected === "string" ? selected : null;
  },
  pickImportFile: async (): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: "Chọn file snapshot Quota Pulse (.json)",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    return typeof selected === "string" ? selected : null;
  },
  onSnapshotsUpdated: (handler: () => void): Promise<UnlistenFn> =>
    listen("snapshots-updated", () => handler()),
  onAccountsAutoAdded: (handler: (labels: string[]) => void): Promise<UnlistenFn> =>
    listen<string[]>("accounts-auto-added", (e) => handler(e.payload ?? [])),
};
