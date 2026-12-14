# Nhật ký thay đổi (Changelog)

Tất cả các thay đổi quan trọng của **Quota Pulse (`ai-quota-monitor`)** được ghi lại tại đây.

## [0.1.10] - 2026-12-14

### Sửa lỗi
- **Khóa hoàn toàn lỗ hổng thread cũ/fork cướp mốc tuần ở Step 3 (`route_record`):** Trong môi trường nhiều tài khoản, thread cũ hoặc thread fork không được phép gán mốc tuần mới cho tài khoản gốc ngay cả khi tài khoản gốc đã hết hạn chu kỳ cũ — chỉ phiên mới không fork (`<= 120s` sau khi tạo) mới được cập nhật mốc mới, chấm dứt triệt để việc thread fork cũ kéo nhầm số liệu sang tài khoản đã hết hạn.

## [0.1.9] - 2026-12-14

### Sửa lỗi & Cải tiến kiến trúc
- **Định tuyến Identity-First (`route_record`):** Phiên Codex mới tạo không fork có `creator_account_id` được định tuyến thẳng về đúng tài khoản chủ **trước** bước so khớp `weekly_anchor` (vẫn có lớp bảo vệ khi đổi tài khoản nhanh trong 10 phút sang một `codex_account_id` khác đã xác thực), ngăn chặn triệt để tình trạng tài khoản giữ nhầm `weekly_anchor` nuốt mất log mới của tài khoản khác.
- **Chặn đoán mò rollover trên thread cũ (`route_record` & `merge_orphan_auto_accounts`):** Không tự ý gán mốc tuần mới của thread resume/fork sang một tài khoản đã định danh `codex_account_id` khác chỉ vì mốc cũ của tài khoản đó đã hết hạn, đồng thời khóa cửa hậu gộp nhầm từ thread cũ trong `merge_orphan_auto_accounts`.

## [0.1.8] - 2026-12-06

### Sửa lỗi
- **Chặn vòng lặp tách/gộp khi bấm Làm mới (`repair_mixed_unexpired_codex_accounts`):** Bỏ qua các tài khoản đã có `codex_account_id` để các đợt reset quota global liên tiếp trong cùng tuần không bị tách ngược thành thẻ tạm mỗi lần khởi động hoặc bấm Quét lại; đồng thời không ghi đè lùi `last_seen_at` trong `set_account_identity`.
- **Gộp sạch thẻ orphan thuộc chu kỳ cũ (`merge_orphan_auto_accounts` & `route_record`):** Cho phép gộp và định tuyến các phiên mới không fork thuộc về `codex_account_id` gốc ngay cả khi mốc tuần của thẻ/log đó cũ hơn mốc hiện tại của tài khoản chủ (không làm lùi `weekly_anchor` mới nhất).

## [0.1.7] - 2026-12-02

### Sửa lỗi & Cải tiến
- **Tự động gộp thẻ orphan sinh ra qua Sync 2 máy (`merge_orphan_auto_accounts`):** Khi một thẻ tạm (`auto_label = true`, `codex_account_id = null`) có `weekly_anchor` khớp duy nhất với một tài khoản Codex thật, ứng dụng tự động gộp ngay về tài khoản chủ kể cả khi máy hiện tại không có file log JSONL cục bộ của thẻ đó.
- **Chặn lây lan thẻ tạm qua thư mục đồng bộ (`build_bundle` & `sync_with_folder`):** Không export các thẻ tạm chưa xác thực danh tính (`auto_label = true`, `codex_account_id = null`) lên thư mục đồng bộ, đồng thời tự động chạy dọn/gộp thẻ trùng ngay sau khi nhập dữ liệu từ máy kia.

## [0.1.6] - 2026-12-02

### Sửa lỗi & Cải tiến
- **Xử lý reset quota global ngoài lịch:** Phân biệt phiên Codex mới tạo không fork (`session_meta` timestamp gần thời điểm ghi nhận và không có `history_base`/`forked_from_id`) với thread resume/fork cũ. Khi OpenAI reset chu kỳ tuần sớm ngoài lịch, snapshot mới cập nhật thẳng `weekly_anchor` cho đúng tài khoản sở hữu `codex_account_id` thay vì tách thẻ không tên mới.
- **Tự động gộp thẻ orphan sau reset global (`merge_orphan_auto_accounts`):** Mở rộng điều kiện tự gộp để nhận diện thẻ tạm (`auto_label = true`, `codex_account_id = null`) có phiên mới không fork thuộc tài khoản gốc và `weekly_anchor` tiến lên, đồng thời chạy tự gộp ngay sau bước quét snapshot mới.
- **Đồng bộ 2 máy khi đổi mốc tuần:** Khi hai máy khớp tài khoản theo `codex_account_id` (hoặc khóa đồng bộ), tự động nâng `weekly_anchor` theo mốc mới lớn hơn từ máy kia.

## [0.1.5] - 2026-12-01

### Tính năng mới
- **Tự động gộp thẻ trùng (`merge_orphan_auto_accounts`):** Khi khởi động, quét nền hoặc bấm **Quét lại**, ứng dụng tự phát hiện các thẻ tạm bị tách nhầm (`auto_label = true`, `codex_account_id = null`) và gộp toàn bộ snapshot + lịch sử về đúng tài khoản sở hữu `codex_account_id` (chỉ gộp khi mốc tuần của tài khoản gốc chưa có, đã hết hạn hoặc trùng khớp).
- **Hiển thị ghi chú cập nhật trong app & tự động hóa Release Notes:** Banner cập nhật trong app hiển thị trực tiếp nội dung thay đổi của bản mới; GitHub Actions tự trích xuất ghi chú từng phiên bản từ `CHANGELOG.md` vào mô tả Release và `latest.json`.

