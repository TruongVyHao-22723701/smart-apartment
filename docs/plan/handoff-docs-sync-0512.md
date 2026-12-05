# Bàn giao — đồng bộ tài liệu sau deploy (PR #255), 05/12/2026

**Nhánh:** `claude/keen-hellman-b11ce7`, PR nháp <https://github.com/TruongVyHao-22723701/smart-apartment/pull/255>.
**Yêu cầu mới nhất của người dùng** (trả lời sau báo cáo, khi hộp hỏi đang hỏi duyệt CR-011): «làm hoàn thiện hết đi».

## Đã xong
- DBML đồng bộ theo 54 migration (78 bảng, 252 FK), 6 view sinh lại, sửa nhỏ `scripts/dbml_split.py`; `deps:check` đạt.
- `ops/deploy/README.md` §0 viết lại theo bằng chứng; `docs/design/cr-011-adr-asbuilt.md` (PROPOSAL, ADR không sửa).
- `scripts/check.ps1` PASSED lúc commit; mô tả PR đủ template.

## Còn lại (theo thứ tự)
1. PR #251: lúc 05/12 ~15:00 vẫn OPEN, CI `checks` SUCCESS, CLEAN, không có review/comment trên GitHub. #255 phải vào sau nó.
   D-110/D-137 cho Claude merge; có một phiên coordinator khác đang chạy (D-138 merge từng PR một) → xem lại trạng thái ngay trước
   khi merge, merge xong nói rõ cho người dùng để các PR mở chạy `sync:main`.
2. Sau khi #251 vào `main`: `git merge origin/main` (không cần DB; `sync:main` dừng ở `db:reset` nếu không có DB) rồi `check.ps1`.
3. `docs/models/detail/data.md`: sửa câu «DBML chưa được sửa» ở đầu tệp, §4 (ghi đã đồng bộ ở #255; còn chưa so CHECK; tham chiếu
   không FK giữ nguyên), §5. `docs/models/detail/arch.md`: §4 mục 6 (README đã sửa), §5 «Mở» trỏ CR-011.
4. `docs/plan/state-history.md` §1 thêm một dòng; `STATE.md` bỏ dòng bàn giao. STATE còn ghi prod `sha-ec2e4fa1114d` nhưng lượt
   workflow `deploy` 47491931503 (07:01 UTC 05/12) ghi «ĐẠT: sa-prod đang chạy sha-6a6941588f7c»; sửa nếu coordinator chưa sửa.
5. Chạy `session-retro`. Bài học gợi ý: Windows giữ dải cổng làm `docker run -p 55497` lỗi → dùng 564xx và đừng lặp chờ vô hạn;
   đồng bộ DBML bằng script so catalog thay vì đọc tay.
6. `scripts/check.ps1`, push bằng `git push origin HEAD:claude/keen-hellman-b11ce7`, cập nhật mô tả PR, chuyển ready, chờ `checks`
   xanh đúng head rồi merge theo D-110.

## Câu hỏi phải hỏi người dùng (chưa được trả lời rõ)
- **CR-011** (`docs/design/cr-011-adr-asbuilt.md` §4): «làm hoàn thiện hết đi» chưa phải đồng ý rõ ràng cho việc sửa ADR APPROVED.
  Hỏi một câu bằng AskUserQuestion; mặc định đề xuất: duyệt chú thích cho mục 1, 2, 4, 5, mục 3 ghi «chưa cài». Nếu duyệt: ghi
  D-xxx bằng `declog.py` (sau khi sync), thêm chú thích vào ADR, đổi trạng thái CR, ghi «Constraint delta» nếu đụng AGENTS.md.
  Nếu không: giữ PROPOSAL, vẫn merge #255.
- **Parse DBML:** chưa kiểm bằng bộ parse. Muốn kiểm thì xin phép tải `@dbml/core` (npm, Apache-2.0; bản 11.0.0 ≈ 37 MB giải nén,
  CR-003 đã dùng bản này; mới nhất 13.1.0) vào thư mục scratch, không thêm vào `package.json`. Không được phép thì để người dùng
  dán vào dbdiagram.io và ghi NOT RUN.

## Không làm
- Không sửa mã ứng dụng; đóng băng mã 18h 05/12. Không thêm `zxing-wasm`, không đổi CSP.
- Đối chiếu từng CHECK của DBML: chưa làm, ghi rõ trong PR.

## Đọc khi cần
CR-011 cả tệp (ngắn); `data.md` đầu tệp và §4–§5; `arch.md` §4–§5; ADR `architecture-decision-v0.1.md` dòng 208–291.
