# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 06/11/2026 · **Phase:** chạy song song (D-116, D-118): L0B + DEP + S02…S19 theo kế hoạch 4 tuần `docs/plan/kickoff-review-v0.1.md` §C.9; bảo vệ ≈ 05/12/2026; S20 cắt (D-117).
**Next (T1, 05–11/11):** CR-004 xong (kèm mục "Đổi mật khẩu" tự nguyện) · S04 xong (`NotificationPort` cho S05/S09); S02 xong (S02-1 đã merge #97, S02-2 chờ merge) (session riêng); S01-4 đã merge #108; L0B-8 có trang thử QR, chờ iPhone/Android theo `docs/poc/poc-06-qr-v0.1.md`. S05 xong (`ConsumptionReader`, kỳ khóa) → S03 xong (`VehicleCountReader` sẵn cho S06-2) → S06-2…4 mở; S09 đã merge (TKT); S10 (EMG, PR #123) chờ merge; S11/S16 mở; S07-1…3 xong (PAY ghi thu, hàng chờ, sao kê, nhắc nợ, aging; PR chờ merge) → S08 mở. S06-4 (phát hành lô) PR #121 chờ CI/merge. S12 (AMN đặt tiện ích) xong, PR #126 chờ merge; chờ người dùng: quota theo căn (AF-027), CR endpoint no_show/từ chối.
Mốc: M0 online staging (cần VPS/domain của người dùng) · checkpoint cuối T2 (~18/11): S08 merge, nếu không thì người dùng chọn trễ hay cắt. Claude merge theo D-110.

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
