# Handoff — điều phối viên (coordinator), 13/11/2026 (lần 4)

Vai trò/quy tắc: `docs/plan/orchestration-v0.1.md` §3-§4 (merge theo D-110; tối đa 3 session Claude-mở chạy cùng lúc, D-129; mỗi session mới `start_session` rồi `detach_session` ngay, `set_session_model/effort`, `get_session` kiểm; một module một chủ; ASK dừng chờ người dùng). Trả lời tiếng Việt, ngắn. Người dùng đã ủy quyền "cứ làm theo bạn" cho câu hỏi nhỏ (D-127, D-128).

## Bài học vận hành (mới ở vòng 4)
- `start_session` bị từ chối khi lượt đến từ tin nhắn session khác/thông báo: chỉ đặt thẻ `own_initiative`; người dùng bấm thì chạy. Thẻ người dùng mở có thể mang effort khác: `get_session` rồi chỉnh.
- `set_session_model/effort` lần đầu thường bị hook đổi input: gửi lại đúng input hook trả về (có trường `session`).
- Lệnh gộp "watch CI && merge" có thể bị auto mode chặn: tách watch CI (nền) rồi merge ở lệnh riêng.
- Mỗi lần merge một PR, các PR khác thường xung đột ở `docs/plan/state-history.md`/`STATE.md`/`lessons.md`. Gỡ bằng worktree tạm trong scratchpad: `git worktree add -b tmp-x <dir> origin/<branch>`, `git merge origin/main`, giữ cả hai phía, push thường (không force), rồi xóa worktree.
- Migration trùng timestamp lặp lại (S14-2 trùng S08-4): mỗi PR có migration phải kiểm ngay trước merge (`git diff --name-only origin/main...origin/<b> | grep migrations` so với `git ls-tree origin/main db/migrations/`).
- Hook `worktree_guard` chặn đổi nhánh khi còn file chưa commit; commit ở lệnh riêng trước khi `checkout`.

## Đã merge vòng 4 (10/11)
#147 handoff · #148 D-129 (S14 sớm, trần 3) · #149 L0B-9 OpenAPI drift · #150 L0B-12 ASVS (0 H/M) · #151 S14-1 · #152 S08-4 · #153 D-130 · #135 L0B-6 Kill Switch · #154 review L0B-5 · #142 L0B-5 retention · #155 S14-2 (CR-008 `gate.list_own`) · #156 D-131 (S16-1 sớm).

## PR mở (13/11)
| PR | Nội dung | Trạng thái | Việc |
|---|---|---|---|
| #159 | S08-3 đảo/chuyển/hoàn tiền | CLEAN, CI xanh; opus 0 High, S83-01 Medium đã sửa, re-check opus tại `7fa8b02` sạch | Kiểm head = `7fa8b02` (hoặc chỉ thêm commit tài liệu), kiểm migration timestamp, merge. Đường găng |
| #161 | S16-1 AI Gateway | CLEAN, CI xanh; opus 0 High / 4 Medium đã sửa, **chưa re-check** | Gọi `opus-architect` re-check RV-01…04 rồi merge. ASK: nhóm ticket + từ khẩn cho baseline; mô hình cục bộ S16-2 (đề xuất P1 TF-IDF + logistic viết tay, không gói) |
| #157 | Codex D-127 `retention_until` khi claim | CLEAN, CI xanh | Review R2/R3/R5 (`docs/reviews/opus-l0b-5-retention.md`), merge |
| #160 | Codex lock_timeout (S84-05) | CLEAN, CI xanh | Review nhanh (platform/db + problem filter), merge |
| #158 | Codex `meter-changes` FR-MTR-05 | **CI `checks` FAIL** | Xem log, báo Codex sửa. Quyền giữ D-077 (KT/TQ/KThuật đề nghị, BQL duyệt; KHÔNG cư dân) |

Thứ tự merge đề xuất: #159 → #160 → #157 → #161 → #158 (gỡ xung đột tài liệu giữa các lần).

## Session
Không session Claude nào đang chạy. S08-3 (`local_fae2f2e0…`, `local_6feeb1f7…`), S16-1 (`local_d5fe5f60…`) chờ merge; S14/S14-2, S08-4 r2, L0B-9/12 xong (có thể lưu trữ khi người dùng đồng ý).

## Việc kế tiếp
1. Merge 5 PR trên.
2. Mở **S08-5** (khóa kỳ cho ghi thu S07 + phát hành FEE; Opus high, opus review); handoff `docs/plan/handoff-s08-5.md` nếu session S08-3 đã viết, không thì viết brief từ plan §6 S08.
3. Sau #159: mở **bù đợt 1** `payer-links` ×4 + `GET /units/{id}/debt-history` (FR-RES-16, FR-RES-07; PAY, Sonnet high + opus) — xem `docs/reviews/openapi-drift-wave1.md` §2.
4. Sau #161: S17 (FAQ) / S18 (bất thường) theo D-079 hoặc hỏi người dùng có chạy sớm như S14/S16 không.
5. S13 khi S08 xong (L0B-d/e/i/l đã xong). S14-3/S14-4 chờ PoC-6 trên điện thoại.
6. CR-A đồng bộ 9 endpoint thừa vào api §8 (soạn, người dùng duyệt). Cập nhật `STATE.md` Next.

## Chờ người dùng
PoC-6 trên iPhone/Android (mở S14-3); nhóm ticket + từ khẩn (S16 baseline); mô hình cục bộ S16-2; CR-A; DEP-02 (VPS/domain/Cloudflare); CR-002; CR-006 trước PAY-01; SePay; ngân sách AI; `npm audit` 3 Moderate (mặc định chấp nhận) và bỏ `wasm-unsafe-eval` khỏi CSP (mặc định bỏ); lưu trữ session cũ.

## Việc đầu tiên của session mới
`gh pr list`, `gh pr checks` cho 157–161, `list_sessions {limit:10}`; làm mục "Việc kế tiếp" theo thứ tự.
