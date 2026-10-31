# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 31/10/2026 · **Phase:** slice L0B (brief `docs/handoff/codex/slice-01-l0b.md`, D-101) song song lát `S01` (brief `docs/handoff/codex/slice-02-s01.md`, D-108); `L0A` đã đóng (D-106).
**Next:** làn A (Claude) `L0B-2` đã merge (#68); `S01-1` không gian (PR #75) chờ người dùng merge (merge PR brief #71 trước);
tiếp `S01-2` (+ opus) sau khi `S01-1` merge; `L0B-3` rate limit sau khi PR `S01-1` merge (cùng tệp nóng `app.module.ts`);
làn B (Codex, `docs/handoff/codex/queue-l0b.md`) `L0B-11` HTTPS demo → `L0B-1` quản trị tài khoản (+ opus) → `L0B-13` phần 1 / `L0B-7`.
Sau `L0B-1`: làn A làm code CR-004 (D-107, buộc đổi mật khẩu; migration + guard + `POST /auth/password`, + opus). `L0B-10` vẫn chặn. Mỗi PR L0B: CI xanh, review/re-check xong, người dùng merge.

## Chờ người dùng
- Kiểm thiết bị thật cho `L0B-11` (Android Chrome, iPhone Safari, camera; README `ops/https`);
- Merge các PR L0B còn lại; CR tài liệu CR-C (422) và CR-L (`ticket.close`); đồng ý riêng cho `L0B-10`.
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
