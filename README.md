# Quota Pulse (`ai-quota-monitor`)

[![Version](https://img.shields.io/badge/version-v0.1.10-4f46e5?style=flat-square)](https://github.com/hoangnguyenvan-git/Dev-LOCAL-AI-CONTROL/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-0ea5e9?style=flat-square)](https://github.com/hoangnguyenvan-git/Dev-LOCAL-AI-CONTROL/releases)
[![Privacy](https://img.shields.io/badge/privacy-100%25%20Offline%20%C2%B7%20Read--Only-10b981?style=flat-square)](#-nguy%C3%AAn-t%E1%BA%AFc-b%E1%BA%A3o-m%E1%BA%ADt--quy%E1%BB%81n-ri%C3%AAng-t%C6%B0)
[![Tauri v2](https://img.shields.io/badge/Tauri%20v2-React%20%2B%20SQLite-7c3aed?style=flat-square)](./src-tauri/Cargo.toml)

Ứng dụng desktop nhẹ, **100% offline** (**Tauri v2 + React + TypeScript + SQLite**) giúp theo dõi hạn mức sử dụng (**cửa sổ 5 giờ** và **cửa sổ tuần**) của nhiều tài khoản **Codex** và **Antigravity** trên cùng một dashboard, tự động gợi ý tài khoản còn dư quota nhiều nhất và hỗ trợ đồng bộ 2 máy (PC công ty & máy nhà) qua OneDrive / Google Drive / Syncthing.

---

## Giao diện thực tế

### Chế độ Tối (Dark Mode) — Tổng quan Bento Dashboard
![Dashboard Dark Mode](docs/screenshots/dashboard-dark.png)

### Chế độ Sáng (Light Mode) — Tổng quan
![Dashboard Light Mode](docs/screenshots/dashboard-light.png)

### Cài đặt, Quản lý tài khoản & Đồng bộ 2 máy (Offline)
![Settings & Multi-PC Sync](docs/screenshots/settings-dark.png)

---

## Tính năng nổi bật

- **Tự động phát hiện & tách nhiều tài khoản Codex dùng chung `.codex`:**
  - Tự quét các thư mục `.codex*` trên máy có chứa `sessions/`.
  - Khi bạn `logout` rồi `login` tài khoản khác ngay trong cùng thư mục `.codex`, app tự nhận diện bằng **`creator_account_id`** (trong `session_meta`) kết hợp **`weekly_anchor`** để tách riêng từng thẻ, giữ nguyên tên đã đặt qua mọi chu kỳ tuần mới và tránh gộp nhầm khi mở lại hội thoại cũ.
- **Gợi ý tài khoản tối ưu nhất (Live Hero Banner):** Tự chọn tài khoản chưa chạm ngưỡng, ưu tiên **% tuần còn dư nhiều nhất**, sau đó tới **% 5 giờ**.
- **Vòng đo & thanh tiến độ trực quan:** Chuyển đổi nhanh giữa **% Còn lại** và **% Đã dùng**; so sánh % đã tiêu thụ với % thời gian chu kỳ đã trôi qua (*Đúng nhịp* / *Dùng nhanh hơn nhịp*).
- **Tách riêng lịch Reset 5 giờ & Tuần + Biểu đồ lịch sử:** Sắp xếp theo thời gian sắp reset gần nhất và lưu biểu đồ lịch sử cục bộ bằng SQLite.
- **Đồng bộ Snapshot 2 máy (Offline, không đụng auth):** Chọn một thư mục chung (OneDrive / Google Drive / Syncthing) — mỗi máy chỉ ghi file riêng `quota_pulse_node_<machine_id>.json` chứa % quota 10 ngày gần nhất và tên thẻ, tự liên kết lại khi bạn đăng nhập cùng tài khoản trên máy kia mà không tạo thẻ trùng.
- **Cảnh báo & Khay hệ thống (System Tray):** Thông báo Windows ở 2 ngưỡng tùy chỉnh và khi cửa sổ reset; thu gọn xuống khay hệ thống.
- **Giao diện Sáng / Tối & 3 bộ màu nhấn:** Chế độ Light/Dark đầy đủ tương phản cao cùng 3 bảng màu (*Periwinkle Sky*, *Pastel Violet*, *Mint Fresh*).
- **Tự động cập nhật 1-click:** Kiểm tra và cài đặt bản mới trực tiếp từ GitHub Releases (kèm ghi chú thay đổi ngay trên banner, có thể bật/tắt trong Cài đặt).

---

## Cài đặt nhanh (Người dùng cuối)

1. Tải bộ cài mới nhất tại trang **[GitHub Releases](https://github.com/hoangnguyenvan-git/Dev-LOCAL-AI-CONTROL/releases)**:
   - **`Quota.Pulse_<version>_x64-setup.exe`** (khuyên dùng) hoặc file **`.msi`**.
2. Mở app → nếu trên máy đã có sẵn `C:\Users\<user>\.codex\sessions`, **Quota Pulse** sẽ tự động phát hiện và hiển thị ngay số liệu.
3. Nhấn biểu tượng cây bút trên mỗi thẻ để đặt lại tên gợi nhớ (ví dụ email tương ứng).
4. Xem chi tiết các phiên bản tại **[CHANGELOG.md](CHANGELOG.md)**.

### Hướng dẫn đồng bộ giữa Máy Công Ty & Máy Nhà

1. Trên cả 2 máy, mở tab **Cài đặt → Đồng bộ Snapshot 2 máy (Offline) → Chọn thư mục sync**.
2. Chọn cùng một thư mục được đồng bộ bởi **OneDrive / Google Drive / Syncthing** (ví dụ `OneDrive\QuotaPulseSync`).
3. Từ đó mỗi khi có phiên làm việc mới, hai máy tự trao đổi file `quota_pulse_node_*.json`, gộp chung lịch sử quota và đồng bộ luôn tên thẻ bạn đã đặt mà không bao giờ xảy ra xung đột file.

---

## Nguyên tắc bảo mật & quyền riêng tư

- **Chỉ đọc log:** Chỉ đọc các file `sessions/**/*.jsonl` theo byte offset; tuyệt đối không ghi, sửa, di chuyển hay khóa file của Codex.
- **Không đọc thông tin nhạy cảm:** Tuyệt đối không mở hoặc đọc `auth.json`, token, cookie hay API key.
- **SQLite cục bộ:** Toàn bộ tài khoản, snapshot lịch sử, offset đọc file và cài đặt lưu trong SQLite tại `app_data_dir` của Tauri.
- **Kiểm tra cập nhật minh bạch:** Kết nối mạng duy nhất là kiểm tra/tải bản cập nhật chỉ-đọc từ GitHub Releases của repo (không gửi dữ liệu người dùng, có thể tắt trong Cài đặt).
- **Tuân thủ ToS:** Chỉ dùng để theo dõi và lập kế hoạch sử dụng, không tự động chuyển tài khoản hay lách giới hạn.

---

## Dành cho lập trình viên

### Yêu cầu môi trường (Windows)
- **Node.js LTS** (kèm `npm`)
- **Rust toolchain** (`rustup` với `stable-x86_64-pc-windows-msvc`)
- **Visual Studio 2022 / 2026 Build Tools** với workload **Desktop development with C++** và **Windows SDK**
- **WebView2 Runtime** (có sẵn trên Windows 10/11)

### Phát triển & Kiểm thử

```powershell
# Cài dependencies
npm install

# Chạy chế độ dev
npm run tauri dev

# Kiểm thử Frontend (TypeScript + Vite)
npm run build

# Kiểm thử Rust unit tests (parser, router, DB migration, sync)
cd src-tauri
cargo test
```

*(Nếu PowerShell chặn `npm.ps1` do ExecutionPolicy, dùng `npm.cmd` hoặc chạy `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.)*

### Build & Phát hành bản mới

```powershell
# Build bộ cài local (không ký updater nếu chưa có private key)
npm run tauri build --config '{"bundle":{"createUpdaterArtifacts":false}}'

# Phát hành bản chính thức qua GitHub Actions (tự đọc release notes từ CHANGELOG.md)
git tag v0.1.5
git push origin v0.1.5
```
