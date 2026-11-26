# Quota Pulse (`ai-quota-monitor`)

Ứng dụng desktop local (**Tauri v2 + React + TypeScript + SQLite**) giúp theo dõi hạn mức sử dụng (**cửa sổ 5 giờ** và **cửa sổ tuần**) của nhiều tài khoản **Codex** và **Antigravity** trên cùng một dashboard.

## Nguyên tắc bảo mật & quyền riêng tư

- **Chỉ đọc log:** Chỉ đọc các file `sessions/**/*.jsonl` trong thư mục `CODEX_HOME` đã đăng ký; không ghi, sửa, di chuyển hay khóa log.
- **Không đọc thông tin nhạy cảm:** Tuyệt đối không mở hoặc đọc `auth.json`, token, cookie hay API key.
- **100% Offline:** Không gọi API ẩn, không gửi telemetry hay kết nối mạng ra ngoài.
- **SQLite cục bộ:** Toàn bộ tài khoản, snapshot lịch sử, offset đọc file và cài đặt lưu trong SQLite tại thư mục `app_data_dir` của Tauri.
- **Tuân thủ ToS:** Chỉ dùng để theo dõi và lập kế hoạch sử dụng, không tự động chuyển tài khoản hay lách giới hạn.

## Yêu cầu môi trường (Windows)

- **Node.js LTS** (kèm `npm`)
- **Rust toolchain** (`rustup` với `stable-x86_64-pc-windows-msvc`)
- **Visual Studio 2022 / 2026 Build Tools** với workload **Desktop development with C++** và **Windows SDK**
- **WebView2 Runtime** (có sẵn trên Windows 10/11)

## Chạy ở chế độ phát triển

```powershell
npm install
npm run tauri dev
```

*(Nếu PowerShell chặn `npm.ps1` do ExecutionPolicy, dùng `npm.cmd run tauri dev` hoặc chạy `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.)*

## Chạy kiểm thử

```powershell
# Frontend TypeScript + Vite build
npm run build

# Rust unit tests (parser JSONL + edge cases)
cd src-tauri
cargo test
```

## Build bản cài đặt

```powershell
npm run tauri build
```

## Cách thêm tài khoản Codex

1. Tài khoản mặc định hiện tại: thêm tài khoản Codex với đường dẫn `C:\Users\<ten-user>\.codex`.
2. Tài khoản Codex phụ (dùng `CODEX_HOME` riêng khi đăng nhập CLI):
   ```powershell
   $env:CODEX_HOME = "C:\Users\<ten-user>\.codex-acc2"
   codex login
   ```
   Sau đó thêm tài khoản mới trong **Quota Pulse** và trỏ tới thư mục `C:\Users\<ten-user>\.codex-acc2`.
3. Tài khoản **Antigravity**: chọn nguồn nhập tay (**manual**) để theo dõi đếm ngược và cảnh báo chung trên dashboard.
