# Review — S17-1/2 FAQ/KB và A2 hỏi đáp có nguồn (Claude, 13/11/2026)

**Scope:** `apps/api/src/modules/ai/kb/*` (service, controller, dto, retrieval, evaluation, index, kb.test.ts, vitest.config.mts),
`db/migrations/20261113160000_ai_kb.sql`, diff `apps/api/src/app.module.ts`; đối chiếu `ai/gateway/gateway.service.ts`,
`auth/policy/policy.service.ts` (STAFF_SCOPE), `auth/policy/grants.ts`, `platform/approval` (maker–checker), SRS FR-AI-02/07…10,
SC-303/305. **Branch + commit SHA reviewed:** `codex/s17-faq@a5852b8` (a5852b8b6b160c729338b80debeeb26c30915210).
**Not reviewed:** `openapi.json`, `platform/db/schema.ts`, `apps/web/src/api/schema.ts` (generated, chỉ lướt); README/evaluation.md;
không chạy test (đĩa gần đầy, test cần PG đã migrate) — các nhận định về hành vi test là đọc mã, không chạy.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium (chặn merge) | `apps/api/vitest.config.mts:13`; `apps/api/src/modules/ai/kb/vitest.config.mts:11`; `.github/workflows/ci.yml:76,81` | Bộ `kb.test.ts` (authz, Kill Switch, maker–checker, NT-G5, DS-7) **không chạy trong CI**: `npm test` = `npm run test --workspaces` → apps/api `vitest run` chỉ include `test/**/*.test.ts`; CI chỉ có `npm test` + `test:authz`. "CI xanh" (điều kiện merge D-110) không chứng minh gì cho module này. Lỗ hổng tương tự đã có sẵn trên `main` cho `modules/ai/control/control.test.ts`. | FACT (đọc 3 file cấu hình) | Chuyển `kb.test.ts` sang `apps/api/test/ai/kb.test.ts` (sửa import tương đối) và xoá `kb/vitest.config.mts`; hoặc thêm `'src/**/*.test.ts'` vào include của `apps/api/vitest.config.mts` (bao luôn ai/control). Khuyến nghị: thêm include (một dòng, sửa cả lỗ hổng ai/control), xác nhận CI log có dòng `kb.test.ts`. |
| RV-02 | Medium (chặn merge) | `db/migrations/20261113160000_ai_kb.sql` | Mốc thời gian migration cũ hơn migration mới nhất trên `origin/main` (`20261113170100_report_blocked_decrease.sql`, cũng có `20261113170000_audit_correction_guard.sql`). Quy tắc D-118: đổi tên sau mốc mới nhất trước khi merge. | FACT (`git ls-tree origin/main db/migrations`) | Rebase lên `main`, đổi tên thành ví dụ `20261113180000_ai_kb.sql`, chạy lại `db:types`, `openapi`, `api:client`; kiểm `db:types:check`, `openapi:check`. |
| RV-03 | Medium | `apps/api/src/modules/ai/kb/retrieval.ts:37-40,72` | `extract` bỏ qua mọi đoạn KB mà `blockedQuestion(part)` đúng. Mẫu `cu dan`, `can ho`, `\b\d{3,}\b` khiến đoạn nội quy bình thường **không bao giờ trích dẫn được**: "Cư dân đăng ký gửi xe tại quầy lễ tân." → private_data; "Phí gửi xe máy 120.000 đồng/tháng." → private_data. Phía câu hỏi: "Căn hộ được nuôi chó không?", "Phí gửi xe năm 2026?" bị từ chối private_data. Bộ DS-7 (kb.test.ts:515-519) không có chữ "cư dân"/số nên không phát hiện. Ảnh hưởng DEMO-08 ("hỏi nội quy có nguồn") và SC-303. | FACT (chạy lại đúng regex trên các câu mẫu bằng node, kết quả như cột Finding) | Tách hai bộ lọc: câu hỏi giữ fail-closed nhưng hẹp hơn (căn **khác**/mã căn cụ thể, SĐT, email, CCCD, công nợ); đoạn nguồn đã được BQL duyệt thì không chặn theo `cu dan`/`can ho`/số (chỉ chặn email/SĐT/CCCD nếu muốn). Thêm vào DS-7 ít nhất 2 tài liệu có "Cư dân…" và giá tiền, và câu hỏi "căn hộ được nuôi chó không" (kỳ vọng: PROPOSAL, xem Needs the user). |
| RV-04 | Low | `retrieval.ts:72`; `kb.service.ts:332`; `kb.test.ts:524-530` | Khớp kiểu AND toàn bộ từ: `plainto_tsquery` AND mọi từ và `extract` đòi **mọi** từ có trong một đoạn. Câu hỏi tự nhiên có thêm một từ ngoài tài liệu ("Hồ bơi mở cửa **mấy** giờ?") → insufficient_evidence. Câu hỏi đánh giá DS-7 là cụm từ chép từ thân tài liệu nên recall@5 bị thổi phồng. Không phải lỗi an toàn (fail-closed). | FACT (đọc mã); hệ quả recall = ASSUMPTION (chưa chạy) | Dùng OR (`websearch_to_tsquery`/`to_tsquery` với toán tử OR) cho truy xuất, giữ ngưỡng che phủ (vd. ≥ 2/3 từ khoá) ở `extract` như heuristic PROPOSAL; thêm câu hỏi dạng tự nhiên vào DS-7. |
| RV-05 | Low | `kb.service.ts:290` | `gate.assertCanRun('a2')` gọi thêm ngoài Gateway: nếu Kill Switch bật đúng lúc này → `AI_STOPPED` nhưng **không ghi** `refused_kill_switch` vào usage log; nếu cờ a2 vừa tắt → ném `AI_DISABLED` thay vì `refuse('ai_disabled')` như nhánh dòng 289. Gateway đã đọc lại gate sau suy luận (gateway.service.ts:137-150), nên dòng này dư. | FACT | Bỏ dòng 290, hoặc bọc try/catch: AI_DISABLED → `refuse('ai_disabled')`, AI_STOPPED → ném lại sau khi ghi usage. |
| RV-06 | Low | `kb.service.ts:271`; `gateway.service.ts:65-72` | Kill Switch bật → endpoint trả 403 `AI_STOPPED` không kèm `handoff`. Đúng hợp đồng Gateway và có test (kb.test.ts:364-376), nhưng FR-AI-08 "chuyển BQL" phụ thuộc FE xử lý mã này. | FACT (mã + test); FE chưa kiểm = ASSUMPTION | Ghi vào brief FE: `AI_STOPPED` trên `/ai/faq/ask` hiển thị câu "liên hệ BQL"; không đổi backend. |
| RV-07 | Low | `kb.service.ts:244-253` | `list`: (a) nhân viên phạm vi tòa nhà không thấy tài liệu toàn dự án (`scope_building_id IS NULL`) vì filter chỉ `IN (ids)`; (b) người giữ cả `kb.manage` (tòa A) và `kb.read` (global) bị thu hẹp về phạm vi manage. Không rò dữ liệu, chỉ thiếu hiển thị. | FACT (đọc mã + `scopeFor`) | Hợp nhất scope của MANAGE và READ; với `buildings` thêm `OR d.scope_building_id IS NULL` (nếu BQL đồng ý tài liệu chung đọc được ở cấp tòa). |
| RV-08 | Low | `kb.service.ts:276-279`; `gateway.service.ts:83` | Câu hỏi bị chặn (legal/private_data) đi qua cờ `emergency: true`, Gateway trả `skipped/emergency` **không ghi usage log** → các lần từ chối FR-AI-09 không đếm được, và mượn nghĩa "khẩn cấp" (FR-EMG-01) cho việc khác. Không lộ PII (không lưu câu hỏi). | FACT | Chặn trước khi gọi `gateway.run` (sau `policy.authorizeAction` + `gate.assertCanRun`), hoặc ghi một dòng usage `status='refused_policy'` không chứa nội dung câu hỏi. Có thể DEFER. |
| RV-09 | Low | `kb.service.ts:202` | `approve` chấp nhận bản nháp có `effective_to < today` (duyệt xong là hết hiệu lực ngay). Vô hại nhưng gây nhầm trạng thái. | FACT | Trả 422 khi `effective_to < clock.today()` ở bước duyệt. |
| RV-10 | Low | `retrieval.ts:74-87` | `answer`/`quote` là Markdown thô từ thân tài liệu (có `#`). An toàn ở backend; FE phải render dạng text/Markdown đã sanitize, không `dangerouslySetInnerHTML`. | ASSUMPTION (FE chưa viết) | Ghi ràng buộc vào brief FE S17. |

