# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 05/11/2026 · **Phase:** slice L0B (brief `docs/handoff/codex/slice-01-l0b.md`, D-101) song song lát `S01` (brief `docs/handoff/codex/slice-02-s01.md`, D-108); `L0A` đã đóng (D-106).
**Next:** `L0B-1` (#76), review (#78), `S01-2` (#81, D-113) và `S01-3` (#88, handoff `docs/plan/handoff-s01-3.md`) đã xong; còn CR nhỏ ghi `person.created_by` vào DBML.
Tiếp: CR-004 (D-107, buộc đổi mật khẩu, + opus) → `L0B-4`… → `S01-4` làn B (Codex). `L0B-10` vẫn chặn. Claude tự merge PR khi CI xanh và không còn High/Medium mở (D-110).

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
