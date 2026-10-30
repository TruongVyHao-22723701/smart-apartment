# PROMPT — TASK-008: Kế hoạch triển khai theo lát (Gate 4)

Cách dùng: mở session Claude Code mới ở thư mục gốc repo, model Opus 5.5, effort high, nhánh mới tách từ
`main` (ví dụ `claude/task-008-plan`). Gõ: "Đọc docs/plan/prompt-task-008.md và thực hiện."

---

## 0. Vai trò, mục tiêu, giới hạn

Đóng vai Technical Lead + Solution Architect + Delivery Planner. Chuyển thiết kế đã qua Gate 3 thành
**kế hoạch triển khai giao được cho 2 thành viên và các agent (Claude Code, Codex)**.

Đây là task LẬP KẾ HOẠCH, KHÔNG CODE. Đầu ra duy nhất: `docs/plan/implementation-plan-v0.1.md`
(và cập nhật `docs/plan/STATE.md` ở bước cuối). Không sửa SRS, ADR, `docs/design/*`, DBML, script,
`AGENTS.md`. Không cài gói, không build, không chạy test, không scaffold. Không tự duyệt Gate 4.
Tuân thủ `AGENTS.md` (ràng buộc hiện hành, nhãn FACT / SOURCE CLAIM / ASSUMPTION / PROPOSAL /
APPROVED DECISION, mức AUTO / PROPOSE / ASK). Viết tiếng Việt; giữ tên kỹ thuật, ID, đường dẫn bằng tiếng Anh.

## 1. Bước 0 — Kiểm tiền điều kiện (bắt buộc, làm trước mọi việc)

1. Tìm bằng chứng Gate 3 APPROVED: một dòng D-xxx trong `research/decision-log.md` ghi rõ
   "APPROVED Gate 3" kèm danh sách lựa chọn kỹ thuật được duyệt (có điều kiện, theo D-080), và
   `gate3-closure-v0.1.md` TC9 / `AGENTS.md` § Active constraints đã phản ánh việc đó.
2. Nếu KHÔNG có bản ghi: dừng, hỏi người dùng một câu duy nhất: xác nhận "APPROVED Gate 3" và danh
   sách lựa chọn được duyệt (ORM/migration, hàng đợi, gói xác thực/Policy, kiểm tra đầu vào/OpenAPI,
   công cụ build frontend, thư viện QR; mỗi cái kèm điều kiện PoC). Khi người dùng xác nhận rõ ràng:
   ghi bằng `declog.py add-decision` (không sửa tay), cập nhật `AGENTS.md` § Active constraints trong
   cùng nhánh (ghi "Constraint delta"), rồi mới tiếp tục. Không có xác nhận → không lập kế hoạch.
3. Ghi lại trạng thái các mục chưa đóng lúc bắt đầu (đọc `gate3-closure-v0.1.md` §2, §5, §6): CR-002
   (work order `on_hold`/`cancelled`, chờ APPROVED), Codex re-check còn treo, SR-11…SR-14, SQ-1, SQ-3,
   SEQ-OPEN, DM-09/SEC-09, SEC-10, ảnh ERD dbdiagram.io, AF-018…AF-029 và P3 chưa rà. Mục nào chặn lát
   nào thì ghi blocker gắn với lát đó, không chặn cả kế hoạch.
4. Thông tin 2 thành viên (tên/vai, thế mạnh FE/BE/DB/test, số giờ/tuần, ai là merge approver):
   nếu chưa có trong repo, hỏi người dùng cùng lượt với câu ở bước 2; nếu không có trả lời, dùng
   "Thành viên A / B" và ghi ASSUMPTION. Không tự đặt ngày tuyệt đối.

## 2. Nguồn (đọc có chọn lọc, theo mục cần dùng)

Ưu tiên tài liệu tổng hợp, chỉ mở tài liệu dài ở section cần:
- `AGENTS.md`, `docs/plan/STATE.md`, `research/decision-log.md` (D-013, D-079, D-080, D-081, D-082 và
  quyết định Gate 3).
- `docs/design/gate3-closure-v0.1.md` (tiêu chí, mục mở, 6 lựa chọn kỹ thuật + thực nghiệm PoC).
- `docs/design/fr-design-matrix-v0.1.md` — **nguồn truy vết chính**: FR → bảng/endpoint/màn hình/
  sequence. Dùng lại, không tự truy vết lại từ đầu. Có thể chạy lại `scripts/fr_matrix.py` (chỉ đọc).
- `docs/analysis/success-criteria-v0.1.md` — đợt 1–5, kịch bản DEMO, tiêu chí nghiệm thu cấp đợt,
  mô tả dữ liệu tổng hợp. **Đợt lấy từ đây, không tự đặt lại.**
