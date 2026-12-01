# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 01/12/2026 (D-137 nước rút, D-138 merge hygiene) · **Phase:** NƯỚC RÚT CUỐI 01–04/12, bảo vệ ≈ 05/12. Lịch và quy tắc: **`docs/plan/final-sprint-01-12.md`** (đọc trước khi làm task). Không chạy bộ test cục bộ, CI `checks` là cổng (D-137); đồng bộ main bằng `npm run sync:main -- --push` (D-138). S20 cắt (D-117).
**Next (01/12):** đã merge thêm #179 (BQT M1), #184 (S14-3), #185 (S17 FAQ), #186 (S13 UI báo cáo), #183, #188. Đang làm: #181/#187 (S16-2 A1 + gợi ý đội), S14-4 + S15-1, FE ghi thu/công nợ/đóng sổ, FE nhân viên/căn/nhà thầu/thông báo. S19 OCR (ảnh tổng hợp, `docs/evaluation/ocr-synthetic-v0.1.md`) chờ merge. Kế tiếp: FE tiện ích/chốt bảo vệ/hỏi đáp/bất thường, Web Push, DEP-02/03 (VPS chiều 01/12), QA Playwright 03/12, RC 04/12.
**QA e2e DEMO (01/12):** spec DEMO-01…08 trong `e2e/demo/` (`claude/sleepy-diffie-7660e2`); chặn: QA-11 (cư dân mới không có menu), QA-02; chờ #195: QA-16, QA-28 (khi #195 merge phải thêm bước quét QR vào demo-03). Dữ liệu demo FAQ/tiện ích chưa seed (QA-30/31). Xem `docs/plan/qa-findings-0312.md`.
Web Push (D-135): mã + test ở PR nhánh `claude/agitated-shannon-294cde`; còn cấp khóa VAPID trên VPS và thử điện thoại thật.
Mốc: code freeze tối 03/12 · RC 04/12 · bảo vệ ≈ 05/12. Coordinator merge theo D-110 nới bởi D-137.

## Chờ người dùng
- DR-01…05 đã duyệt (D-116: online, VPS + Cloudflare, L0B-10 mở, bảo vệ ≈ 05/12/2026); còn DR-06…18 và gỡ D-002 cho S02…S20 (`docs/plan/kickoff-review-v0.1.md` §C.9, §D);
- Mua domain + VPS + Cloudflare, nhập secret vào GitHub Environments (cho DEP-02);
- Kiểm thiết bị thật cho `L0B-11` (Android Chrome, iPhone Safari, camera; README `ops/https`);
- CR tài liệu CR-C (422) và CR-L (`ticket.close`); đồng ý riêng cho `L0B-10`.
- Chạy trên thiết bị thật: HTTPS demo, cài PWA, PoC-6 QR (iPhone + Android).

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
