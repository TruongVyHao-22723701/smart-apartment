---
name: review-cycle
description: "Chạy một vòng cross-review cho PR của dự án Smart Apartment: tạo tệp review từ docs/reviews/_template.md (ghi nhánh + SHA), giao reviewer (opus-architect / Codex), điền hoặc kiểm Author response, re-check, rồi kiểm cổng merge (CI xanh trên head, không còn High/Medium mở, đủ trả lời và re-check). Dùng khi mở/nhận PR cần review, khi tác giả trả lời finding, hoặc trước khi merge."
license: MIT
metadata:
  version: "0.1"
---

# review-cycle

Quy trình gốc ở `docs/process/agents-extended.md` §1 (Cross-review protocol); skill này chỉ gom các bước và lệnh. Không đổi luật merge:
**ai được merge** lấy từ `AGENTS.md` § Active constraints (từ D-106: PR L0B do người dùng merge).

## Kiểm nhanh trạng thái (chỉ đọc)

```bash
python .claude/skills/review-cycle/scripts/review_status.py docs/reviews/<reviewer>-<task>.md --pr <số>
```

In số finding theo mức, hàng thiếu Author response / Re-check, High/Medium còn mở, SHA đã ghi, trạng thái PR và CI
của **head**; mã thoát 0 = đủ điều kiện merge. Cảnh báo khi head khác SHA đã re-check (xem diff phần sau đó).

## Các bước

1. **Worktree riêng cho reviewer.** Không đổi nhánh ở worktree đang có thay đổi (hook `worktree_guard` chặn).
   Tìm chỗ trống: `python .claude/hooks/worktree_guard.py --free`; không có thì `git worktree add`.
2. **Tạo tệp review** từ `_template.md`: `docs/reviews/<reviewer>-<task>.md`, ghi `nhánh@SHA` đã review,
   phạm vi, phần không review. ID finding có tiền tố riêng của task (vd `L13-01`, `CL-01`).
3. **Giao reviewer.** Task rủi ro cao hoặc cột "opus" của brief → `opus-architect`; prompt nêu worktree, nhánh,
   SHA, tệp + section cần đối chiếu, và "chỉ sửa tệp review, không commit". Reviewer không sửa tài liệu được review.
4. **Author response.** Tác giả điền từng hàng ACCEPT / REJECT / DEFER kèm cách kiểm. Nếu sửa thay tác giả
   (vd Codex vắng, người dùng yêu cầu): ghi rõ "Claude sửa thay <tác giả> theo yêu cầu người dùng".
   Sửa trên nhánh của PR bằng **commit mới** (`git push origin HEAD:<nhánh>`), không force push.
5. **Re-check.** Reviewer điền bảng Re-check, ghi `Re-checked at nhánh@SHA`. Finding mới ghi thêm hàng
   "<ID> (mới)" cùng mức; tác giả sửa rồi ghi "đã sửa ở <sha>" vào ô đó.
6. **Cổng merge.** `review_status.py ... --pr N` trả 0, CI xanh trên đúng head, không có mục ASK
   (APPROVED, bảo mật/riêng tư, chi phí, gói ngoài danh sách) → người có quyền theo AGENTS merge.
   Mục ASK đưa vào "Needs the user" kèm mặc định.

## Sửa Markdown

Dùng `python scripts/mdpatch.py FILE SPEC.json` (thay thế nguyên tử, `--dry-run`) thay cho thay chuỗi tự viết.