**Đã kiểm, không có phát hiện (FACT, đọc mã):**
- D-022 / SC-305: `ask` không đặt `branch`, Gateway đi nhánh local; `LocalFaq` chỉ gọi `extract` (không mạng, không SDK); usage log chỉ có feature/status/model/latency, không có câu hỏi/câu trả lời (test kb.test.ts:364). Không có ảnh.
- Authz: `ai.faq.ask` chỉ RESIDENT (grants.ts:34), Policy NO_OBJECT_ACTION + `search` lọc theo cư trú `active` đang hiệu lực, tài liệu toàn dự án hoặc tòa của cư dân; `kb.manage`=ADMIN_CSKH, `kb.approve`=BQL_HEAD; STAFF_SCOPE trả `out_of_scope` khi tài nguyên không có buildingId, nên cán bộ phạm vi tòa không tạo/duyệt được tài liệu toàn dự án; scope giả mạo của tài liệu cũ bị 409. Maker ≠ approver qua `ApprovalPort` (cấu hình separation dùng chung, có audit miễn trừ; test :466). Tái kiểm quyền và hiệu lực nguồn sau suy luận (dòng 293-299).
- Chỉ dùng bản đã duyệt + còn hiệu lực + không bị bản duyệt mới hơn thay thế (dòng 326-331); câu trả lời luôn có đúng 1 trích dẫn (tài liệu, mục, phiên bản); thiếu căn cứ → từ chối + handoff; `validate` loại mọi output khác bản trích xuất tính tại chỗ.
- DB: trigger bất biến `kb_document` và `kb_document_version` (chỉ draft→approved, approved→expired); `sa_app` không có DELETE, không UPDATE `kb_document`; CHECK độ dài body 50000. Dự án không dùng RLS ở đâu cả (không migration nào có `ROW LEVEL SECURITY`), nhất quán với Policy tầng ứng dụng.
- Injection/giới hạn: mọi SQL tham số hoá (`sql` template, `sql.join`), `plainto_tsquery` nhận tham số; câu hỏi ≤ 1000, tiêu đề ≤ 200, body ≤ 50000, mã/ID regex; không có LLM nên không có bề mặt prompt injection (văn bản do BQL duyệt được trả nguyên văn).
- Audit: `kb.version_create`, `kb.version_approve` ghi trong cùng giao dịch; idempotency claim sau kiểm quyền object.

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Claude sửa thay Codex theo yêu cầu coordinator. Chạy chung với `test/` làm đỏ CI (`CLOCK_SKEW` do sự kiện AI muộn hơn đồng hồ cố định; 429 ở admin.test), nên tách bước riêng | Script `test:modules` (control, kb) + bước CI trên DB vừa reset; xác nhận bằng log CI. `auth/admin/admin.test.ts` chưa đưa vào: 429 từ rate limit trong bộ nhớ (follow-up) |
| RV-02 | ACCEPT | `openapi:check` và `api:client --check` đạt cục bộ; `db:types:check` do CI kiểm | Đổi tên thành `20261201090000_ai_kb.sql` (mốc `…180000` trùng với #179), merge `main` |
| RV-03 | ACCEPT | Áp mặc định PROPOSAL; test mới trong `kb.test.ts` | Đoạn nguồn chỉ bị chặn khi có mã căn, SĐT, ID 12 số, email; câu hỏi vẫn chặn công nợ/số dư/người khác. Chờ người dùng xác nhận |
| RV-04 | DEFER | Chỉ ảnh hưởng recall, fail-closed | Follow-up: truy xuất OR + ngưỡng che phủ, thêm câu hỏi tự nhiên vào DS-7 |
| RV-05 | ACCEPT | Gateway đã đọc lại gate sau suy luận | Bỏ lời gọi `assertCanRun` dư |
| RV-06 | DEFER | Đúng hợp đồng Gateway | Follow-up FE: `AI_STOPPED` hiển thị "liên hệ BQL" |
| RV-07 | ACCEPT một phần (01/12) | (b) sửa: `list` lấy hợp phạm vi `kb.manage` + `kb.read`, test trong `kb.test.ts`. (a) cho cán bộ cấp tòa thấy tài liệu toàn dự án: cần BQL/người dùng quyết định, chưa sửa | (a) còn mở (ASK) |
| RV-08 | ACCEPT (01/12) | Dùng trạng thái sẵn có `blocked_by_guard` (branch `local`), không đổi schema; test trong `kb.test.ts` | Gateway nhận `blocked`, không còn mượn cờ `emergency` |
| RV-09 | ACCEPT | Test 422 trong `kb.test.ts` | `approve` từ chối bản đã hết hiệu lực |
| RV-10 | DEFER | FE chưa viết | Follow-up: brief FE S17 render dạng text/Markdown đã sanitize |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |
| RV-02 | | |
| RV-03 | | |

## Needs the user
- RV-03 (quy tắc nghiệp vụ FR-AI-09, chưa có trong SRS ở mức chi tiết): câu hỏi chung về **căn hộ của mình** ("căn hộ được nuôi chó không?") có được trả lời từ nội quy không? SRS chỉ cấm dữ liệu cá nhân/công nợ **căn khác**. **Mặc định (PROPOSAL):** cho phép câu hỏi nội quy chung có chữ "căn hộ"/"cư dân"; vẫn từ chối khi có mã căn cụ thể, SĐT, email, CCCD, công nợ/số dư.

## Checkpoint
Done: review đọc mã tại `codex/s17-faq@a5852b8`, 0 High / 3 Medium / 7 Low. Decisions: không. Open: RV-03 cần user chốt phạm vi chặn.
Next: Codex sửa RV-01, RV-02 (chặn merge) và RV-03; reviewer re-check, xác nhận CI log có chạy `kb.test.ts`.
