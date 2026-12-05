# Bàn giao điều phối THESIS-01 (viết quyển khóa luận) — 05/12/2026 tối

**Mục tiêu:** một tệp Word theo mẫu Khoa (`docs/thesis/template/mau-kltn-is.docx`), đủ sơ đồ, đủ mọi thứ đã làm, văn
theo rubric của Khoa + skill `humanizer`. Kế hoạch, quy ước Markdown, phân công: `docs/thesis/PLAN.md` (đã merge, #258).

## Đã xong
- Online: staging + prod chạy `sha-170cdd6a04b1` (QA-50 + L-14), ready 200; STATE cập nhật (#257). #254, #255 đã merge.
- Skill `humanizer` (github.com/blader/humanizer, MIT, chỉ SKILL.md) cài ở `.claude/skills/humanizer` (#258).
- Script Word: `scripts/thesis/build_docx.py` + `render.mjs` — PR #259 (`claude/thesis-build`), CI đang chạy, **chưa merge**.
  Chạy: `python scripts/thesis/build_docx.py` → `docs/thesis/build/khoa-luan.docx` (gitignore). In WARN cho nhãn/tài liệu/ảnh
  thiếu và số `[[TODO]]`. Phụ lục tự chèn 160 sơ đồ chi tiết. Đã thử với chương mẫu (13 MB); chưa mở bằng Word.
- Ba session viết đang chạy (Sonnet high, mỗi session worktree + PR riêng, file tách biệt):
  - W1 `local_9c698ccb-010e-4e3e-8e1a-f7b1587eb6ec`: chương 1–3 (+ `refs/w1.md`, `abbr/w1.md`).
  - W2 `local_608347a6-6b58-4ff7-977b-741091256309`: chương 4–5.
  - W3 `local_a12d4805-6dad-4cd0-b9e5-fb87ab923e62`: chương 6–8, `back/phu-luc.md`, `back/nhat-ky.md`, ảnh màn hình.

## Việc còn lại (coordinator mới)
1. Merge #259 khi CI xanh (`gh pr checks 259`).
2. Khi W1–W3 mở PR: kiểm nhanh (đúng quy ước PLAN §2, rubric §3, `trace_lint` 0 ERROR, không bịa số), merge từng PR (chỉ docs,
   file tách biệt nên không cần `sync:main`). Nếu một session dừng giữa chừng, gửi tiếp việc qua `SendMessage` tới id của nó.
3. Viết phần đầu (sau khi có chương): `docs/thesis/front/abstract-en.md` (EN, 1 trang + Keywords), `tom-tat.md` (VN, 1 trang +
   Từ khóa), `loi-cam-on.md`. Thêm viết tắt chung vào `abbr/coord.md` nếu thiếu (bảng phải > 10 mục, xếp A–Z tự động).
4. Build Word, sửa mọi WARN (nhãn `[@fig:]` sai, `ref:` chưa khai, ảnh thiếu), đọc lướt câu chuyển tiếp giữa các chương, chạy
   humanizer lượt cuối trên đoạn mở/kết mỗi chương. Gửi tệp `.docx` cho người dùng (SendUserFile) kèm lưu ý: mở Word → Ctrl+A → F9
   để cập nhật mục lục, danh mục hình/bảng và số caption.
5. Hỏi người dùng tên GVHD (đang là `[[GVHD]]` trong `CONFIG` của `build_docx.py`), và danh sách `[[TODO]]` còn lại.
6. Cuối việc: một dòng `docs/plan/state-history.md` §1, sửa Next trong `STATE.md`, PR docs.

## Lưu ý
- Hook `worktree_guard` chặn mọi lệnh có `git switch`/`git checkout --` khi còn thay đổi chưa commit (kể cả trong cùng lệnh với
  bước dọn dẹp): tách lệnh, khôi phục tệp bằng `git show HEAD:<path> > <path>`.
- Không có LibreOffice/pandoc trên máy: không render PDF để xem; người dùng mở Word kiểm.
- Người dùng: không detach session con (memory); tối đa 3 session Claude mở cùng lúc (D-129) — đang dùng đủ 3.
- `docs/plan/prompt-task-008.md` untracked trong repo chính, không rõ chủ: không động vào.
