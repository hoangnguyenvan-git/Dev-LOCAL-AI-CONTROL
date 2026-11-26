# Quota Pulse — Chuẩn bị & Prompt khởi tạo app theo dõi quota local

Tài liệu này tổng hợp các bước chuẩn bị môi trường, định dạng log Codex đã xác minh thực tế trên máy và prompt sẵn sàng dán để khởi tạo app **Tauri v2 + React** theo dõi quota 5h / tuần cho Codex và Antigravity.

---

## 1. Repo riêng & đặt tên

- **Nên tách thành repo riêng**, hoàn toàn độc lập với `NguyenHoang.RBM` (để không vướng quy tắc add-in Revit và giữ git history sạch).
- **Đường dẫn gợi ý:** `D:\Dev\ai-quota-monitor` (nằm ngoài OneDrive để tránh đồng bộ cloud khóa thư mục `node_modules` và Rust `target` khi build).
- **Tên app gợi ý:** **Quota Pulse** (bạn có thể đổi tùy ý).

---

## 2. Chuẩn bị môi trường (Windows)

> [!NOTE]
> Trong shell PowerShell của phiên này, `node`, `npm`, `rustc`, `cargo` và `git` **chưa có trên `PATH`** (có thể máy chưa cài hoặc chưa nạp vào `PATH` của shell hiện tại; thư mục `D:\Dev` đã có sẵn). Hãy kiểm tra lại trong một cửa sổ Terminal / PowerShell mới trước khi cài.

### Kiểm tra nhanh trong Terminal mới

```powershell
node -v; npm -v; rustc --version; cargo --version; git --version
```

### Cài đặt các công cụ còn thiếu (`winget`)

```powershell
# 1. Node.js LTS
winget install OpenJS.NodeJS.LTS

# 2. Rust toolchain (sau khi cài xong, mở lại terminal rồi chạy rustup)
winget install Rustlang.Rustup
rustup default stable-msvc

# 3. Git (nếu máy chưa có)
winget install Git.Git
```