- `docs/design/data-model-v0.1.md` §6A (DAG module, ranh giới FEE→PAY, nhóm `platform`),
  `security-design-v0.1.md` (Policy, ca phủ định NT-*, audit, PII), `sequence-detailed-v0.1.md`
  (bất biến + ca kiểm thử, `JobQueuePort`), `api-contract-v0.1.md`, `ui-flows-v0.1.md`,
  `permission-matrix.json`, `dbml/`.
- `docs/requirements/srs-v0.1.md` chỉ để tra AC của FR cụ thể; `architecture-decision-v0.1.md` §6.
- Không đọc `research/orginal/`. Không nghiên cứu lại kiến trúc.

## 3. Ràng buộc phạm vi (không được vi phạm)

- **D-079:** đợt 1 (L1–L9, V1, U1) là bản demo tối thiểu bắt buộc; đợt 2–5 làm tiếp theo thời gian.
  Đây là THỨ TỰ, không phải cắt FR. Không gắn nhãn Must/Should/Could kiểu cắt phạm vi; dùng "đợt".
  Kế hoạch phải phủ cả 146 FR (đợt nào, lát nào) hoặc nêu lý do "không cần mã" (ví dụ quy tắc Policy).
- **D-013:** chỉ cắt khi người dùng yêu cầu. Mục "phương án dự phòng" chỉ là PROPOSAL thứ tự cắt từ
  cuối, có nêu phụ thuộc khiến cắt không an toàn; cần người dùng duyệt.
- **D-080:** PoC nằm trong lát 0, mỗi PoC có tiêu chí đạt/không đạt đo được và phương án dự phòng đã
  ghi trong `gate3-closure` §3 (ví dụ hàng đợi: pg-boss với vai DB không DDL → nếu không đạt, tự dựng
  `SKIP LOCKED` sau `JobQueuePort`). Lát nghiệp vụ phụ thuộc vào kết quả PoC thì ghi rõ.
- Mục chưa duyệt (MFA/TOTP, LLM provider/budget, Payload Approval Policy, Web Push, RPO/RTO, CR-002 khi
  chưa APPROVED): không lập task triển khai như đã quyết; đặt sau cổng "chờ duyệt" hoặc ở lát dự phòng.
- Không Redis, Kafka, Kubernetes, microservices, MQTT, Python ML Worker. D-022: chỉ dữ liệu tổng hợp.

## 4. Cách chia lát

- **Lát dọc** UI → API → logic → DB → test, mỗi lát chạy, kiểm thử và demo được. Ranh giới lát theo
  module trong DAG §6A và theo kịch bản DEMO của success-criteria; số thứ tự module không phải phụ thuộc.
- **Lát 0 = L0A + L0B.** L0A: tối thiểu để bắt đầu an toàn (khung NestJS + React, Compose, PostgreSQL 17,
  migration + vai DB, Policy deny-by-default + phiên, audit chỉ-thêm, seed tối thiểu, CI lint/typecheck/
  test, các PoC D-080). L0B: hoàn thiện theo nhu cầu lát sau (backup/restore, cờ AI + Kill Switch, giới
  hạn tốc độ, OpenAPI đầy đủ...). Mỗi hạng mục ghi lý do nằm ở L0A hay L0B; không bỏ yêu cầu nào.
- Lát lớn chia nhỏ đến mức một agent làm trong phạm vi rõ và một người review được trong một PR.
  Không chia vụn để tăng số task, không tạo task trùng.

## 5. Mỗi lát cần có (bảng gọn)

Slice ID · tên · đợt · kết quả nghiệp vụ + kịch bản DEMO/SC liên quan · FR (tham chiếu ma trận, không
chép AC) · module, bảng, endpoint, màn hình chính · phụ thuộc + điều kiện bắt đầu · blocker còn mở ·
danh sách task (ID `T08-<lát>-<n>`, mỗi task: mục tiêu, phạm vi file/module, kích thước S/M/L + mức tự
tin) · owner người · agent (implement / review) · DoD lát · test bắt buộc (gồm ca phủ định quyền NT-*,
cô lập theo tòa, bất biến sequence §2 liên quan) · rủi ro + dự phòng · ranh giới PR.

## 6. Phụ thuộc và đợt thực thi

- Mermaid dependency graph cấp lát (và cấp task ở lát 0); chỉ ra critical path.
- Phân biệt việc song song được / bắt buộc tuần tự; điểm tích hợp; thứ tự merge.
- Giới hạn WIP: mỗi module/tài nguyên dùng chung (migration, Policy, seed, OpenAPI, layout FE) một owner
  tại một thời điểm; nêu quy tắc cho file nóng, đặc biệt chuỗi migration (đặt số, ai giữ).
- Không tự đặt thời hạn tuyệt đối; ước lượng tương đối.