### Sửa lỗi
- **Sửa lỗi rollover khi mở/fork lại thread cũ:** Khi mở lại thread của một tài khoản đang còn hạn mốc tuần ngay lúc một tài khoản khác vừa sang chu kỳ tuần mới, bộ định tuyến loại bỏ `creator_account_id` của thread cũ khỏi các bước fallback để rollover đúng về tài khoản đã hết hạn thay vì tạo thẻ trùng.

## [0.1.4] - 2026-11-28

### Tính năng mới
- **Định danh tài khoản vĩnh viễn bằng `creator_account_id`:** Đọc chỉ-đọc `session_meta.payload.creator_account_id` từ log phiên Codex (tuyệt đối không chạm `auth.json`), giúp nhận diện chính xác từng tài khoản kể cả khi sang chu kỳ tuần mới hoặc trùng giờ reset.
- **Tự liên kết thẻ đồng bộ sang máy thứ 2:** Thẻ được đồng bộ qua thư mục chung (`path = None`) nay tự động khớp và gắn với thư mục `.codex` nội bộ khi bạn đăng nhập tài khoản đó trên máy công ty/máy nhà, không còn tạo thẻ trùng.
- **Đồng bộ tên tài khoản 2 chiều:** Tên gợi nhớ bạn tự đặt (ví dụ email) được tự động truyền sang các thẻ mang tên tự động ở máy kia.

### Cải tiến
- **Chống bẫy thread cũ mở lại:** Nếu mở lại một cuộc hội thoại cũ bằng tài khoản khác, bộ định tuyến ưu tiên `weekly_anchor` chưa hết hạn của tài khoản đang hoạt động để không gán nhầm vào `creator_account_id` gốc của file log.
- **Tối ưu dung lượng build local:** Tắt debug symbols mặc định trong `[profile.dev]` để tránh phình thư mục `src-tauri/target/debug` khi chạy test.

### Sửa lỗi
- **Sửa lỗi lệch ±1 giây `resets_at` jitter:** Chuẩn hóa thứ tự truy vấn snapshot mới nhất theo khung 15 phút trước `captured_at` để bản ghi cũ hơn (+1s jitter) không đè mất số liệu mới nhất.
- **Sửa lỗi backfill & tự tách thẻ nâng cấp:** Tự động điền `weekly_anchor` cho DB cũ còn `NULL` và tách sạch các tài khoản bị gộp nhầm trước đó.
- **Sửa toàn diện Dark Mode:** Khắc phục triệt để lỗi combobox (`<select>` / `<option>`), ô nhập liệu bị nền trắng khi focus, icon `datetime-local`, hiệu ứng hover và độ tương phản trục biểu đồ.

## [0.1.3] - 2026-11-27

### Tính năng mới
- **Chế độ Tối (Dark Mode):** Nút chuyển Sáng/Tối tức thì trên thanh điều hướng, lưu trạng thái cục bộ và đồng bộ toàn bộ thẻ, modal, biểu đồ.
- **Đồng bộ Snapshot 2 máy (Offline):** Chia sẻ tiến độ quota 10 ngày gần nhất qua thư mục OneDrive / Google Drive / Syncthing (mỗi máy ghi riêng `quota_pulse_node_*.json`, hỗ trợ xuất/nhập file `.json` lẻ).
- **Tách riêng lịch Reset 5 giờ & Tuần:** Panel bên phải hiển thị tách biệt chu kỳ 5h và chu kỳ Tuần, sắp xếp theo tài khoản sắp reset gần nhất.

### Cải tiến
- **Auto-Router thông minh:** Tự động phân luồng snapshot và tách thẻ mới khi phát hiện đổi tài khoản trong cùng `CODEX_HOME`, nhớ danh sách thư mục/mốc reset đã xóa.

## [0.1.2] - 2026-11-27

### Tính năng mới
- **Tự động cập nhật 1-click (Auto-Updater):** Kiểm tra bản phát hành mới từ GitHub Releases, hiển thị thanh tiến trình tải và tự khởi động lại ứng dụng sau khi cài đặt.
- **GitHub Actions CI/CD:** Tự động build, kiểm thử và đóng gói bộ cài Windows `.exe` / `.msi` kèm chữ ký cập nhật khi đẩy tag `v*`.

## [0.1.1] - 2026-11-27

### Tính năng mới
- **Tự động tìm thư mục `.codex*`:** Tự động quét và đăng ký các thư mục `CODEX_HOME` có sẵn trên máy ngay khi khởi động hoặc khi bấm nút **Tự động tìm Codex**.
- **Nhãn tự động thông minh:** Tự tạo tên nhận diện kèm gói (`PLUS` / `PRO`) và giờ reset tuần địa phương.
- **Thanh quota chuyển động (Animated Quota Bars):** Hiển thị nhịp sử dụng so với phần trăm thời gian chu kỳ đã trôi qua.

## [0.1.0] - 2026-11-26

### Tính năng mới
- **Khởi tạo Quota Pulse (Tauri v2 + React + SQLite):** Theo dõi cửa sổ 5 giờ & cửa sổ tuần cho nhiều tài khoản Codex (đọc tail JSONL theo byte offset) và Antigravity (nhập thủ công).
- **Dashboard Bento & Biểu đồ lịch sử:** Gợi ý tài khoản còn dư quota nhiều nhất, vòng đo % còn lại/đã dùng, biểu đồ xu hướng Recharts, thông báo hệ thống (OS Notifications) và khay hệ thống (System Tray).
