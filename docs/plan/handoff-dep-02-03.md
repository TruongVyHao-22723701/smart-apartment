# Handoff DEP-02/DEP-03, phần còn lại — 01/12/2026 (session trước chạm ngưỡng ngữ cảnh 250k)

PR: <https://github.com/TruongVyHao-22723701/smart-apartment/pull/210>, nhánh PR `claude/dep-02-03-9b7057`
(push: `git push origin HEAD:claude/dep-02-03-9b7057`, không force).

## Trạng thái
- Mã, hướng dẫn `ops/deploy/README.md`, D-141, D-142 (gói GitHub Pro) xong; đã merge `main` tới #206.
- Review `docs/reviews/opus-dep-02-03.md`: re-check tại `46eb788` **APPROVE**, không còn finding mở (follow-up: deploy theo digest).
- CI tại `46eb788`: `images` (build + `ci-smoke.sh`) **xanh**; `checks` **đỏ** ở `npm run typecheck`:
  - `apps/api/test/seed/seed-online.test.ts(164,5)`: TS2532 Object is possibly 'undefined'.
  - `apps/api/test/seed/seed-online.test.ts(219,54)`: TS2345 `string | undefined` không gán được cho `string`.
  Các bước sau typecheck (format, build, test, repo check) **chưa chạy lần nào** với mã này.

## Còn làm
1. Sửa hai lỗi typecheck (chỉ trong tệp test), push; đọc `checks` + `images` bằng `mcp__ccd_pr__get_status` (bind PR #210).
   Lỗi tiếp theo của `checks` (nếu có) cũng sửa; sửa phần bảo mật (seed, SSH, secret) thì cho `opus-architect` re-check.
2. Cập nhật mô tả PR: review đã APPROVE; A32 đã được D-142 thay (gói Pro); kết quả CI ở "Validation"; "Next".
3. Xóa tệp này và câu nhắc handoff trong `docs/plan/STATE.md`, push, đợi CI xanh trên head cuối.

## Ràng buộc (từ nhiệm vụ gốc)
Không merge (coordinator merge). Không chạy bộ test cục bộ (D-137). Không tạo Environment/secret, không đổi cấu hình repo,
không chạy workflow `deploy`. Không nhắn báo cáo cho coordinator; báo cáo cuối ≤ 400 ký tự, mở đầu bằng link PR.
Chạy `session-retro` khi xong (đã ghi hai bài học trong `docs/plan/lessons.md`). Máy này `npx` hỏng (tên người dùng có `&`).