## 7. Phối hợp người ↔ agent

- Vai: Task Owner, Implementing Agent, Reviewer (chéo Claude ↔ Codex), Integration Owner, Merge Approver.
  Merge chỉ do người có thẩm quyền.
- **Handoff = mô tả PR** theo `.github/pull_request_template.md` và `AGENTS.md` (gồm "Tried and dropped",
  "Constraint delta"). Không tạo template handoff mới.
- Một nhánh/worktree cho mỗi việc thật sự chạy song song. Không giả định agent có công cụ chưa kiểm.
- KHÔNG viết prompt chi tiết cho từng task giao Codex: việc đó thuộc TASK-009 (Codex handoff pack).
  TASK-008 dừng ở mức task + phụ thuộc + DoD.

## 8. Cổng chất lượng

Tách hai mức: (a) điều kiện merge PR (lint, typecheck, unit/integration liên quan, `scripts/check.ps1`,
review chéo, không PII thật, migration chạy xuôi trên DB sạch); (b) điều kiện nghiệm thu lát (AC đạt,
ca phủ định quyền, cô lập tòa, audit đúng nghiệp vụ, DEMO chạy trên seed, bằng chứng). Không bắt mọi lát
dựng lại hạ tầng test; mức E2E theo độ rủi ro (tiền, quyền, QR/đặt chỗ đồng thời cao hơn CRUD).

## 9. Dữ liệu tổng hợp

Đề xuất bộ seed theo mô tả ở success-criteria: 2 tòa, căn, cư dân, quan hệ cư trú (chủ/thuê, hết hạn),
mọi vai trò kể cả nhân viên chỉ một tòa; dữ liệu hợp lệ, không hợp lệ, biên (đính chính chỉ số, giao
dịch chưa định danh, chuyển nhà, slot tiện ích cuối). Seed/reset lặp lại được, tách seed nền (lát 0) và
seed từng lát. Chỉ dữ liệu giả.

## 10. Cấu trúc file đầu ra

1. Tóm tắt và giả định
2. Nguồn, ràng buộc đã duyệt, blocker mở (bảng: mục, lát bị chặn, ai gỡ)
3. Thứ tự đợt theo D-079 và phủ 146 FR (bảng tổng: đợt → lát → số FR; danh sách FR không cần mã + lý do)
4. Chiến lược triển khai
5. Lát 0: L0A / L0B, các PoC D-080 (tiêu chí đạt, dự phòng)
6. Các lát nghiệp vụ
7. Backlog task và phân công
8. Đồ thị phụ thuộc, critical path, đợt thực thi, thứ tự merge
9. Quy trình người ↔ agent
10. Cổng chất lượng và DoD
11. Dữ liệu tổng hợp và tích hợp
12. Sổ rủi ro (gồm: auth/Policy tự lắp, migration + vai DB, công lắp NestJS, coupling FEE→PAY, PWA/QR
    trên iOS, năng lực 2 người)
13. Phương án dự phòng thứ tự cắt (PROPOSAL, chờ người dùng)
14. Checklist duyệt Gate 4
15. Task đầu tiên đề xuất sau Gate 4 (ai, làm gì, xong khi nào thì coi là xong)
16. Checkpoint: đã xong, quyết định (không có APPROVED mới), câu hỏi mở, bước tiếp

Ưu tiên bảng, checklist, Mermaid. Tham chiếu chính xác file + section thay vì chép nội dung. File dài thì
viết theo từng phần (khung trước, rồi từng mục), không viết một lần.

## 11. Kiểm tra trước khi kết thúc

1. Có chỗ nào vi phạm ADR, D-079, D-080, D-013 hoặc biến PROPOSAL thành quyết định không?
2. 146 FR đều có chỗ (kiểm bằng script so với `fr-design-matrix`, báo số thật)?
3. Task nào quá lớn, thiếu phụ thuộc, hay hai người cùng sửa một file/module cùng lúc?
4. Rõ task đầu tiên, ai làm, điều kiện xong?
5. Gate 4 đủ thông tin để người dùng duyệt?
6. Giả định chưa xác minh đã gắn nhãn hết?
Chạy `scripts/check.ps1` (hoặc lint tương đương) cho file mới; cập nhật `docs/plan/STATE.md` một dòng.
Không commit nếu người dùng chưa bảo; nếu commit thì theo quy tắc commit/PR của `AGENTS.md`.

## 12. Trả lời cuối (ngắn, tối đa 15 dòng)

Đường dẫn file · số lát và số task · các đợt thực thi chính · phụ thuộc then chốt / critical path ·
3–5 rủi ro lớn nhất · quyết định cần người dùng duyệt · task đầu tiên đề xuất sau Gate 4.
Không bắt đầu code. Không tự duyệt Gate 4.
