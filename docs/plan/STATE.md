# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 01/12/2026 (coordinator 13) · **Phase:** NƯỚC RÚT CUỐI 01–04/12, bảo vệ ≈ 05/12. Lịch và quy tắc: **`docs/plan/final-sprint-01-12.md`** (đọc trước khi làm task). Không chạy bộ test cục bộ, CI `checks` là cổng (D-137); đồng bộ main bằng `npm run sync:main -- --push` (D-138). S20 cắt (D-117).
**Đã trên `main` (01/12):** đến #203: S14-3, S14-4 + S15-1 QR, S16-2 (A1 + gợi ý đội), S17 FAQ, S19 OCR (D-139, ảnh tổng hợp 97/100, mặc định tắt), Web Push (D-135, mặc định tắt), FE BQT/thu–công nợ/quản trị/cư dân, spec DEMO-01…08, sửa menu cư dân + lô phí BQT (#199), cột duyệt chuyển đồ + seed tiện ích/hỏi đáp (#202), CSKH chọn Kỹ thuật theo họ tên (#203, D-140). `ci` và `e2e` xanh tại `457cd67`; `e2e` tại `534d109` đỏ ở DEMO-01 (lỗi chập chờn, đang chạy lại); spec không có `fixme`/`skip`.
**Đang mở (01/12, coordinator 13):** #207, #208, #210, #211, #212 và nhánh `claude/qa-resident-window` (QA2526-01); #206, #209 đã merge. Chi tiết, lỗi CI và thứ tự merge: `docs/plan/handoff-coordinator.md`.
**QA (`docs/plan/qa-findings-0312.md`):** không còn lỗi chặn; mức Cao còn QA-17 (lập và duyệt kế hoạch bảo trì trước ngày diễn). Vừa chưa sửa: QA-09, 13, 25, 26, 33, 34. Follow-up: RV-02…06 của #199, 4 nit #195.
**Next:** merge #210 → #208 → #212, #207 → #211 → QA2526-01 (người dùng chọn A) và follow-up Thấp · code freeze tối 03/12 · RC 04/12.
Coordinator merge theo D-110 nới bởi D-137; bàn giao: `docs/plan/handoff-coordinator.md`.

DEP-02/03 (D-141): workflow `deploy`, seed online và hướng dẫn `ops/deploy/README.md` ở PR từ `claude/dep-02-03-9b7057`; chưa chạy trên VPS thật. Còn: sửa `checks` (typecheck), xem `docs/plan/handoff-dep-02-03.md`.

## Chờ người dùng
- VPS + domain + Cloudflare, Environment + secret (gồm khóa VAPID) theo `ops/deploy/README.md`;
- Thiết bị thật (`L0B-11`, PoC-6): HTTPS demo, cài PWA, camera/QR trên Android và iPhone, Web Push;
- Xác nhận RV-03 (#185), UI-07, quy tắc quét QR cho việc bảo trì quá hạn (handoff coordinator);
- CR-L (`ticket.close`) và DR-06…18 chưa xác nhận (`docs/plan/kickoff-review-v0.1.md` §D).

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
