# Checkpoint — TASK-006 (rev.4) — để tiếp tục sau khi compact

> **SNAPSHOT LỊCH SỬ (rev.4) — đã được thay thế.** Backend đã chọn (NestJS, D-046), Gate 2 APPROVED (D-053), git đã khởi tạo và repo Private đã tạo. Trạng thái hiện hành: `docs/plan/STATE.md`; quyết định: `docs/architecture/architecture-decision-v0.1.md` §6. Phần dưới giữ nguyên làm lịch sử.

**Ngày:** 19/10/2026 · **Trạng thái:** DRAFT — NOT APPROVED · dừng tại Gate 2 · **chưa** TASK-007 · **chưa** git init · **chưa** có mã/pipeline/Docker.

## 1. Đọc trước khi làm tiếp
1. `CLAUDE.md` → tệp này → `docs/architecture/architecture-options-v0.1.md` (nguồn chính, ~900 dòng; chỉ đọc mục cần: §4.2–4.5, §7, §10, §11, §13).
2. `research/decision-log.md` (D-040…D-045; A19–A25). Ghi quyết định/giả định bằng skill `decision-log-keeper` (D kế tiếp: **D-046**, A kế tiếp: **A26**).
3. Kiểm tra: `python .claude/skills/doc-trace-lint/scripts/trace_lint.py docs` (hiện 0 ERROR, 2 WARN cũ ở process-catalog).

## 2. Đã có
| Mục | Vị trí |
|---|---|
| Tài liệu phương án kiến trúc (rev.4) | `docs/architecture/architecture-options-v0.1.md` |
| 8 sơ đồ diagram-design (AR-01…AR-08) | HTML nguồn `docs/architecture/diagrams/`, SVG `docs/diagrams/svg/ar-0*.svg` |
| Quyết định | D-040 (gỡ D-002 riêng TASK-006), D-041 (AUTO, vị trí sơ đồ; phần PlantUML bị D-042 thay), D-042 (diagram-design cho sơ đồ TASK-006 + 3 yêu cầu bổ sung), D-043 (4 nhãn phân loại §2.4), D-044 (USER STATEMENT: web + app), D-045 (USER PREFERENCE: trả lời Q-A1…Q-A10) |
| Giả định còn hiệu lực | A24 (khối lượng AI chỉ minh họa, không phải ngân sách), A25 (Web Push PWA đủ tin cậy — chưa kiểm). A19, A20–A23 đã bị thay |

## 3. Cấu trúc tài liệu (rev.4)
§1 Drivers (DR-01…DR-29, QA-01…10) · §2 Phương án **A Django**, **B NestJS**, **C BaaS**; §2.4 phân loại H-01…H-19 (REJECTED/DEFERRED/CONDITIONAL/SELECTIVELY APPLIED) + Redis §2.4.2, MQTT §2.4.3, NFR §2.4.4 · §3 sơ đồ · §4 so sánh (W1, W2; kịch bản N1, N2, S1–S3; §4.5 Django vs NestJS từng hạng mục) · §5 NFR/DevOps (MVP REQUIRED / SCALE-READY / DEFERRED; §5.5.1 MFA) · §6 AI (L0–L2, Payload Approval Policy, ND-1…ND-4, §6.9 khung so sánh nhà cung cấp) · §7 khuyến nghị · §8 review (F-01…F-25) · §9 rủi ro R-01…R-14 · §10 Open Questions có nhãn · §11 ADR-P01…P15 · §12 truy vết · §13 checkpoint + Gate 2.

## 4. Trạng thái các quyết định (nhãn đúng)
- **APPROVED (không đổi):** D-022 (không gửi PII ra AI ngoài), D-012 (IoT chỉ giả lập), D-036/D-039 (Gate 1), D-040.
- **USER PREFERENCE (D-045, chưa phê duyệt):** frontend React + TypeScript + Tailwind; PWA dùng chung (chưa React Native/native); Docker Compose trên máy nhóm, VPS tùy chọn, không giả định GPU; External LLM chỉ là phương án có điều kiện, disabled mặc định, chỉ C0 hoặc payload đã phê duyệt (ẩn danh đơn giản **không đủ**); hosting 0 đồng, **chưa có ngân sách LLM**; ưu tiên MFA/TOTP (Quản trị, Kế toán); RPO 24 giờ/RTO 4 giờ là **mục tiêu ứng viên**; HTTP simulator + `event_id` baseline, MQTT optional; GitHub Private, git local trước, quét secrets trước khi tạo remote/push; chưa chọn nhà cung cấp LLM.
- **UNKNOWN:** mức thạo từng người (Q-A1); phần cứng; ngân sách LLM; số liệu so sánh nhà cung cấp LLM.
- **PROPOSAL (người soạn):** modular monolith + một PostgreSQL + Docker Compose + AI Gateway; điểm chấm §4; ADR-P01…P15.
- **Đã gỡ vì trái chỉ đạo:** "mặc định S3 → chọn B" và "trần LLM US$10/tháng".

