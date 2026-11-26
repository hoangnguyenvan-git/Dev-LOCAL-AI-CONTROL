# Quota Pulse — Rules & Git Workflow

## App Rules (Privacy / Offline / ToS)
1. **Read-only on logs:** Never write, move, truncate, or lock Codex logs / `CODEX_HOME`.
2. **Never read credentials:** Never open, read, log, or parse `auth.json`, tokens, keys, or cookies.
3. **100% offline & local SQLite:** No network/telemetry calls; store state only in Tauri `app_data_dir` SQLite.
4. **Resilient JSONL tail-parsing & ToS:** Track per-file byte offsets, tolerate malformed lines, no auto account-switching or rate-limit bypass.

## Git Workflow (App local cá nhân — 1 nhánh `main`)
- **Đầu phiên:** Nếu có remote `origin`, chạy `git fetch` rồi `git pull --ff-only`.
- **Cuối mỗi mốc việc:** Chạy `scripts\save.cmd "mô tả ngắn"` để kiểm tra, commit và push.
- **Cấm tuyệt đối:**
  - Không chạy `git reset --hard`, `git clean -fd`, `git push --force`.
  - Không tự ý giải quyết conflict khi chưa hỏi người dùng.
  - Không đọc, in, hay commit token/key/auth cá nhân.
