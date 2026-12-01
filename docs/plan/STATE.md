# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 13/11/2026 (D-136: kế hoạch 3 tuần, G1 18/11, G2 25/11, RC 02/12; handoff mới) · **Phase:** chạy song song (D-116, D-118): L0B + DEP + S02…S19 theo kế hoạch 4 tuần `docs/plan/kickoff-review-v0.1.md` §C.9; bảo vệ ≈ 05/12/2026; S20 cắt (D-117).
**Next (T2, 13/11):** đã merge: S01–S12 (S08 xong: S08-3 #159, S08-5 #165), S14-1/2, S16-1 (#161), bù đợt 1 (`meter-changes` #158, `payer-links` + `debt-history` #164), L0B-5/6/9/12, D-133 (tự cài gói có ích). Kế tiếp: S14-3 (chốt bảo vệ quét QR) có PR `claude/s14-3-gate-scan` chờ merge, rồi S14-4; S13-1/2 (báo cáo + nhật ký) đã có PR `claude/s13-reports-audit` chờ merge; S16-2 (A1) PR #181 đã review opus (`docs/reviews/opus-s16-2.md`), chờ CI/merge, ASK trong PR; S18-1 (A3) đã có PR `claude/s18-1-anomaly` chờ merge, S17-1 cho Codex; S13-3 nghiệm thu khi S13-2 xong; S14-3/4 chờ PoC-6 trên điện thoại; DEP-02 chờ VPS/domain; CR-A. Chi tiết: `docs/plan/handoff-coordinator.md`.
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
