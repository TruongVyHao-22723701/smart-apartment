# Kế hoạch bộ sơ đồ thiết kế chi tiết (DIAG-01) — 05/12/2026

Mục tiêu: bộ sơ đồ đủ cho báo cáo đồ án, chi tiết đến **từng use case / chức năng** và **từng quy trình nghiệp vụ**, khớp với
hệ thống **đã code** (`main`), nhìn như người phân tích tự vẽ trong công cụ UML, không có dấu hiệu "AI slop".
Chính sách sơ đồ giữ nguyên (AGENTS.md § Documents and diagrams, D-037/D-038/D-056): PlantUML là nguồn UML, DBML cho ERD.
Bộ cũ `ad-01…09`, `sq-01…09`, `sd-01…14`, `uc-g0…g8`, `dm-*` vẫn là bản tổng quan; bộ mới là bản chi tiết, không ghi đè.

## 1. Phạm vi và số lượng

| Nhóm | Nội dung | Số sơ đồ (ước) |
|---|---|---|
| Quy trình nghiệp vụ | `bp-01…16`: một sơ đồ activity có làn (swimlane) cho mỗi quy trình P-01…P-16 trong `docs/analysis/process-catalog-v0.1.md`, vẽ theo cách hệ thống đang vận hành (to-be), có nhánh ngoại lệ EX-xxx | 16 |
| Use case chi tiết | Với mỗi UC-01…UC-50 (trừ UC-48 IoT, cắt D-117): `uc-NN-ad` activity có làn + `uc-NN-sq` sequence mức hệ thống (Người dùng → màn hình web → API module → DB/job queue/dịch vụ ngoài) | 98 |
| Chức năng thêm sau SRS gốc | PAY-01 VietQR qua SePay (CR-006, webhook, Live cap), Web Push (D-135), tài liệu FAQ/RAG (S17), OCR (S19), AI kill switch: activity + sequence mỗi chức năng | ~10 |
| Trạng thái | Rà `sd-01…14` với code; thêm state cho thực thể chưa có (payment intent QR, booking, move request…) | ~5 |
| Dữ liệu | ERD Crow's Foot theo module (res, mtr, fee, pay, tkt, mnt, qr, ntf, amn, ai, cfg/auth/audit) từ `docs/design/dbml/smart-apartment.dbml` và migration thật | ~11 |
| Kiến trúc | Component (module NestJS + phụ thuộc), deployment (VPS, Compose staging/prod, Caddy, Cloudflare, GHCR, backup) bằng PlantUML; AR-01…08 giữ nguyên | 2 |

Tổng khoảng 140 sơ đồ. Đặt tệp: `docs/models/puml/detail/<nhóm>/…puml`, ảnh `docs/diagrams/detail/svg/` và `docs/diagrams/detail/png/`
(PNG 150–200 dpi để chèn Word/PPT). Mỗi nhóm có một tệp Markdown `docs/models/detail/<nhóm>.md`: danh sách hình, chú thích một câu,
truy vết UC → FR → BR → P → module code.

## 2. Chia việc (một session một nhóm, tệp không chồng nhau)

| Session | Phạm vi | Thư mục |
|---|---|---|
| DIAG-A | UC-01…UC-19 (G1 cư trú, căn hộ, xe/thẻ, tài khoản; G2 chỉ số nước, thông báo phí) + bp-01, 02, 03, 15 | `detail/g1-g2` |
| DIAG-B | UC-20…UC-37 (G3 thu tiền, công nợ; G4 phản ánh, sự cố; G5 bảo trì, QR) + bp-04…10 + PAY-01 SePay | `detail/g3-g5` |
| DIAG-C | UC-38…UC-50 (G6 thông báo, tiện ích; G7 AI/OCR; G8 nhật ký, báo cáo) + bp-11…14, 16 + Web Push, FAQ, kill switch + state bổ sung + ERD theo module + component/deployment | `detail/g6-g8`, `detail/data`, `detail/arch` |

Mỗi session: worktree riêng, một PR docs (có thể chia 2 PR nếu lớn), không sửa code, không sửa `.puml` cũ.

