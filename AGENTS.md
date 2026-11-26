# Quota Pulse — Repository Working Rules

## Hard Rules & Privacy / ToS Boundaries

1. **Read-only on log folders:** NEVER write to, move, rename, truncate, or lock Codex session logs or `CODEX_HOME` directories.
2. **Never read credentials:** NEVER open, read, log, or parse `auth.json`, tokens, cookies, API keys, or any credential files.
3. **100% offline:** NO network requests, NO telemetry, NO hidden/undocumented backend API calls.
4. **Local SQLite only:** Store all app state, parsed snapshots, offsets, and settings in local SQLite inside Tauri's `app_data_dir`.
5. **Resilient incremental JSONL tail-parsing:** Track per-file byte offsets so only newly appended bytes are parsed on change. Gracefully tolerate partial/malformed JSONL lines and unknown/extra JSON fields without crashing.
6. **ToS compliance:** This tool is strictly for personal quota monitoring and scheduling awareness. Do NOT include any feature that automates account switching, injects tokens, or circumvents provider rate limits.
