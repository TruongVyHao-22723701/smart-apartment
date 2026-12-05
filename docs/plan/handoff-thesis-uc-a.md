# Bàn giao: thesis UC-01…25, đổi phạm vi (chuyển sequence sang chương 4)

## Trạng thái
- PR #267, nhánh `claude/thesis-uc-a`: `docs/thesis/chapters/ch3-uc-a.md` + `docs/thesis/abbr/uc-a.md` đã commit, push.
  Bản đầu qua `scripts/check.ps1`; CI lúc xem lần cuối còn đang chạy.
- Điều phối viên (`local_01cd4398-88a7-4700-988b-801ebfcd2139`) yêu cầu đổi phạm vi; **chưa sửa tệp chương**.
- Thay đổi phía điều phối nằm ở PR #266 (`claude/thesis-final`), lúc kiểm **chưa merge vào main** (tin nhắn nói đã gỡ
  trên main). `origin/main` còn mục «Đặc tả use case tiêu biểu» trong ch3 và chưa có nhãn `ucNN-sq` ở ch4.

## Việc phải làm (chỉ sửa `ch3-uc-a.md`)
1. Bỏ mọi hình `uc-NN-sq.png`.
2. Mỗi UC thêm dòng `| Thiết kế tuần tự | [@fig:ucNN-sq] |` ngay trước dòng «Yêu cầu liên quan» (25 dòng).
3. Nhãn activity `ucNN-ad` cho mọi UC: chèn lại `uc-02-ad.png` (`{#fig:uc02-ad}`) và `uc-18-ad.png`
   (`{#fig:uc18-ad}`) trong UC-02, UC-18. Biến thể giữ nhãn cũ. UC-16 đã có sẵn trong tệp (`uc16-ad`, `tab:uc16`).
4. Sửa câu giới thiệu từng UC: bỏ nhắc `ucNN-sq`, `uc02ad`, `uc18ad`, `idemseq`, `uc25sq`, «ở chương 4».
   Chỗ cần xem: UC-02, 18, 20, 25 và mọi câu có «trình tự» trỏ tới hình sq. Đoạn giải thích cuối giữ nguyên.
5. Phần còn lại của brief giữ nguyên: không `#`/`##`; tác nhân ghi tên vai trò; humanizer cho câu đã sửa; không merge.

Gợi ý script (Python, UTF-8, newline LF): xóa dòng khớp `^!\[.*uc-\d\d-sq\.png\).*\n\n?`; với mỗi khối
`#### UC-NN` chèn dòng mới trước `| Yêu cầu liên quan |`; sửa câu giới thiệu bằng tay.

## Xong khi
- `grep -nE '\b(D|A|CR|QA|L|DN)-[0-9]+|\bS[0-9]{2}\b|T08-|L0[AB]|#[0-9]{3}' docs/thesis/chapters/ch3-uc-a.md` rỗng.
- Không còn `-sq.png`; 25 dòng «Thiết kế tuần tự»; mọi đường dẫn hình tồn tại.
- Mọi `[@fig:…]` có định nghĩa khi gộp với `origin/claude/thesis-final` (kiểm bằng `git grep` trên nhánh đó;
  `uc20-sq`, `uc25-sq` đã có ở đó). `uc16-ad`, `tab:uc16` còn trùng với ch3 trên main cho tới khi #266 merge.
- `scripts/check.ps1` qua; push, cập nhật mô tả PR #267 (mục Tried and dropped, Next còn ghi theo phạm vi cũ); CI xanh.

## Đọc
Chỉ `docs/thesis/chapters/ch3-uc-a.md` (đọc theo UC) và `docs/thesis/PLAN.md` §0, §2. Ghi chú ghép:
thư mục ghi chú chung, tệp `uc-a-notes.md` (cập nhật lại phần nhãn sau khi sửa).

## Câu hỏi mở
- Không có. `docs/plan/STATE.md` không cập nhật (ngoài phạm vi tệp được giao, điều phối đang giữ).