## 3. Quy tắc kiểu vẽ: giống người tự vẽ, tránh AI slop

**Nhìn (dùng chung `docs/models/puml/detail/_style.iuml`, mọi tệp `!include`):**
- Nền trắng, nét đen 1 px, chữ đen; không gradient, không bóng (`shadowing false`), không icon, emoji, sprite, không màu sặc sỡ.
  Tối đa một màu xám nhạt (`#F2F2F2`) cho tiêu đề làn hoặc ghi chú. Font Arial 12 (tiêu đề 13). Góc bo nhỏ (`roundCorner 6`).
- Ký hiệu đúng UML 2.5.1: nút đầu/cuối, decision/merge hình thoi, fork/join, guard `[điều kiện]`, `alt/opt/loop/par` trong sequence,
  activation bar, return message nét đứt. Không tự chế ký hiệu.
- Không dùng `skinparam handwritten` (nhìn như đồ chơi, không hợp báo cáo).
- Một sơ đồ ≤ ~25 nút; dài hơn thì tách (luồng chính / luồng ngoại lệ) thay vì thu nhỏ chữ.
- Không đặt `title` trang trí dài trên hình; mã hình + tên ngắn đặt ở `caption` hoặc trong tệp Markdown.

**Nội dung (điều quan trọng nhất):**
- Vẽ theo **code thật**: tên màn hình, đường dẫn API (`POST /api/v1/...`), bảng, job, mã lỗi nghiệp vụ (ví dụ 422 `LIVE_AMOUNT_OVER_CAP`,
  409, 403), quyền (permission), audit event lấy từ `apps/api/src/modules/<module>` và `apps/web/src`. Đọc code trước, SRS sau.
- Nhãn tiếng Việt ngắn, động từ + tân ngữ như BA viết: "Nhập chỉ số kèm ảnh", "Kiểm tra trùng kỳ". Cấm câu chung chung
  ("Hệ thống xử lý yêu cầu", "Validate data", "Process"), cấm tính từ quảng cáo, cấm tiếng Anh lẫn khi có từ Việt.
- Có nhánh ngoại lệ thật (EX-xxx, BR-xxx, lỗi phân quyền, trùng, quá hạn) chứ không chỉ "happy path" đối xứng, gọn gàng giả tạo.
- Actor dùng đúng tên/mã trong `docs/models/use-cases-v0.1.md` §1 (A-01…A-13, E-xx, X-xx).
- Ghi chú (note) chỉ khi mang thông tin: FR/BR áp dụng, quy tắc tiền, giới hạn. Không ghi chú lặp lại nhãn.
- Không bịa: chỗ code và SRS lệch nhau thì vẽ theo code và ghi dòng "Lệch SRS" trong tệp Markdown của nhóm.

## 4. Kiểm tra trước khi xong

1. Render được hết (PlantUML v1.2026.9 trên Java 17; máy chỉ có Java 8 nên dùng JDK 17 portable trong thư mục scratch của session,
   chạy ngoài repo, `-Xmx768m`, lô ~12 tệp). Không gửi nội dung sơ đồ lên server PlantUML công cộng.
2. Mở từng SVG xem bố cục: không chữ đè, không mũi tên cắt chéo vô lý, làn đúng actor.
3. Tự soát theo checklist §3 (mỗi hình: tên thật từ code? có ngoại lệ? không câu chung chung?).
4. `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` 0 ERROR; `scripts/check.ps1` PASSED.
5. PR docs đủ template; coordinator merge khi CI xanh (D-110).

## 5. Checkpoint

- Đã làm: lập kế hoạch, chia 3 phần.
- Quyết định: giữ PlantUML/DBML làm nguồn (không vẽ lại bằng Visual Paradigm), kiểu đơn sắc chuẩn UML, theo code thật.
- Mở: Visual Paradigm chỉ dùng nếu GVHD bắt buộc nộp `.vpp`.
- Tiếp: DIAG-A, DIAG-B, DIAG-C chạy song song.
