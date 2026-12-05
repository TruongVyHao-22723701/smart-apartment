# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 02/12/2026 (coordinator 17) · **Phase:** NƯỚC RÚT CUỐI 01–04/12, bảo vệ ≈ 05/12. Lịch và quy tắc: **`docs/plan/final-sprint-01-12.md`** (đọc trước khi làm task). Không chạy bộ test cục bộ, CI `checks` là cổng (D-137); đồng bộ main bằng `npm run sync:main -- --push` (D-138). S20 cắt (D-117).
**Đã trên `main` (01/12):** đến #203: S14-3, S14-4 + S15-1 QR, S16-2 (A1 + gợi ý đội), S17 FAQ, S19 OCR (D-139, ảnh tổng hợp 97/100, mặc định tắt), Web Push (D-135, mặc định tắt), FE BQT/thu–công nợ/quản trị/cư dân, spec DEMO-01…08, sửa menu cư dân + lô phí BQT (#199), cột duyệt chuyển đồ + seed tiện ích/hỏi đáp (#202), CSKH chọn Kỹ thuật theo họ tên (#203, D-140). Spec không có `fixme`/`skip`. Sau đó đến #229 (02/12): hết QA mức Chặn/Cao/Vừa (QA-01, QA-07 đã đóng), DEP-02/03, tài liệu RC, FAQ toàn dự án (D-149), dọn log QR + ảnh đồng hồ 12 tháng (D-153). Quyết định 02/12: D-149…D-164 (DM-09/SEC-09 giữ mã, D-161).
**Đang mở:** không có PR mã. **05/12:** FE-UI-01 làm mới giao diện (D-168, #240 + PR quét màn hình): giấy kem / mực nâu / đất nung, tiêu đề serif, login ảnh + fade chéo; follow-up trong PR-2 (shell sidebar cho trang con).
**QA (`docs/plan/qa-findings-0312.md`):** chỉ còn QA-10 (theo dõi). Follow-up Thấp: `docs/plan/handoff-coordinator.md`.
**Next:** `ci` + `e2e` xanh trên `main` trước đóng băng mã tối 03/12 · RC 04/12 (sao lưu + diễn tập khôi phục, tài liệu) · DEP chờ VPS (chưa có thì demo LAN, `ops/https/README.md`).
Coordinator merge theo D-110 nới bởi D-137; bàn giao: `docs/plan/handoff-coordinator.md`.

DEP-02/03 (D-141): workflow `deploy`, seed online, hướng dẫn `ops/deploy/README.md` đã trên `main`; chưa chạy trên VPS thật.

- DIAG-B (05/12): 54 sơ đồ G3–G5 + PAY-01 ở PR #252, chờ coordinator merge; sau #249/#251 phải lấy `_style.iuml` của `main` và render lại (docs/plan/handoff-diag-b.md).

## Chờ người dùng
- VPS + domain + Cloudflare, Environment + secret (gồm khóa VAPID) theo `ops/deploy/README.md`;
- Thiết bị thật (`L0B-11`, PoC-6): HTTPS demo, cài PWA, camera/QR trên Android và iPhone, Web Push;
- DR-09 đóng bởi D-167 (PAY-01 VietQR + SePay: PR #238, CR-006 người dùng duyệt 04/12; cấu hình SePay sandbox → Live theo `ops/deploy/README.md` §11, căn demo Live `A-0101` 20.000 đ có trong seed online), DR-16 (chi phí backup), `rc-docs-inventory-v0.1.md` §6 câu 1 (mẫu quyển, hạn nộp); các DR khác đã chốt (`docs/plan/kickoff-review-v0.1.md` §D);
- Buổi thử SUS; `docs/plan/demo-checklist.md` §0 (firewall, Wi-Fi, ổ C).

## Approved / NOT approved
Single source: `AGENTS.md` § Active constraints. Tra một quyết định: `declog.py show D-xxx` hoặc
`declog.py find <từ khóa>` (đặt `PYTHONIOENCODING=utf-8`); không đọc cả `research/decision-log.md`.

## Repo and collaboration
- GitHub: private `TruongVyHao-22723701/smart-apartment`, `main` protected (no force push/deletion), required check `checks`.
- Agents: Claude Code + Codex, cross-review qua nhánh/PR (`AGENTS.md`). Hooks: `git config core.hooksPath .githooks`.
- Kiểm một lệnh: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`.

## Where things are
SRS `docs/requirements/` · design `docs/design/` · plan `docs/plan/implementation-plan-v0.1.md` · PoC `docs/poc/poc-results-v0.1.md` ·
briefs/queues `docs/handoff/codex/` · reviews `docs/reviews/` · lịch sử tiến độ `docs/plan/state-history.md` ·
decision log `research/decision-log.md` (chỉ qua `declog.py`).
