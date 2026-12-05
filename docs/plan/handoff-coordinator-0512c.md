# Bàn giao coordinator — 16:15 05/12/2026 (chuyển sang account khác)

**Mốc:** code freeze 18h 05/12, trình bày GVHD 22h; phản biện 08–18/12. Cách làm việc với VPS, deploy, sudo: xem
`docs/plan/handoff-coordinator-0512b.md` §"Cách làm việc với VPS" (vẫn đúng).

## Đã xong (phiên này)
- Merge: #248 (QA-45), #249 (sơ đồ G1–G2), #250 (STATE + QA-50), #251 (sơ đồ G6–G8, ERD, kiến trúc), #252 (sơ đồ G3–G5),
  #253 (QA-50 sửa theo phương án A, D-169, không đổi grants). `main` = `abb37de` (#252).
- **Staging và prod đều chạy `sha-6a6941588f7c`** (#248), `/api/v1/ready` 200, prod deploy có backup trước (D-098).
- **Image `sha-abb37de78d46` đã build xong** (run `images` 47502999243, success) — có bản sửa QA-50, **CHƯA deploy** (người dùng
  dừng giữa chừng khi chuyển account).

## Việc ngay (trước 18h, người dùng đã đồng ý deploy QA-50)
1. Staging: `gh workflow run deploy.yml --ref main -f environment=staging -f action=deploy -f image_tag=sha-abb37de78d46`
   → chờ xong → `curl https://staging.sa-chungcu.site/api/v1/ready` = 200.
2. Prod (auto mode chặn nếu chưa có xác nhận rõ của người dùng trong phiên mới — hỏi lại một câu):
   `gh workflow run deploy.yml --ref main -f environment=prod -f action=deploy -f image_tag=sha-abb37de78d46 -f confirm="prod sha-abb37de78d46"`
3. Sửa dòng **Online** trong `docs/plan/STATE.md` (đang ghi cả hai môi trường `sha-6a6941588f7c`) + 1 dòng `state-history.md` §1, PR docs
   kèm tệp handoff này.
- Rollback nếu lỗi: cùng lệnh với `-f action=rollback -f image_tag=sha-6a6941588f7c`.

## PR còn mở (của phiên khác, đã dừng lượt 16:14)
- **#254** `claude/fee-l14-hold` (L-14: BQL phát hành thông báo phí bị giữ bởi chính sách thiếu chỉ số). Đã có opus review
  (`docs/reviews/opus-fee-l14.md`, cần đọc xem còn High/Medium không). Worktree `.claude/worktrees/brave-albattani-138c8f`
  **đang merge `origin/main` dở**: conflict `research/decision-log.md` (UU), không commit hộ khi chưa xem. Sửa decision-log chỉ
  qua `declog.py` (hai nhánh cùng thêm D-xxx: đánh lại số nếu trùng), rồi `npm run sync:main -- --continue`. Tiền (FEE) ⇒ chỉ merge
  khi opus không còn High mở (D-137). Phiên: `local_10f0cc97-1841-490a-80f6-d7e03d35a009`.
- **#255** `claude/keen-hellman-b11ce7` (đồng bộ DBML + ghi chú deploy, **đề xuất CR-011** — cần người dùng duyệt CR trước khi coi
  là quyết định). CONFLICTING với main; phiên `local_07c1da19-…` ("docs-sync-255", worktree `objective-turing-c21984`, nhánh local
  chưa push) đang làm nốt thì bị dừng. Chạy `sync:main` trên nhánh PR rồi merge khi CI xanh (docs).

## Đã biết / lưu ý demo
- QA-50 đã sửa trên `main`; trên bản đang chạy online vẫn lỗi cho tới khi deploy `sha-abb37de78d46`. Hạn chế: không có «Chờ vật tư»
  cho đơn vị ngoài (EX-702). Sơ đồ UC-28 trong `docs/models/detail/g3-g5.md` cần cập nhật theo #253 (follow-up docs).
- Còn QA-46…48 (Thấp), QA-49 (dữ liệu demo: seed online chỉ có kỳ 2026-10).
- `.git/config` trong repo chính thỉnh thoảng báo Permission denied khi `git worktree add` (worktree vẫn tạo được).
- Hook `worktree_guard` coi `git checkout --theirs` là đổi nhánh: dùng `git show origin/main:<path> > <path>` thay.
- Máy từng báo Win32 error 1455 (thiếu RAM/paging) khi chạy `find` toàn repo: không quét cả repo.
- Bản sao lưu các tệp untracked cũ (đã có bản mới trên main): scratchpad phiên cũ, không cần.

## Người dùng còn làm
Xóa `/srv/sa/seed-prod.env`, `seed-staging.env` và tệp khóa/chứng chỉ trong Downloads; thử prod trên điện thoại thật (PWA, QR);
quay video dự phòng; slide (chưa trả lời có muốn Claude nháp không).
