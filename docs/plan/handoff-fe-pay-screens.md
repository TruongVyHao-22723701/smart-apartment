# Bàn giao: fe-pay-screens (01/12/2026, lần 2)

## Trạng thái
- PR https://github.com/TruongVyHao-22723701/smart-apartment/pull/189, nhánh `claude/fe-pay-screens`.
- Mã, test, tự `code-review` medium, `session-retro`: xong. Đã gộp `origin/main` gồm #181 và #190.
- **Chỉ FE**: so với `main` không đổi `apps/api` hay `db` (không có logic tiền phía API, không cần opus).
- Chưa merge (coordinator merge). Không force push, không detach.

## Bước còn lại
1. Xem CI `checks` trên head mới nhất. Xanh: báo coordinator, hết việc.
2. Đỏ: sửa. Điểm nghi ngờ: cục bộ ca đầu `apps/web/src/app/app.test.tsx` ("logs in then loads /auth/me") từng không thấy
   heading "Đăng nhập" trong 1 s sau khi gộp #186; chưa chạy lại sau các lần gộp sau, chưa rõ do máy chậm hay do mã.
3. `main` đổi: `npm run sync:main -- --no-db` rồi `git push origin HEAD:claude/fe-pay-screens`. Đừng dùng `--push` khi
   nhánh cục bộ chưa đặt upstream (script sẽ đẩy lên nhánh trùng tên cục bộ).
4. Không chạy cả bộ test cục bộ (D-137). Cài gói: `npm ci --cache E:/npm-cache`.

## Câu hỏi mở (ASK, đã ghi trong PR)
TREASURER không có `unit.read`: chỉ chọn được tòa/căn đang còn nợ.
