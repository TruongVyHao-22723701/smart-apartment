# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 01/12/2026 (coordinator 10) · **Phase:** NƯỚC RÚT CUỐI 01–04/12, bảo vệ ≈ 05/12. Lịch và quy tắc: **`docs/plan/final-sprint-01-12.md`** (đọc trước khi làm task). Không chạy bộ test cục bộ, CI `checks` là cổng (D-137); đồng bộ main bằng `npm run sync:main -- --push` (D-138). S20 cắt (D-117).
**Đã trên `main` (01/12):** đến #199: S14-3, S14-4 + S15-1 QR, S16-2 (A1 + gợi ý đội), S17 FAQ, S19 OCR (D-139, ảnh tổng hợp 97/100, mặc định tắt), Web Push (D-135, mặc định tắt), FE BQT/thu–công nợ/quản trị/cư dân, spec DEMO-01…08, sửa menu cư dân + lô phí BQT (#199). `e2e` xanh tại `70dac38` và trên head #199 trước merge (chưa xác nhận trên `c56bff3`); spec không có `fixme`/`skip`.
**Đang mở:** #202 (QA-24, 30, 31, 19) và QA-12 (người dùng đã đồng ý QA-12, QA-19 ngày 01/12), session QA đợt 3.
**QA (`docs/plan/qa-findings-0312.md`):** QA-02, 11, 16, 18, 28 đã sửa. Mức Cao còn lại: QA-12, 19, 24, 30, 31 (đang làm); QA-17 chuẩn bị trước demo. Follow-up: RV-02…06 của #199 (`docs/reviews/opus-pr199-demo-blockers.md`), 4 nit #195.
**Next:** QA đợt 3 → DEP-02/03 (chờ VPS; chưa có thì demo LAN, `ops/https/README.md`) · code freeze tối 03/12 · RC 04/12 (sao lưu + diễn tập khôi phục, tài liệu).
Coordinator merge theo D-110 nới bởi D-137; bàn giao: `docs/plan/handoff-coordinator.md`.
Tài liệu RC (nhánh `claude/rc-docs-d1825c`, đang bàn giao): `docs/plan/handoff-rc-docs.md`.

## Chờ người dùng
- VPS + domain + Cloudflare + secret trên VPS (gồm khóa VAPID), cho DEP-02/03 (`ops/deploy/README.md`); cách nạp dữ liệu tổng hợp lên môi trường online (DEP-03);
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
