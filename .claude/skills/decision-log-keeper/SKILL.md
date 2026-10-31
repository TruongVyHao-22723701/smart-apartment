---
name: decision-log-keeper
description: "Ghi và kiểm tra nhật ký quyết định của dự án (research/decision-log.md): thêm quyết định D-xxx, giả định Axx, dòng nhật ký, đánh dấu giả định đã được thay thế; tự lấy ID kế tiếp, chèn đúng chỗ trong bảng, không làm hỏng bảng; kiểm tra ID trùng/nhảy, số cột, thiếu nhãn. Dùng khi người dùng chốt quyết định, khi có giả định mới, hoặc cuối mỗi task."
license: MIT
metadata:
  version: "0.1"
---

# decision-log-keeper

Quy tắc dự án (CLAUDE.md): phân biệt FACT / SOURCE CLAIM / ASSUMPTION / PROPOSAL / APPROVED; **không gắn APPROVED nếu người dùng chưa đồng ý rõ ràng**. Dùng `USER DECISION` khi người dùng nêu quyết định nhưng chưa phải APPROVED chính thức; `USER STATEMENT` cho lời nêu thực tế.

## Lệnh (chạy từ thư mục gốc dự án)

```bash
S=.claude/skills/decision-log-keeper/scripts/declog.py
python $S next D                                   # ví dụ D-034
python $S add-decision --label "USER DECISION (dd/mm/yyyy)" --text "..." --source "Tin nhắn người dùng" --note "..."
python $S add-assumption --text "..." --status "ASSUMPTION — chờ Q08"
python $S supersede A12 --by D-017                 # gạch bỏ giả định đã chốt
python $S add-log --text "TASK-xxx: ..."           # dòng nhật ký có ngày hôm nay
python $S check                                    # kiểm tra bảng/ID/nhãn
python $S show D-101 A31                           # in đúng các dòng có ID đó
python $S find "kill switch" [--full]              # ID + nhãn + 120 ký tự đầu của dòng khớp
```

## Quy trình mỗi task

1. Trước khi ghi: `python $S next D` để biết ID.
2. Ghi quyết định/giả định bằng `add-decision`/`add-assumption`; không sửa tay bằng thay chuỗi.
3. Giả định đã được người dùng chốt: `supersede`.
4. Thêm một dòng `add-log` mô tả task.
5. Chạy `check`; sửa lỗi nếu có.

## Giới hạn

Không đổi nội dung quyết định cũ (chỉ thêm). Không tự quyết nhãn APPROVED. Nếu cấu trúc file đổi (tên mục A–E), sửa `SEC` trong script.
