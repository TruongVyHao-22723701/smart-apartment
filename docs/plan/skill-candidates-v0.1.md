# Ứng viên đóng gói thành skill — v0.1

**Trạng thái:** DRAFT — PROPOSAL · **Ngày:** 18/10/2026 · Chưa tạo skill nào; chờ bạn chọn.
Rà soát từ quá trình TASK-001 → TASK-005 (cái gì lặp lại, từng gây lỗi, hoặc sẽ dùng lại ở dự án/giai đoạn sau).

## 1. Skill đã cài

| Skill | Nguồn | Dùng cho |
|---|---|---|
| `archify` v3.2.0 | github.com/tt-a1i/archify (MIT), commit 208acba | Sơ đồ HTML tương tác: workflow (activity), lifecycle (state), sequence, class (domain), erd, architecture, dataflow. **Use case không có sẵn** → giữ Mermaid. Dùng ở TASK-005b, 006, 007 |

Rà soát trước khi cài: chỉ Node, không phụ thuộc runtime; có kiểm tra cập nhật tới `tt-a1i.github.io` (đã tắt bằng `ARCHIFY_UPDATE_CHECK_DISABLED=1`), mở Chrome cho `browser-check`; chưa chạy `finalize` thật. Hạn chế: SKILL.md chỉ dẫn "chạy cứng" (tạo thư mục `.archify/…`), xem [CLAUDE.md](../../CLAUDE.md) mục Diagrams để biết quy ước đã áp dụng.

## 2. Ứng viên skill nên đóng gói (xếp theo giá trị)

| # | Skill đề xuất | Vấn đề đã gặp trong phiên | Nội dung đóng gói | Ưu tiên |
|---|---|---|---|---|
| 1 | **`doc-trace-lint`** (kiểm tra truy vết tài liệu) | Số liệu tự khai sai (104 vs 141 FR), ID trích dẫn sai (BR-711 trùng), bảng bị lệch hàng nhiều lần | Script Python: đếm FR/BR/EX/SC, kiểm tra mọi `P-xx` có FR và SC, mọi ID được trích dẫn đều tồn tại, bảng Markdown không đứt hàng | **Cao** — làm trước TASK-005b |
| 2 | **`decision-log-keeper`** | Chèn D-xxx/A-xx nhiều lần bằng thay chuỗi, từng làm hỏng bảng | Quy ước ID, nhãn (USER DECISION/ASSUMPTION/PROPOSAL/APPROVED), script thêm dòng đúng chỗ + dòng nhật ký, kiểm tra không trùng ID | **Cao** |
| 3 | **`md-diagram-viewer`** | Phải kiểm tra Mermaid bằng trình duyệt và xem trực quan | `docs/tools/build-viewer.py` + bước kiểm cú pháp bằng trình duyệt tích hợp (không cài plugin) | Trung bình (đã có script) |
| 4 | **`ba-task-runner`** | Mỗi task lặp: đọc theo thứ tự, nhãn nguồn, không thêm phạm vi, ghi mục mở, checkpoint cuối file, cập nhật decision-log | Quy trình chuẩn + mẫu prompt (workflow §2) + checklist "xong" | Trung bình |
| 5 | **`process-catalog-writer`** | Mẫu P/BR/EX/ST lặp 16 lần | Mẫu bảng + quy ước mã + mẫu Mermaid (flowchart/state) | Thấp–trung bình |
| 6 | **`srs-ac-writer`** | FR + AC Given/When/Then + NFR + truy vết | Mẫu bảng FR/AC, quy tắc "một FR một hành vi kiểm chứng", kiểm phủ | Thấp–trung bình |
| 7 | **`codex-handoff-pack`** (dùng ở TASK-009) | Bàn giao cho GPT-Codex theo lát | Mẫu `AGENTS.md` + `slice-NN.md`, quy tắc điều kiện dừng/hỏi | Làm khi tới TASK-009 |
| 8 | **`source-vetting`** (kiểm tra repo/skill bên thứ ba) | Vừa làm với archify | Quy trình: clone cách ly, đọc SKILL.md, quét lời gọi mạng/spawn/eval, ghi D-xxx | Thấp (dùng khi cần) |

## 3. Nguyên tắc khi đóng gói

1. Chỉ đóng gói quy trình **đã lặp ≥ 2 lần** hoặc **từng gây lỗi** (mục 1, 2).
2. Skill **không** chứa quyết định nghiệp vụ của dự án (D-xxx); chỉ chứa quy trình và mẫu, để dùng lại cho dự án khác.
3. Skill chứa script phải được rà soát như bên thứ ba trước khi tin; không tự cài từ Internet.
4. Ghi vào decision-log khi tạo hoặc cài skill.

## 4. Đề xuất bước tiếp

- Tạo ngay `doc-trace-lint` và `decision-log-keeper` (nhỏ, giá trị cao) **trước** TASK-005b để kiểm tra SRS/process-catalog đã có (có thể phát hiện thêm lỗi).
- Các skill còn lại làm sau theo nhu cầu.