## 5. Việc đang chờ
**Chặn duy nhất:** backend **Django hay NestJS** — thiếu bằng chứng. Người dùng sẽ **tự đánh giá kỹ năng từng người** (thang 1–5: TypeScript, React, NestJS, Python, Django, PostgreSQL, Docker, Git/CI; "?" = chưa biết) và gửi sau; **chưa làm spike**.
Khi nhận điểm: thay kịch bản S1–S3 ở §4.2 bằng điểm thật (công sức, phù hợp nhóm), tính lại §4.3 (script mẫu: `score2.py` — hạng "?" là chưa đủ dữ kiện, không phải điểm thấp), cập nhật §7, Q-A1 (§10), ADR-P02, §13; nếu A và B vẫn ngang nhau thì nói thẳng chưa đủ cơ sở. Ghi bằng `decision-log-keeper`.

**Không chặn (ghi nhận):** Payload Approval Policy (ND-1) · MFA thành yêu cầu SRS (cần change request vì NFR-01 chưa có MFA) · ngân sách/nhà cung cấp LLM (ND-4) · quét repo + việc đưa `research/orginal` vào repo (F-24; quan sát theo tên tệp, chưa đọc nội dung) · Web Push và quét QR trên iOS (F-02, F-25).

## 6. Ràng buộc phải giữ
- Không tự phê duyệt Gate 2; không TASK-007; không code/pipeline/Docker; không `git init`/push khi chưa được yêu cầu; không sửa D-022 hay quyết định đã duyệt.
- Không thêm Kubernetes/Redis/Kafka/microservices/MQTT vào MVP; mọi mục hoãn có điều kiện kích hoạt (§2.4).
- Chỉ trình người dùng những quyết định còn ảnh hưởng lớn đến chọn kiến trúc/stack.
- Không đọc `research/orginal` toàn bộ (rule ask); dùng synthesis; chỉ tìm từ khóa khi cần xác minh.
- Trả lời tiếng Việt; tách PREFERENCE / ASSUMPTION / PROPOSAL / APPROVED; ghi rõ chỗ chưa đủ bằng chứng.

## 7. Công cụ và lưu ý kỹ thuật
- **Sơ đồ TASK-006 dùng `diagram-design`** (D-042), skin mặc định. Generator tự viết (kiểm hình học: trực giao, không đi xuyên nút, mặt nạ nhãn, lưới 4px, tối đa 9 nút) đã sao lưu ở thư mục ghi chú chung: `C:\Users\T&T\AppData\Roaming\Claude\side-session-notes\local_07939c62-b792-4c73-bcb2-8fa07205a5c9\diagram-generator\` (`dd.py`, `build.py`, `more.py`, `score2.py`). Chạy: `PYTHONIOENCODING=utf-8 python more.py ar07 ar08`; xuất SVG: `python .claude/skills/diagram-design/scripts/export_svg.py <html> docs/diagrams/svg/<tên>.svg`; kiểm: `python .claude/skills/diagram-design/scripts/self_check.py <html>`. Ảnh xem thử: Chrome headless `--screenshot`.
- Nhãn sơ đồ ≤ 14 ký tự, in hoa; nhãn quá dài làm trượt đặt chỗ (đã gặp với "ĐƯỢC PHÉP" → "CHO PHÉP").
- `doc-trace-lint` coi ID ở cột đầu bảng là định nghĩa: bảng truy vết phải mở đầu bằng chữ ("Yêu cầu: NFR-01…"); bảng Markdown phải đúng số cột.
- Nguồn đã xác minh (ghi nhãn trong tài liệu): camera cần secure context (MDN); `BarcodeDetector` không có trên iOS (caniuse); pgvector hỗ trợ PG17 (EDB); `ExclusionConstraint` Django (docs); Prisma cần SQL thô cho tính năng chưa hỗ trợ; Django 6 Tasks chỉ backend dev/test; `@nestjs/bullmq` cần Redis; pg-boss/django-otp/otplib/giá API/GitHub 2.000 phút (nguồn thứ cấp, chưa đối chiếu trang chính thức); Web Push iOS cần cài PWA; MQTT QoS 1 là at-least-once.
- Máy dev (FACT): Docker 27.1.1, Python 3.11.9, Node 22.18, PostgreSQL 17.0, JDK 17/11; PlantUML jar MIT 1.2026.9 nằm trong scratchpad của phiên khác (chỉ cho UML nghiệp vụ, D-037).
- Thư mục `docs/architecture/puml` đã xóa (PlantUML AR thay bằng diagram-design); UML nghiệp vụ `docs/models/puml` giữ nguyên.

## 8. Bước tiếp
1. Nhận điểm kỹ năng → cập nhật như mục 5.
2. Trình lại **chỉ** quyết định backend + xác nhận phong cách kiến trúc chung/frontend React + TS + Tailwind.
3. Chỉ khi người dùng chọn và xác nhận: soạn `architecture-decision-v0.1.md` (APPROVED khi có xác nhận rõ ràng) rồi mới đến TASK-007.