- **Visual Studio 2022 Build Tools / Visual Studio:** đảm bảo đã cài workload **Desktop development with C++** và **Windows SDK** (nếu máy bạn đã dùng Visual Studio cho C#/WPF thì kiểm tra thêm workload C++ trong Visual Studio Installer).
- **WebView2 Runtime:** thường có sẵn trên Windows 10/11.
- **Tùy chọn thêm:** `pnpm` (`npm i -g pnpm`), extension VS Code **rust-analyzer** và **Tauri**.

### Lệnh bootstrap khung Tauri v2 (nếu tự tạo trước)

```powershell
cd D:\Dev
npm create tauri-app@latest ai-quota-monitor -- --template react-ts
cd ai-quota-monitor
npm install
npm run tauri dev
```

---

## 3. Dữ liệu Codex đã xác nhận trên máy

Kiểm tra chỉ-đọc trên máy hiện tại xác nhận:

- Thư mục log: `C:\Users\hoang\.codex\sessions\YYYY\MM\DD\rollout-*.jsonl` (đã tìm thấy **89** file `.jsonl`).
- Các dòng có `payload.type == "token_count"` chứa khối `payload.rate_limits`. Mẫu thực tế đọc từ file log ngày 2026-11-26 (`timestamp: "2026-11-26T14:45:28.496Z"`):

```json
{
  "limit_id": "codex",
  "limit_name": null,
  "primary": {
    "used_percent": 7.0,
    "window_minutes": 300,
    "resets_at": 1795722275
  },
  "secondary": {
    "used_percent": 1.0,
    "window_minutes": 10080,
    "resets_at": 1796309075
  },
  "credits": {
    "has_credits": false,
    "unlimited": false,
    "balance": "0"
  },
  "individual_limit": null,
  "spend_control_reached": null,
  "plan_type": "plus",
  "rate_limit_reached_type": null
}
```

- **Ý nghĩa các trường:**
  - `primary`: cửa sổ **5 giờ** (`window_minutes: 300`).
  - `secondary`: cửa sổ **tuần** (`window_minutes: 10080`).
  - `resets_at`: Unix timestamp tính theo **giây**.
  - Dòng JSONL gốc có trường `"timestamp"` (ISO 8601 UTC).
- **Đa tài khoản Codex:** mỗi tài khoản dùng một thư mục `CODEX_HOME` riêng (ví dụ `C:\Users\hoang\.codex-acc2`). Trong app, bạn khai báo tên gợi nhớ (label) + đường dẫn thư mục `CODEX_HOME` tương ứng cho từng tài khoản.
- **Antigravity:** chưa xác minh được nguồn file local ổn định để parse tự động -> bản v1 hỗ trợ **nhập tay nhanh** (% đã dùng + giờ reset cho từng cửa sổ) kèm nhãn `"data source: manual"`, để app vẫn đếm ngược và cảnh báo chung trên một dashboard; phần đọc tự động sẽ khảo sát bổ sung ở giai đoạn sau.

---

## 4. Prompt khởi tạo (sẵn sàng copy/paste)

Mở thư mục `D:\Dev\ai-quota-monitor` trong một phiên chat mới (Codex hoặc Antigravity) và dán nguyên khối dưới đây:

````markdown
Build v1 of **Quota Pulse**, a standalone local desktop app for monitoring AI coding-agent usage quotas (5-hour and weekly windows) across multiple Codex and Antigravity accounts.

### Tech Stack
- **Shell / Backend:** Tauri v2 (Rust) with `serde`, `serde_json`, `notify` (filesystem watcher), `rusqlite` (with `bundled` feature), `chrono`, `tauri-plugin-notification`, and Tauri v2 system tray (`tray-icon`).
- **Frontend:** React 18 + TypeScript + Vite, Tailwind CSS, Framer Motion, Recharts (or visx), and `lucide-react` icons.

### Hard Rules & Privacy / ToS Boundaries
1. **Read-only on log folders:** NEVER write to, move, or lock Codex session logs.
2. **Never read credentials:** NEVER open or parse `auth.json`, tokens, cookies, API keys, or any credential files.
3. **100% offline:** NO network requests, NO hidden/undocumented API calls.
4. **Local SQLite only:** Store all app state and historical snapshots in SQLite inside Tauri's `app_data_dir`.
5. **Resilient incremental JSONL tail-parsing:** Track per-file byte offsets so only newly appended bytes are parsed on change. Gracefully tolerate partial/malformed JSONL lines and unknown/extra JSON fields without crashing.
6. **ToS compliance:** This tool is strictly for monitoring and scheduling awareness. Do NOT include any feature that automates account switching, injects tokens, or circumvents provider rate limits.

### Confirmed Codex Log Schema
Codex writes session logs under `<CODEX_HOME>/sessions/YYYY/MM/DD/rollout-*.jsonl`.
Lines where `payload.type == "token_count"` contain `payload.rate_limits` plus a top-level ISO `"timestamp"`. Real sample line shape:
```json
{
  "timestamp": "2026-11-26T14:45:28.496Z",
  "payload": {
    "type": "token_count",
    "rate_limits": {
      "limit_id": "codex",
      "limit_name": null,
      "primary": { "used_percent": 7.0, "window_minutes": 300, "resets_at": 1795722275 },
      "secondary": { "used_percent": 1.0, "window_minutes": 10080, "resets_at": 1796309075 },
      "credits": { "has_credits": false, "unlimited": false, "balance": "0" },
      "individual_limit": null,
      "spend_control_reached": null,
      "plan_type": "plus",
      "rate_limit_reached_type": null
    }
  }
}
```
- `primary` maps to the `5h` window; `secondary` maps to the `weekly` window.
- `resets_at` is Unix epoch seconds.

### SQLite Data Model
- `accounts`: `id`, `label`, `provider` (`codex` | `antigravity`), `source` (`codex_home` | `manual`), `path` (nullable), `color`, `created_at`
- `snapshots`: `id`, `account_id`, `captured_at`, `window` (`5h` | `weekly`), `used_percent`, `resets_at`, `plan_type`, `source_file` (nullable)
- Deduplicate snapshots on `(account_id, window, captured_at)` (unique constraint / `INSERT OR IGNORE`).
- Also store parsed file offsets (e.g., `file_offsets(file_path, byte_offset, updated_at)`) so restarts don't re-parse old history unnecessarily.

### v1 Core Features
1. **Account Cards:**
   - Display two animated circular ring gauges (`5h` and `weekly`) with live countdown timers to `resets_at`.
   - Status color thresholds: `< 60%` green, `60%–85%` amber, `> 85%` red (configurable in Settings).
   - **Stale indicator:** Clearly show how old the last snapshot is (e.g., "Updated 12m ago"), since Codex logs only update when that account is actively used.
   - **Auto-reset display:** When `now >= resets_at`, display the window as reset / estimated `0%` (marked clearly as estimated until the next real log event arrives).
   - **Source badge:** Distinguish `codex_home` vs `manual` (Antigravity entries show a `"data source: manual"` badge).
2. **Best Account Recommendation Banner:**
   - Highlight the non-exhausted account with the lowest `weekly` usage first, breaking ties by lowest `5h` usage.
3. **History Chart:**
   - Per-account time-series chart (5h and weekly usage over time) backed by SQLite snapshots.
4. **Desktop Notifications & System Tray:**
   - Trigger OS notifications when an account crosses configurable warning thresholds (default 80% / 90%) and when a window resets. Avoid duplicate alerts for the same reset window.
   - System tray icon with quick mini summary tooltip/menu and show/hide window toggle.
5. **Settings & Manual Entry:**
   - Settings view: add/edit/delete accounts (with native folder picker for `CODEX_HOME`), customize warning thresholds and accent/theme options.
   - Quick manual-entry modal for Antigravity (or manual overrides): input `5h %`, `weekly %`, and reset times.

### UI & Visual Direction (Dark Futuristic)
- **Palette & Surfaces:** Deep navy/obsidian background (`#070B14`–`#0B1120`), glassmorphism cards (`backdrop-blur`, subtle `1px` translucent borders), neon cyan & violet accents with restrained glow, gradient SVG ring gauges.
- **Typography:** Monospace tabular numerals (`JetBrains Mono`) for percentages/timers and clean sans-serif (`Inter`) for UI text.
- **Motion:** Smooth Framer Motion spring transitions at 60fps; respect `prefers-reduced-motion`. Subtle lightweight animated background grid/ambient glow (no heavy GPU-hogging particle loops).
- **Language:** Vietnamese UI labels with clean i18n-ready string dictionary.

### Project Structure
- Rust (`src-tauri/src/`): `main.rs` (and `lib.rs` if using Tauri v2 layout), `codex_parser.rs`, `db.rs`, `watcher.rs`, `commands.rs`
- Frontend (`src/`): `components/`, `pages/`, `hooks/`, `lib/`
- Include Rust unit tests in `codex_parser.rs` covering:
  1. Parsing the exact real sample `token_count` JSONL line above into `5h` and `weekly` snapshots.
  2. Gracefully skipping/handling malformed JSONL lines and lines without `rate_limits`.

### Acceptance Criteria
1. `cargo test` passes all unit tests (including `codex_parser` tests).
2. `npm run tauri dev` launches cleanly with tray icon and dark futuristic dashboard.
3. Adding a Codex account pointing at a folder containing `sessions/**/*.jsonl` parses the latest `rate_limits` and renders the exact `5h` (`7.0%`) / `weekly` (`1.0%`) percentages and live countdown matching the sample.
4. Include a clear `README.md` with prerequisites, dev run, and build instructions.
````

---

## 5. Bước tiếp theo

1. **Cài đủ công cụ** ở mục 2 và chạy lại lệnh kiểm tra trong một Terminal mới để chắc chắn `node`, `npm`, `rustc`, `cargo`, `git` đều chạy được.
2. **Tạo repo trống** ngoài `NguyenHoang.RBM`:
   ```powershell
   mkdir D:\Dev\ai-quota-monitor
   cd D:\Dev\ai-quota-monitor
   git init
   ```
3. **Mở `D:\Dev\ai-quota-monitor` như một workspace mới** trong phiên chat mới (Codex hoặc Antigravity) và dán prompt ở mục 4.
4. **Thiết lập nhiều tài khoản Codex (khi cần):** mỗi tài khoản dùng một `CODEX_HOME` riêng khi đăng nhập CLI:
   ```powershell
   $env:CODEX_HOME = "C:\Users\hoang\.codex-acc2"
   codex login
   ```
   Sau đó trỏ app vào từng thư mục `CODEX_HOME` để theo dõi độc lập.
