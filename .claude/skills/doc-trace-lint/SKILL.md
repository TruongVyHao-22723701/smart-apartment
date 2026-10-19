---
name: doc-trace-lint
description: "Kiểm tra truy vết và định dạng cho bộ tài liệu BA/SRS dạng Markdown (process-catalog, SRS, success-criteria...): bảng Markdown hỏng, ID trùng, ID trích dẫn không tồn tại, FR thiếu Acceptance Criteria, quy trình P-xx thiếu FR/SC, số đếm tự khai sai, khoảng trống truy vết BR/EX. Dùng sau khi viết/sửa tài liệu yêu cầu và trước khi báo xong một task BA."
license: MIT
metadata:
  version: "0.1"
---

# doc-trace-lint

Kiểm tra tự động, chỉ dùng thư viện chuẩn Python. Không sửa tệp.

## Chạy

```bash
python .claude/skills/doc-trace-lint/scripts/trace_lint.py            # mặc định: docs/
python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs/requirements docs/analysis
```

Mã thoát 1 nếu có `ERROR`. `WARN` và `INFO` không chặn.

## Quy ước ID mà script hiểu (chỉnh KINDS trong script nếu dự án đổi)

`P-xx` quy trình · `BR-xxx` quy tắc · `EX-xxx` ngoại lệ · `ST-xx` trạng thái · `SC-xxx` tiêu chí thành công · `DEMO-xx` · `NFR-xx` · `SR-xx` · `O-xx` mục mở · `FR-<MODULE>-nn` · `AC-<MODULE>-nn`.
ID được **định nghĩa** ở ô đầu của hàng bảng (hoặc tiêu đề cho `P-`/`ST-`). Khoảng viết `SC-103…108` được mở rộng.

## Khi báo lỗi

1. Sửa từng `ERROR` ở tệp gốc (không sửa script cho khớp).
2. `WARN` "tự khai N nhưng đếm được M": sửa số hoặc ghi rõ là đếm một phần.
3. `INFO` BR/EX chưa tham chiếu: xem xét — nếu quy tắc ảnh hưởng hành vi hệ thống thì bổ sung FR/AC; nếu chỉ là ngoại lệ phụ thì chấp nhận.
4. Ghi kết quả vào checkpoint cuối tài liệu.
